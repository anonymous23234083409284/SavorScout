"""Build the page data files in scripts/data from the verified places table.

The table comes from scripts/places/ (see its README): Overture Maps listings
that something else backs up. A listing gets in only if a health inspection
file, the brand's own store list or the restaurant's own website confirms it,
or the owner-maintained map record is close to certain; one that an inspection
file, a dead website or its own closing notice contradicts is left out. Until
December 2026 the pages trusted Overture's own "open" flag, which is almost
never cleared when a restaurant closes, and listed places shut for years.

  PLACES_TABLE=/path/verified.parquet python scripts/fetch-nearby-places.py

  --only campus-cuisine,near-places   writes just those files, leaving the rest
  --add-only nearby-places,campus-places,food-scene
                                      keeps every page already in those files
                                      as it is and adds only pages they lack
                                      (new campuses), each noted in "rel" with
                                      its release, so its page quotes its month

Also writes the candidates scripts/places/travel-times.py measures (AROUND_RAW),
from which it builds data/places.json and data/around.json: the lists on every
campus, venue and city page, with real walking and driving times and hours.
"""
import functools, html, json, math, os, re, sys, time
import unicodedata
from collections import Counter, defaultdict

RELEASE = os.environ.get("OVERTURE_RELEASE", "2026-12-16.0")
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")
CACHE = os.environ.get("PLACES_TABLE", "/tmp/verified-us-food.parquet")
OUT = os.path.join(REPO, "scripts", "data", "nearby-places.json")
def names_after(flag):
    if flag not in sys.argv:
        return set()
    return {x.strip().removesuffix(".json") for x in sys.argv[sys.argv.index(flag) + 1].split(",") if x.strip()}


ONLY, ADD_ONLY = names_after("--only"), names_after("--add-only")


def want(name):
    """Whether this run writes scripts/data/<name>.json: every file when no
    file is named, otherwise only the ones named."""
    return not (ONLY or ADD_ONLY) or name in ONLY or name in ADD_ONLY


def write(name, payload):
    """Writes scripts/data/<name>.json if this run writes it. Under --add-only
    the pages already in the file stay exactly as they are (and so does
    everything else in it); only pages it lacks are added."""
    if not want(name):
        return
    path = os.path.join(REPO, "scripts", "data", f"{name}.json")
    if name in ADD_ONLY and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
        rel, added = old.get("rel", {}), 0
        for k, v in payload["pages"].items():
            if k not in old["pages"]:
                old["pages"][k] = v
                rel[k] = RELEASE
                added += 1
        old["rel"] = rel
        print(f"{name}: kept {len(old['pages']) - added} pages as they were, added {added}", file=sys.stderr)
        payload = old
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)


def sane_hours(h):
    """A place's posted week with its slips taken out. Hours are quarter hours, Monday first (scripts/lib/around.js).
    A day typed 11 PM for 11 AM becomes "not posted", and a week read in the wrong time zone ("midnight to 10 PM and
    11 PM to midnight") is dropped whole. A Saturday that opens late after a Friday that shuts early is a kosher
    kitchen, not a slip."""
    if not h or "," not in h:
        return h or ""
    days = [None if d == "?" else [] if d in ("x", "") else [tuple(map(int, t.split("-"))) for t in d.split("+")] for d in h.split(",")]
    if sum(1 for d in days if d and d[0][0] == 0 and d[0][1] < 96 and d[-1][0] >= 88 and d[-1][1] == 96) >= 2:
        return ""
    first = sorted(min(a for a, b in d) for d in days if d)
    if not first:
        return h
    usual, fri, out = first[len(first) // 2], days[4] if len(days) == 7 else None, h.split(",")
    for i, d in enumerate(days):
        if not d or usual >= 72:
            continue
        a, b = min(t[0] for t in d), max(t[1] for t in d)
        if a >= 84 and (b - a > 44 or abs(a - 48 - usual) <= 5) and not (i == 5 and fri and max(t[1] for t in fri) <= 68):
            out[i] = "?"
    # "Mon 7 AM-2 AM, Tue 7 AM-2 PM, Wed-Sat 7 AM-2 AM": one end typed AM for PM
    one = [d[0] if d and len(d) == 1 else None for d in days]
    for i, d in enumerate(one):
        rest = [e for j, e in enumerate(one) if e and d and j != i]
        if sum(e[0] == d[0] and abs(e[1] - d[1]) == 48 for e in rest) >= 3 or sum(e[1] % 96 == d[1] % 96 and abs(e[0] - d[0]) == 48 for e in rest) >= 3:
            out[i] = "?"
    return "" if out.count("?") > 2 else ",".join(out)


SHOUT = {"AVE", "HWY", "FWY", "CIR", "TER", "TRL", "WAY", "STE", "THE", "OLD", "AND", "RTE", "PLZ", "NEW", "BAY", "ST", "RD", "DR", "LN", "CT", "PL", "SQ"}
ORDINAL, SIDE = re.compile(r"(?i)\d+(?:st|nd|rd|th)[.,;]?"), re.compile(r"(?i)[ns][ew][.,;]?")
def quiet(street):
    """"12921 MICHIGAN AVE" as people write it: 12921 Michigan Ave. And 6706 N 95th Ave NW, not "95Th Ave Nw"."""
    street = re.sub(r"\b([NSns])\.\s?([EWew])\b\.?", lambda m: (m[1] + m[2]).upper(), re.sub(r"(?<=\b(?:Dr|St|Rd))\.(?=[NSEW])", " ", street))      # "Service Rd S.w", "Northside Dr.NW"
    if not re.search(r"[A-Z]", street):                                            # "2001 skyland boulevard east"
        street = re.sub(r"(?<![\w'’])[a-z](?=[a-z])", lambda m: m[0].upper(), street)
    out = []
    for w in street.split():
        if ORDINAL.fullmatch(w):
            w = w.lower()
        elif SIDE.fullmatch(w):
            w = w.upper()
        elif w in ("OF", "AND", "AT", "THE") and len(out) > 1:                    # "1466 GARDEN OF THE GODS RD"
            w = w.lower()
        elif w.isupper() and w.isalpha() and (len(w) >= 4 and w not in ("NASA",) or w in SHOUT):
            w = w.capitalize()
        out.append(w)
    return spell_out(" ".join(out))


ROOM_WORD = r"(?:ste|stes|suite|suites|unit|units|space|spaces|spc|bay|bays|bldg|building|rm|room|kiosk|no|shop|fl|floor|lot|apt|cc|booth|stall|gate|pad|level|#)"
ROAD_WORD = (r"(?:street|st|avenue|ave|av|boulevard|blvd|road|rd|drive|dr|lane|ln|parkway|pkwy|highway|hwy|place|pl|court|ct|square|sq|plaza|circle|cir|terrace|ter|way|pike|trail|trl|loop|turnpike|tpke|"
       r"freeway|fwy|expressway|expy|crossing|xing|causeway|row|walk|broadway)")
SIDES = r"(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)"
NUMBERED = r"(?:(?:us|u\.s\.?|i|ih|state|sr|state road|fm|cr|loop|highway|hwy|route|rte|rt)\b[\s.-]*(?:hwy|highway|route|road|rd|rt)?[\s.-]*\d+)"
A_ROAD = r"(?:(?:i|us|u\.s\.?|sr|s\.r\.?|rt|rte|route|hwy|highway|state|ga|loop|exit|cr|fm|interstate|county)\b[\s.-]*(?:hwy|highway|route|road|rd|rt)?[\s.-]*\d|\d+(?:st|nd|rd|th)\b|\S*[a-z]{3})"
# "10090 Daniels Parkway I-75 & Daniels Parkway": a chain's note of the nearest corner, printed after the address.
CORNER = re.compile(rf"(?i)^(\d\S*\s+(?:(?:{SIDES}\s+)?{NUMBERED}(?:\s+{SIDES}\b)?|\S.*?\s{ROAD_WORD}\b(?!\s+level)\.?(?:\s+{ROAD_WORD}\b\.?)*(?:\s+{SIDES}\b(?!\s+&))?|{SIDES}\s+\d+\s+{SIDES}\b|broadway|parkway)),?"
                    rf"\s+((?:(?!\b{ROOM_WORD}\b)[^,&(])*{A_ROAD}[^,&(]*\s&\s(?:(?!\b{ROOM_WORD}\b).)*{A_ROAD}.*)$")
SAME_AGAIN = (re.compile(rf"(?i)^(\d\S*\s+((?:{SIDES}\s+)?[\w.' -]{{3,}}?)\s+{ROAD_WORD}\.?(?:\s+{SIDES}\b)?)\s+\2\b.*\s&\s.*$"), re.compile(rf"(?i)^(\d\S*\s+(?:{SIDES}\s+)?(.{{3,}}?))\s+\2\s+&\s.*$"),
              re.compile(rf"(?i)^(\d\S*\s+[\w' ]{{3,20}}\s(?:plaza|square|place|mall|center)\s+{SIDES})\s+&\s.*$"))
BY_THE_HIGHWAY = re.compile(r"(?i)^(\d\S*\s+\S.{3,}?)(?:\s*\([^)]*\))?\s+(?:I-|I H |I |U\.? ?S\.? ?|RT )\s?\d+\w?(?: (?:north|south|east|west|[nsew]))?\s+&\s.*$")      # "2858 North Glenstone I-44 & Glenstone Ave"
IN_WORDS = re.compile(r"(?i)[&@,#…/]|\d|\b(?:only|public|military|downtown|area|base|btwn|between|corner)\b|^(?!walmart$|wal-mart$|aquarius$|harborcenter$)\S+$|\b" + ROAD_WORD + r"\.?$")
def no_corner(s):
    """An address without the notes a chain prints after it: the nearest corner, the suite a second time, where the map says it is."""
    was = s
    if re.search(r"Ê|\sê|ê&|ê$", s): s = re.sub(r"[Êê]", "", s)                                                         # "2850 C St Êc Street ê& Bensen Stê"
    s = re.sub(r"(?i)\bsuit\b[\s.]*[-#]*\s*(?=[a-z]?-?\d|[a-z]\b)", "Ste ", s)                                       # "Suit #208", "suit A", "SUIT.B"
    s = re.sub(r"\s+Suite\S*[ÂâÃ].*$", "", s)                                                                          # "Suite F SuiteÂ Fâ€100"
    s = re.sub(rf"(?i)[\s,]+((?:{ROOM_WORD}[\s.#]*)?\w+ & \w+),?\s+(?:{ROOM_WORD}[\s.#]*)?\1$", r" \1", s)                      # "Suite A & B Suite A & B"
    s = re.sub(rf"(?i)[\s,]+({ROOM_WORD}[\s.#]*[a-z]?-?\w+),?\s+\1$", r" \1", s)                                            # "Bldg B Bldg B", "Suite #102 Suite #102"
    s = re.sub(r"(?i)[\s,]+(?:ste|suite|unit|space|spc|#)[\s.#]*([a-z]?-?\d*[a-z]?-?\d*(?: & \w+)?),?\s+(?:ste|suite|unit|space|spc|#)[\s.#]*\1$", r" Ste \1", s)     # "Ste 233 Suite 233"
    s = re.sub(r"(?i)[\s,]+(?:ste|suite|unit|space|spc|#)[\s.#]*([a-z]?-?\d+[a-z]?\d*|[a-z]\d*)\s+((?:ste|suite|unit|space|spc|#)[\s.#]*\1)\s+(?=\S)", r" \2, ", s)   # "Suite 120 Ste 120 Old Capitol Town Center"
    s = re.sub(r"^[0-9A-Za-z]{4}\+[0-9A-Za-z]{2,3},[\s-]*(?=\S)", "", s)                                                    # "9rhw+gq, - Lomas Verdes Ave & Nogal St"
    s = re.sub(r"\.-\s+(?=[NSEW]{1,2}\b)", " ", s)                                                                         # "1175 Copperfield Blvd.- NE"
    s = BY_THE_HIGHWAY.sub(r"\1", s)
    m = re.search(r"^(.*?)\s*\(\s*([^()]*?)\s*\)?\s*$", s)
    if m and m[1] and not re.match(rf"(?i){ROOM_WORD}\b", m[2]) and "(" not in m[1]:
        inn = re.sub(r"\s*#\s*\d+$", "", m[2])                                                                         # "(Walmart #3518)"
        s = m[1] if IN_WORDS.search(inn.replace("Hotel & Casino", "Hotel")) else f"{m[1]} ({inn})"                     # "(Hwy 79 & Meadows, Pkwy, Temecul)"
    s = re.sub(r"\s+[NS][EW]C$", "", s)                                                                                # "3700 E Speedway Blvd SEC": the south-east corner
    if not re.search(r"(?i)\btown (?:&|and) country\b|\bat&t\b", s):
        m = next(filter(None, (rx.match(s) for rx in (*SAME_AGAIN, CORNER))), None)
        if m: s = m[1]
    s = re.sub(r"^(\d\S*\s+\S.{2,}?),?\s+\1(?=\s|,|$)", r"\1", s, flags=re.I)                                          # "98-199 Kamehameha Highway 98-199 Kamehameha Highway Suite B-11"
    return re.sub(r"\s+,", ",", s).strip(" ,-&") or was


STATES = dict(x.split(":") for x in ("AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|"
    "ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|"
    "NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|PR:Puerto Rico|RI:Rhode Island|SC:South Carolina|"
    "SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming").split("|"))
STATE_CODE = {**{v.lower(): k for k, v in STATES.items()}, **{k.lower(): k for k in STATES}}
# "3221 Fm 528", "4818 Nc-55", "316 W 34 Th St", "24 Jfk St", "1050 Howell Ml Rd": about 550 addresses with a road's initials in small
# letters, a number cut from its ending, or a word the post office shortens and nobody else does (Dec 28, 2026).
ROAD_LETTERS = re.compile(r"\b(?:Fm|fm|Ih|ih|Us|Sr|Cr|Rr|" + "|".join(c.capitalize() for c in STATES if c not in ("FL", "CT", "WY")) + r")(?=[ -]\d)|\b(?:Fl|Ct|Wy)(?=-\d)")      # "Ave Fl 2" is a floor
CUT_NTH = re.compile(r"(?<=[\w.] )(\d+) (?:([Tt]h|[Nn]d)\b|([Ss]t|[Rr]d)(?= (?:St|Street|Ave|Avenue|Pl|Place|Dr|Blvd|Rd|Road)\b))")
IN_LONG = {"Jfk": "JFK", "Mlk": "MLK", "Lbj": "LBJ", "Cnn": "CNN", "Thf": "THF", "Ml": "Mill", "Mls": "Mills", "Lp": "Loop", "Hl": "Hill", "Crk": "Creek", "Vw": "View", "Rnch": "Ranch", "Grn": "Green", "Whrf": "Wharf",
           "Lndg": "Landing", "Hbr": "Harbor", "Spg": "Spring", "Spgs": "Springs", "Brg": "Bridge", "Fld": "Field", "Shr": "Shore", "Bch": "Beach", "Mtn": "Mountain", "Mdws": "Meadows", "Clb": "Club", "Prk": "Park",
           "Cntr": "Center", "Blv": "Blvd", "Bvd": "Blvd", "Tpk": "Tpke", "Tnpk": "Tpke", "Cll": "Calle", "Wm": "William", "Cyn": "Canyon", "Gdn": "Garden"}
def spell_out(s):
    s = ROAD_LETTERS.sub(lambda m: m[0].upper(), re.sub(r"(?i)\b(fm|ih)(\d{1,4})\b", r"\1 \2", s))
    s = CUT_NTH.sub(lambda m: m[1] + (m[2] or m[3]).lower(), s)
    s = re.sub(r"\bMl King\b", "ML King", s)
    s = re.sub(r"\bRl Thornton\b", "R L Thornton", re.sub(r"\bBl(?=$|,| (?:Ste|Suite|Unit|#))", "Blvd", s))
    return re.sub(r"(?<![\w'’#-])[A-Z][a-z]{1,3}(?![\w'’#-])", lambda m: IN_LONG.get(m[0], m[0]), s)
A_STATE = "|".join(sorted(map(re.escape, STATE_CODE), key=len, reverse=True))
KIND_OF_ROAD = (r"(?:street|st|avenue|ave|boulevard|blvd|road|rd|drive|dr|lane|ln|parkway|pkwy|highway|hwy|place|pl|court|ct|square|sq|plaza|circle|cir|terrace|ter|way|pike|trail|loop|turnpike|tpke)\.?"
                r"(?:\s+(?:[nsew]|ne|nw|se|sw|north|south|east|west))?")
FLOOR_FIRST = re.compile(r"(?i)^\d+(?:st|nd|rd|th)\s+fl(?:oor)?\b[\s,]+(?=\d)")
TWICE = re.compile(r"^(\d+)\s[^,]*,\s*(?=\1\s+\S*[A-Za-z]{2})")
COUNTRY = re.compile(r"(?i)(?:,\s*(?:u\.?s\.?a?\.?|united states(?: of america)?|[ée]tats-unis|ee\.?\s?uu\.?|estados unidos)|\s+(?:u\.s\.a\.?|usa|united states(?: of america)?))$")
ALL_AGAIN = re.compile(r",\s*([A-Za-z .'’-]{3,30}),\s*(\d{5}),\s*\1,\s*([A-Z]{2})\s+\d{4,5}$")      # "183 Newark Ave, Jersey City, 07302, Jersey City, NJ 7302"
ZIP_LAST = re.compile(r"[\s,]+(\d{5})(?:-\d{4})?$")
NOT_ZIP = re.compile(r"(?i)(?:suite|ste|unit|#|hwy|highway|route|rte|rt|road|rd|fm|cr|sr|us|box|building|bldg|no|space|spc)[\s.#-]*$")
STATE_LAST = re.compile(rf"(?i)(,\s*|\s+)({A_STATE})\.?$")
TOWN_LAST = re.compile(r",\s*([A-Za-z .'’-]{3,30})$")
NOT_TOWN = re.compile(rf"(?i)\b(?:suite|ste|unit|floor|level|bldg|building|mall|plaza|center|centre|terminal|concourse|food court|{KIND_OF_ROAD})\b")


@functools.lru_cache(maxsize=None)
def town_rx(town):
    """Patterns for a town at the end of a street line. St. Louis is also Saint Louis and St Louis."""
    t = re.sub(r"(?i)\b(?:saint|st\\?\.?)(?=\\? )", lambda m: r"(?:saint|st\.?)", re.escape(town))
    return (t, re.compile(rf"(?i)[\s,]+{t}$"), re.compile(rf"(?i)(?:,\s*|\b{KIND_OF_ROAD}\s+){t}$"), re.compile(rf"(?i),\s*{t}\s*(?:#|,|\d).*$"))


RUN_ON = re.compile(rf"^(.*\b(?i:{KIND_OF_ROAD}))\s+([A-Z][A-Za-z.'’-]*(?:\s[A-Z][A-Za-z.'’-]*){{0,3}}?)(?:,?\s+([A-Z]{{2}}))?$")      # "705 W Rancho Vista Blvd Palmdale CA"


def door(street, city, reg, zip_):
    """The street line on its own, and the city, state and ZIP. Some sources put the whole address in the street line, "221 Duval St, Key West,
    FL 33040", and leave the other fields empty: what follows the street goes, and fills whatever is missing."""
    s = re.sub(r"\s*(?:\n|\\n)\s*", ", ", re.sub(r"<[^>]{1,12}>", "", street).strip(" ,\n"))
    s = re.sub(r"^(\d+)\b(.*?)\s*\([^()]*\b\1\b.*$", r"\1\2", s)                      # "303 W Madison St (303 W Madison)"
    s = re.sub(r"\bI(?:i|ii|v)\b", lambda m: m[0].upper(), s)                      # "Phase Ii"
    s = re.sub(r"\s*\S*(?:Â|â€).*$", "", s)                                        # "Suite F SuiteÂ Fâ€100"
    s = re.sub(r"^(\d+(?:-\d+)?)(?:-?[A-Z]|\s\d/\d)?,\s+(?=\1\b)", "", s)               # "1504, 1504 N Broadwalk"; "1579-A, 1579 Monroe Dr NE"
    s = re.sub(r"^(\d+),\s+0\d\s+", r"\1 ", s)                                       # "4973, 02 International Dr"
    s = re.sub(r"^(?:\d+,\s+)+(?=\d+[\w-]*\s+(?:[NSEW]\.?\s+)?\S*[A-Za-z]{2})(?!\d+(?:st|nd|rd|th)\b)(?!\d+,\s+\d+(?:st|nd|rd|th)\b)", "", s)      # "2658, 850 Kamehameha Hwy"
    s = re.sub(r"^(\d+),\s+(?=\d/\d\b|(?!unit\b|ste\b|suite\b)[A-Za-z])", r"\1 ", s)                          # "1185, Asp Avenue"
    s = TWICE.sub("", FLOOR_FIRST.sub("", s))                                     # "3rd floor, 10 Columbus Cir"; "2932 E, 2932 Nutwood Ave"
    s, had, state, town = COUNTRY.sub("", s).rstrip(" ,"), False, False, False
    m = ALL_AGAIN.search(s)
    if m:
        s, city, reg, zip_ = s[:m.start()], city if m[1].startswith("Greater ") else m[1].strip(), m[3], zip_ or m[2]
    for _ in range(3):
        was, just = s, False
        m = ZIP_LAST.search(s)
        if m:
            left = s[:m.start()]
            if not NOT_ZIP.search(left) and (m[1] == zip_ or STATE_LAST.search(left) or TOWN_LAST.search(left)):
                zip_, s, had, just = zip_ or m[1], left.rstrip(" ,"), True, True
        last = city.split()[-1].lower() if city else ""
        m = STATE_LAST.search(s)
        if m:
            code, left = STATE_CODE[m[2].lower()], s[:m.start()].rstrip(" ,")
            names_town = m[2].lower() in ("washington", "new york") and not TOWN_LAST.search(left)      # the city, not the state
            if "," in m[1]:
                ok = not names_town and (had or not reg or code == reg)
            else:                                                                  # "Fresno CA", "Edgewood Ave S Fl 32205", but not "Vintage Alcoa Wy" or "5 Oak Ct"
                ok = just and code == reg and m[2] not in ("Ct", "ct") or (len(m[2]) > 2 or m[2].isupper()) and (not reg or code == reg) and bool(last and left.lower().endswith(last) and town_rx(city)[1].search(" " + left) or had and TOWN_LAST.search(left))
            if ok:
                reg, s, had, state = reg if state else code if had or not reg else reg, left, True, True
        if last and last in s.lower():
            t, end, clear, middle = town_rx(city)
            if had and s.endswith(city) and s[-len(city) - 1:-len(city)].islower():     # "350 SE 2nd StFort Lauderdale"
                s = s[:-len(city)]
            s = re.sub(rf"(?i)[\s,]+{t},?\s+{re.escape(reg) or 'zz'}\s+\d{{5}}(?=\s+(?:space|suite|ste|unit|bldg|#))", "", s)      # "7000 Arundel Mills Cir HANOVER, MD 21076 Space K003A"
            if clear.search(s) or had and not town and end.search(s):
                s, had, town = end.sub("", s), True, True
            s = middle.sub("", s).rstrip(" ,")                                     # "7777 Edinger Ave Ste 170, Huntington Beach #482"
        elif had and not city:
            m = TOWN_LAST.search(s)
            if m and m[1].strip().lower() in STATE_CODE and m[1].strip().lower() not in ("washington", "new york"):      # "Newton, Massachusetts, MA"
                s = s[:m.start()].rstrip(" ,")
            elif m and not NOT_TOWN.search(m[1]):
                city, s, town = m[1].strip(), s[:m.start()].rstrip(" ,"), True
            else:
                m = RUN_ON.match(s)
                if m and (m[3] in STATES and (not reg or m[3] == reg) or state and not m[3]) and m[2].lower() not in COMPASS and not NOT_TOWN.search(m[2]):
                    s, city, reg, town = m[1], m[2], m[3] or reg, True
        if s == was:
            break
    if len(city) > 2 and (city.isupper() or city.islower()):
        city = re.sub(r"[^\W\d_]+", lambda m: m[0].capitalize(), city)              # "BROOKLYN", "west chester"
    s = re.sub(r"(?<=[a-z])\.(?=$|,|\s)", "", s)                                    # "400 W. University Dr." is 400 W University Dr
    s = re.sub(r"\b([NSEW]|[NS][EW])\.(?=\s|$|,)", r"\1", s)
    if city.lower() == "washington" and re.match(r"20[0-5]\d\d", zip_):
        reg = "DC"
    return (s, city, reg, zip_) if re.match(r"^\d\S*\s+(?:.*[^\W\d_]{2}|[NSEW]\b\.?\s*\d+\s+[NSEW]\b)", s) else (street, city, reg, zip_)


VENUE_WORD = re.compile(r"(?i)\b(?:restaurante?|grille?|bar|caf[eé]|kitchen|pizz\w+|diner|bistro|deli|bakery|house|cuisine|tavern|pub|eatery|lounge|taqueria|cantina|steakhouse|buffet)$")
LEFT_HANGING = re.compile(r"(?i)\b(?:of|the|de|del|la|el|and|from|for|best|only|old|new|north|south|east|west|downtown|a)$|[&+]$")
COMPASS = {"n", "s", "e", "w", "ne", "nw", "se", "sw", "north", "south", "east", "west", "the"}


@functools.lru_cache(maxsize=None)
def name_rx(city, reg):
    c, st = town_rx(city)[0], "|".join(filter(None, (reg, STATES.get(reg)))) or "zz"
    return (re.compile(rf"(?i)^{c}\s+[-–—]\s+(?=.*[a-z]{{4}})|\s*[-–—,@(]\s*(?:(?:downtown|uptown|midtown|old town|north|south|east|west)\s+)?{c}(?:,?\s*(?:{st})\.?)?\)?$"), re.compile(rf"(?i)\s+{c},?\s+{reg or 'zz'}\.?$"), re.compile(rf"(?i)\s+in\s+{c}(?:,?\s*(?:{st})\.?)?$"))


def tidy_name(name, city, reg, street):
    name = re.sub(r"(?i)^atm at (?=\w)|(?<!tortas)\s+(?:atm|delivery only)$", "", name)      # "ATM At Kashmir 9"
    """A name without what a listing hangs on its end: "| Mexican • St. Lucie West", "- Las Vegas", ", Keller TX", or its own address."""
    enough = lambda x: len(re.sub(r"[\W\d_]", "", x)) >= 4 and not LEFT_HANGING.search(x)
    trim = lambda x: x.strip(" -–—|,@/(·•")
    if re.search(r"\s\||\|\s|\w{4}\|", name):                                     # "Umi | Japanese Restaurant", "NV | Teriyaki Madness", but not "R|C Steakhouse"
        parts = [trim(x) for x in name.split("|") if trim(x)]
        name = next((x for x in parts if x.upper() not in STATES and len(re.sub(r"[\W\d_]", "", x)) >= 3 and not LEFT_HANGING.search(x)), name)
    if len(city) > 2 and city.split()[-1].lower() in name.lower():
        for i, rx in enumerate(name_rx(city, reg)):
            cut = trim(rx.sub("", name))
            if cut != name and (enough(cut) or i == 0 and len(cut) == 3 and cut.isalpha()) and (i < 2 or VENUE_WORD.search(cut)):
                name = cut
    h = re.match(r"\d+", street)
    if h and re.search(rf"\D{h[0]}\s", name):
        road = next((w for w in re.sub(r"[^a-z0-9 ]", " ", street.lower()).split()[1:] if w not in COMPASS), "")
        m = re.search(rf"[\s,(–—-]+{h[0]}\s", name)
        if m and len(road) > 2 and road[:4] in name[m.start():].lower() and enough(trim(name[:m.start()])):
            name = trim(name[:m.start()])
    return name


if not os.path.exists(CACHE):
    sys.exit(f"{CACHE} is missing: build the verified table first (scripts/places/README.md)")

import pyarrow.parquet as pq

def load(name):
    with open(os.path.join(REPO, "scripts", "data", name), encoding="utf-8") as f:
        rows = json.load(f)
    if name.startswith("campuses"):
        # Same overrides as scripts/lib/campuses.js: where IPEDS has an office, not a campus.
        with open(os.path.join(REPO, "scripts", "data", "campus-locations.json"), encoding="utf-8") as f:
            fix = json.load(f)
        rows = [{**c, **{k: v for k, v in fix.get(c["s"], {}).items() if k in ("lat", "lng")}} for c in rows]
    return rows

targets = []
for c in load("campuses.json") + load("campuses-more.json") + load("campuses-third.json"):
    targets.append(("campus/" + c["s"], c["lat"], c["lng"], (1.5, 3, 6)))
for c in load("us-cities.json"):
    targets.append(("eat/" + c["s"], c["lat"], c["lng"], (2, 4, 8)))

t = pq.read_table(CACHE).to_pylist()

BAD_NAME = re.compile(
    r"(?i)\b(closed|permanently|ghost kitchen|production facility|test|wholesale|distribut\w*|bakeries|warehouse|supply|"
    r"headquarters|corporate|commissary|inc|llc|l\.l\.c|corp|corporation|ltd|dba|d/b/a|sba|enterprises?|"
    r"consulting|management|marketing|properties|technology|holdings|advisors|services|investments?|"
    r"partners|group|ventures|solutions|hospitality|vending|janitorial|liquors?|wine & spirits|spirits|"
    r"candy|candies|smoke shop|vape|tobacco|cigars?|convenience|gas station|fuel|lottery|answers|realty|insurance|"
    r"repair|plumbing|hvac|salon|nails|dental|dentist|clinic|attorney|law firm|storage|cleaners|laundromat|"
    r"incorporated|memorabilia|"
    # Schools, police and a heliport that Overture files as restaurants or cafes (Dec 12, 2026: every name in the
    # data with these words was checked by hand and none was somewhere the public eats; school-district kitchens
    # like "Toledo Public Schools Food Services" go too). "Tacos El Sheriff" and the like stay.
    r"heliport|helipad|elementary school|early school|public schools|police department|sheriff's office|county sheriff|"
    # Bread makers' thrift stores (Franz, Aunt Millie's, Nature's Own) filed as bakeries: shelves of packaged bread,
    # not somewhere to eat (Dec 15, 2026: every such name on a venue page was checked by hand).
    r"bakery outlets?)\b"
    r"|https?://|@|\d{6,}")
CATERING_ONLY = re.compile(r"(?i)catering")
# Not somewhere the public walks in to eat, whatever the map calls it (Dec 26,
# 2026: every name in the verified table with these words was looked over): a
# comedy troupe filed as a restaurant (ImproNati, in the closest seven on the
# Simmons page), members' clubs, a plant that bakes for shops, a hospital, a
# barber, a stand inside an arena that only a ticket holder can reach.
NOT_EATERY = re.compile(
    r"(?i)(\bimprov|impronati|\btroupe\b|\bvfw\b|\bamerican legion\b|\belks (?:lodge|club)\b|\bmoose lodge\b|\beagles club\b|"
    r"\bflowers baking\b|\bbaking company fresh\b|\bsnapple\b|\bcoca-?cola\b|\bpepsi\b|\bvending\b|\bbarber shop\b|"
    r"\bconcession stand\b|\bconcessions?\s*(?:llc|inc)?$|\bkitchens for rent\b|\bcommissary kitchens?\b|"
    r"^(?:the )?(?:casino|hotel|club|lounge|motel|market|cafeteria|restaurant|cafe|bakery|deli)$|(?:hospital|medical center|pharmacy)$|"
    # Dec 28, 2026, after reading every name left with a trade, a school, a club or a service in it: hauliers, dealers in
    # kitchen equipment, factories, a roofer, three subway stations filed under Subway, tours, bread makers' own shops,
    # the breakfast room of a hotel.
    r"\blogistics\b|\b(?:restaurant|food|bakery|juicing)\b.*\bequipment\b|\breal estate\b|\broofing\b|\bgeneral contractor|\bexports?$|"
    r"\b(?:food|bakery) supplies$|^(?:cargill|frito[- ]lay|alessi|patron) manufacturing|\bfood manufacturing\b|\bpie manufacturer\b|"
    r"\b(?:bakery|refreshment|citrus) systems$|^mta subway\b|\btours?$|\blake cruises$|\b(?:boat|party) rentals$|^(?!foxtail coffee).*\bymca\b|\bthrift (?:store|cake)\b|"
    r"^pepperidge farm$|\bschool district\b|\b(?:school|campus|college|university) cafeteria\b|^swift terminal\b|\b(?:learning|visitors?) cent(?:er|re)$|\beducation foundation$|"
    r"\bculinary department$|\belks \d+$|^concessions? (?:stand )?at\b|\b(?:suites|inn|hotel) breakfast$|\bmassage$|\btattoo$|^dance studio$|"
    r"^(?!.*(?:nutrition|yog))(?=.*\bfitness$)|^(?!.*yogh?urt).*\byoga$)")
# A school, a golf club or an event hall is left out when nothing in its name says food: "Highlands Baptist Academy",
# "Oakmont Golf Club", "Candlelight Banquets". "The Bistro at Stonegate Golf Club" and "Beggar's Banquet" stay.
NO_KITCHEN = re.compile(r"(?i)(?:\bacademy|\bcommunity cent(?:er|re)|\bgolf (?:club|course|links)|\bcaterers?|\bbanquets|\bevents|\bevent (?:venue|space|center|centre|hall))$")
# A truck has an address to be licensed at, or its owner's, and trades somewhere else. One stays when its own website
# gives this address or phone number and it posts hours, or when its name says it has a room as well.
TRUCK = re.compile(r"(?i)\bfood[ -]?trucks?\b|\btrucks?(?: \d+)?$|\btruck by\b|\b(?:tacos?|pizza|coffee|ice cream|hot ?dog|bbq|burger|lobster|shrimp|cheesesteak|ramen|mariscos?|pico|smoothie|party|torta|boba|"
                   r"food|halal|espresso|lemonade|donut) (?:trucks?|trailers?|carts?)\b|\btrailer$|\bon wheels\b|\bmobile (?:kitchen|food|espresso|coffee|bar|barista|cafe)\b|\b(?:kitchen|food|catering) mobile\b|\bmobil stand\b")
HAS_ROOM = re.compile(r"(?i)\brestaurant|\bcaf[eé]s?\b|\bdeli(?:catessen)?\b|\bpark\b|\blounge\b|\bstore\b|\bshop\b|\bmarket\b|\bdrive-?in\b|\bpub\b|\btruck stop\b|\bgarage\b|\bbar (?:&|and)|\btruck bar$|\bfood cart heaven$|"
                      r"\bhouse and\b|\btruck coffee\b|\bbig truck\b")
FOODISH = re.compile(r"(?i)restaurant|cafe|café|grill|kitchen|diner|pizz|bbq|bar\b|deli|taco|bistro|eatery|"
                     r"trattoria|osteria|cantina|taqueria|sushi|ramen|pho|noodle|burger|wings|chicken|bagel|bakery|"
                     r"donut|coffee|tea\b|steak|seafood|fish|barbe|smokehouse|tavern|pub\b|brew|table|cuisine|"
                     r"house|cocina|thai|indian|chinese|mexican|italian|sandwich|subs?\b|bowl|grub|eats|food")
HALL = re.compile(r"(?i)\b(hall|residence|dormitory|dorm)\b")
# A doctor's, lawyer's or therapist's office filed as a restaurant: "Stanley
# Rothman Md", "Spring Valley Obgyn Pc", "Karen Allsup, M.d., P.a", "Law
# Offices Of Seth D. Zukoff, Pc" (Dec 20, 2026: every name on a page with one
# of these endings was checked by hand). Only names with no food word go, so
# "Pelicana Chicken, Rockville MD" (Maryland) and "Chang Thai Restaurant PA"
# (Pennsylvania) stay; a bare "MD" or "PA" after a comma is a state.
PROFESSIONAL = re.compile(
    r"(?i)(\bm\.d\.|(?<!,)\s+md\b(?=\s*(,|$|\s+(pc|pa|phd|pllc|p\.[ac]\.?)\b))|"
    r"\b(dds|d\.d\.s|dmd|d\.m\.d|dpm|phd|ph\.d|pllc|p\.l\.l\.c|esq|esquire|lpc|lcsw|obgyn|ob/gyn)\b|"
    r"\bp\.[ac]\.?\s*$|\s+pc\s*$|\blaw offices?\b|\bcounseling\b|\barchitects?\b|\bphysical therapy\b|\bdentures\b)")
DINING = re.compile(r"(?i)dining|food|kitchen|cafe|café|grill|market|eatery")
# Yearly festivals, shows and one arena's management office that Overture
# files as restaurants: not somewhere to eat on an ordinary day. Checked by
# hand in December 2026 against every name in the data ending in "Festival"
# or "Fest", plus the few found on venue pages. Real restaurants with those
# words in their names (Sombrero Festival, Great Khan's Mongolian Festival,
# Chicken Festival, Happy Fest, A Cake Fest) stay. The September 2026 files, which can't be rebuilt, had the three rows
# these left there (Kutztown University, Marian University) taken out by hand.
NOT_PLACES = {n.lower() for n in [
    "Cincinnati Premium Outlets", "Sodexo at ONU",
    "Anime Expo", "Bayshore Greek Festival", "Blue Ridge BBQ Festival", "Boca Raton Seafood & Music Festival",
    "Brewers Guild Of Indiana Guild Winterfest", "Cleveland Bites Food Festival", "Columbus Italian Festival",
    "Cortez Stone Crab & Music Festival", "Cozy Cove Bluegrass Festival", "Das Wurst Haus at the Kutztown Folk Festival",
    "Destin Seafood Festival", "FWB BBQ Festival", "Festival of the Lion King", "Galveston Island Wild Texas Shrimp Festival",
    "Grecian Festival", "Greek Festival (Huntington, WV)", "Illinois BBQ Fest", "Indy Taco Fest", "Minneapolis Greek Festival",
    "Mobile Greek Fest", "National Hamburger Festival", "Ohio Fish and Shrimp Festival", "Philadelphia Marathon",
    "Pin Point Seafood Festival", "Portland Seafood & Wine Festival", "Roanoke Greek Festival",
    "San Diego Tet Festival - VAYA SDTET", "Smg - Chesapeake Energy Arena/cox Convention Center",
    "South Beach Seafood Festival", "South Carolina BBQ Shag Festival", "Spring Valley Tailgate & BBQ Festival",
    "Taco Fest", "Temecula Greek Festival", "The National Fried Chicken Festival", "West Coast Country Music Festival",
    # A post office and a bank branch filed as restaurants (Dec 12, 2026).
    "US Post Office", "Bank of America",
    # Private clubs, offices and one flat block (Dec 28, 2026).
    "Cheektowaga Country Club", "Cottonwood Country Club", "North Bonita Country Club", "Palm Beach Yacht Club", "Hyannis Yacht Club",
    "Carluel Yacht Club", "Pass-A-Grill Yacht Club", "Charlotte Harbor Yacht Club", "Elks Portsmouth Grill Room", "Trumbull College",
    "Historic Las Vegas Commercial Center Association", "Ambassador Apartments", "Passionity Office", "Swift Terminal", "Howlett Building",
    "Salvatore's Wedding and Event Venue",
    # Shops, services, halls, lodges and clubs for members, a base or a seat holder, and names that are only a neighborhood; Chuck E.
    # Cheese's arcades for grown-ups have no kitchen (Dec 28, 2026: a read of every name with such a word in it).
    "AT&T Store", "ABC store", "Second Harvest of South Georgia", "Westside Children's Therapy - Oswego ABA", "Denver Pros. Carpet, Air Duct and Window Cleaning",
    "Village Medical - Kennesaw Southeast", "Valverde School Of Performing Arts", "Vision Tree Korean School 꿈나무 한글학교", "The UPS Store", "Lasting Beauty Spa",
    "Alex K-Engraving Studio by Alex and Shahe", "China Buddhist Assoc", "Hope Ministries", "MISD Student Nutrition", "Video Game Wizards", "Game Xchange",
    "King's Landing Games", "Glory Games Win", "Publix Dairy plant", "Savannah State University", "Big Boy Toys", "Hotel Trouvail", "Royal Hawaiian Hotel",
    "Timbri Hotel San Francisco", "Hotel Guest Exclusive: Sea Level", "Chuck's Arcade", "AmEx Centurion Studio", "Charles Town Moose", "Elkhart Moose", "Huron Eagles",
    "Arizona American Italian Club", "Mory's Association", "Sanfo Covenience Store", "Kelly's Wedding Garden", "Swan Valley Banquet Center", "Nairi Venue",
    "Deewan Banquet", "Lazzat Banquet", "R Banquet", "Villa Penna Banquet", "Events by Cúrate", "Beyond Delicious Catering", "Pierre's Catering Company and Deliveries",
    "EC Caters", "BLUE ZONE by Body Basics Healing Center", "Counter Culture Coffee Training Center", "Cyber City Esports Center", "TAP Esports Center", "XG Center",
    "New Spirit Revival Center", "Sacred Energy Empowerment Center", "Royal Plaza Conference Center", "St Luke's Center", "Cary Town Center",
    "Donauschwaben's German-American Cultural Center", "WOW Family Entertainment Center", "Officers Club", "The Officer's Club", "Nellis Club",
    "Foc'cle Lounge CPO Club on NS Mayport Base", "Petroleum Club of San Antonio", "Griffis Faculty Club", "Metropolitan Club", "Patriot Civic Club",
    "Columbus Club of Tottenville", "Osteria Oakridge at The Landings Golf & Athletic Club", "Bolero's Restaurant At Seville Golf And Country Club",
    "Markham's Restaurant, Summerhouse At Golden Oak Club", "Stadium Club at Wrigley Field", "PNC Diamond Club", "Springfield Executive Breakfast Club",
    "Arby's Research & Development", "Downtown Palo Alto, CA", "Watkins Glen-Main", "Little West 12th Street", "St patricks day lake havasu", "St Juste Management Corp.",
    "Russian Orthodox Community Center",
    # A grocer, a members' club, a motorcycle dealer, a dog breeder, a crust factory, a park trail (Dec 28, 2026).
    "Sanfo Covenience Store | Chinese Food", "Metropolitan Club (The East Room)", "Indian Motorcycle Of Bellingham", "Indian Wells Corgis",
    "Alive & Kickin' Pizza Crust", "Coffee Creek Trail", "Hostess", "Pepperidge Farm Lakeland", "Aap Quiz Hr", "Exxon", "Seltzer's Smokehouse Outlet Store", "Seltzer's Smokehouse Meats",
    # Snack and chocolate plants filed as bakeries (Dec 15, 2026: Kansas City, Augusta, Hershey).
    "Kellogs Snacks", "Kellogg's Snacks", "West Hershey Plant",
    # Two ice cream factories, a ministry and a mobile unit (Dec 29, 2026).
    "Dreyer's Grand Ice Cream", "Edy's Grand Ice Cream", "Nestle Ice Cream", "CumberlandMinistry", "PQMobileUnit",
    # Food plants and their offices, a shoe store, an insurance agent, a sports agency, a maker of colors for gelato, and listings somebody
    # else has taken over to sell razors, cash on a credit card and shirts (Dec 29, 2026: found by the website each one gives).
    "CJ Foods", "E&E Foods Employment", "Good Old Days Foods", "JTM Foods", "Quality Bakery Products", "Icinginks", "Birkenstock", "Kristel Tate Statefarm",
    "The Player Agency", "ADAMA Colors", "Shop Dao Cạo Nam", "Mpos - Đáo Rút Thẻ Tín Dụng", "Old South Apparel",
]}

# "KEG SOCIAL ORLANDO - Dining", "SERPONE'S PIZZERIA": one word in capitals is how an owner writes a name (JINYA, KPOT), two or more in a
# row are somebody's caps lock.
IN_CAPS = set("AYCE KBBQ BBQ NOLA DTLA BYOB USA NYC ATL LLC SOMA UCLA NOHO SOHO XO AFB ISD EMS".split())
CAPS_RUN = re.compile(r"(?<![\w'’])(?<!, )[A-ZÀ-Þ]+(?:['’][SD])?(?:(?:\s+(?:[&+]\s+)?|-)[A-ZÀ-Þ]+(?:['’][SD])?)+(?![\w'’])")
def calm(m):
    words = re.findall(r"[A-ZÀ-Þ]+", re.sub(r"['’][SD]\b", "", m[0]))
    if sum(1 for w in words if len(w) >= 3 and w not in IN_CAPS and re.search("[AEIOUYÀ-Þ]", w)) < 2:
        return m[0]
    out = re.sub(r"[A-ZÀ-Þ]{2,}(?:['’][SD]\b)?", lambda w: w[0] if w[0] in IN_CAPS or not re.search("[AEIOUYÀ-Þ]", w[0]) else w[0].capitalize(), m[0])
    return SMALL.sub(lambda k: k[0].lower(), out)
def own_s(m):
    """TJ'S is TJ's, UNCLE'S is Uncle's, DAD'S is Dad's and MA'S is Ma's."""
    w = m[1]
    name = len(w) > 3 or len(w) == 3 and re.search("[AEIOUY]", w) or len(w) == 2 and re.fullmatch("[^AEIOUY][AEIOUY]", w)
    return (w.capitalize() if name else w) + m[2] + m[3].lower()
def fix_case(name):
    """What str.title() and some sources get wrong: "Kia'S Eats", "Joey's Bbq",
    "China Bistro Ii". The stored data files were put through this too (Dec 2026)."""
    name = re.sub(r"(?<=[A-Za-z][a-z])(['’])S\b", r"\1s", name)
    name = re.sub(r"\bBbq\b", "BBQ", name)
    name = re.sub(r"\bNyc\b", "NYC", re.sub(r"\bUsa$", "USA", name))
    name = re.sub(r"\bIii\b", "III", name)
    # "Mix'D Up Burgers", "TJ'S Soul & Grill", "Pizza on 23Rd", "Finn Mccools" (Dec 29, 2026)
    if re.search(r"[a-zß-ÿ]{3}", name):
        name = re.sub(r"(?<![\w'’])([A-ZÀ-Þ]+)(['’])([SD])\b", own_s, CAPS_RUN.sub(calm, name))
    name = re.sub(r"(?<=[a-z])(['’])(D|M|Ll|Re|Ve|T)\b", lambda m: m[1] + m[2].lower(), name)
    name = re.sub(r"\b(\d+)(St|Nd|Rd|Th)\b", lambda m: m[1] + m[2].lower(), name)
    name = re.sub(r"\bMc([a-z])(?=[a-z]{3})", lambda m: "Mc" + m[1].upper(), name)
    return re.sub(r"\bIi\b", "II", name)

def repair(name):
    """The name as its owner would write it. "CafÃ©" is "Café" read in the wrong alphabet; flags, emoji and marks left
    hanging at the end are decoration (Dec 28, 2026)."""
    if re.search("[\u00c2\u00c3\u00e2\u00ea-\u00ed][\u0080-\u00bf\u0152-\u2122]", name):
        try:
            name = b"".join(bytes([ord(ch)]) if ord(ch) < 256 else ch.encode("cp1252") for ch in name).decode("utf-8")
        except UnicodeError:
            pass
    name = re.sub("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F\u200B-\u200F\u202A-\u202E\u2060]+", " ", name)
    name = re.sub(r"(?i)[\s–—|-]*\bnow open!*$", "", name)
    name = re.sub(r"[®™©]|\s*\*\*NO ONLINE.*$", "", re.sub(r"\s*[\"”]¢\s*", " • ", name)).replace("SÄ“vÄ", "Sēvā")
    name = name.replace("（", " (").replace("）", ")").replace("{", "(").replace("}", ")").replace("e´", "é")
    name = re.sub(r"[\s,]+\)", ")", re.sub(r"\(\s+", "(", name))
    name = re.sub(r"\s*\*[^*]+\*$|\s/[^/]+/$|\s[/&|,\s–—-]+$|[_*|/]+$|(?<=\s\S{4})(?<=\w)-+$|(?<=[a-z]{6})(?<!^Counter)-+$", "", name)
    return re.sub(r"\s+", " ", name).strip()

# The website a listing gives, as its domain ("dennys.com"), leaving out the
# pages many unrelated restaurants share: social, ordering and menu sites.
PLATFORM = re.compile(r"(facebook|instagram|toasttab|square\.site|squareup|beyondmenu|chinesemenu|menufy|order\.online|"
                      r"doordash|ubereats|grubhub|yelp|google|wixsite|business\.site|menupix|allmenus|clover|chownow|"
                      r"popmenu|spoton|linktr|tripadvisor|seamless|slicelife|hungerrush|zmenu|olo\.com|weebly|wordpress|"
                      r"godaddysites|eatstreet|foodbooking|gloria|restaurantji|bit\.ly|tiktok|twitter|x\.com|youtube|"
                      r"ordering|order\.|online-?order|menu|opentable|^resy\.com|exploretock|sevenrooms|toast\.site|groupon|eventbrite|skytab|ezcater|opendining|ezordernow|myguestaccount|netwaiter|fronteats|smiledining|^orders\.co|chowbus|getsauce|smorefood)", re.I)
def norm(n):
    return re.sub(r"[^a-z0-9]", "", n.lower())
BRAND_SAYS = {}      # "coldstonecreamery" -> "Cold Stone Creamery"


def site_domain(urls):
    for u in urls or ():
        h = re.sub(r"^https?://", "", (u or "").strip().lower()).split("/")[0].split("?")[0]
        h = re.sub(r"^www\d?\.", "", h)
        d = ".".join(h.split(".")[-2:])
        if "." in d and not PLATFORM.search(d):
            return d
    return ""

# The map keeps coffee shops, juice bars, tea shops and bars apart from restaurants. They are read as what they are to
# someone looking for something to eat or drink; a bar only gets this far when its name or its chain says it serves food
# (scripts/places/README.md), and what food is worked out below (Dec 27, 2026).
AS_CAT = {"coffee_shop": "cafe", "smoothie_juice_bar": "casual_eatery", "non_alcoholic_beverage_venue": "casual_eatery",
          "bar": "restaurant", "brewery": "restaurant"}
def as_tax(r):
    return "cafe" if r["cat"] == "coffee_shop" else "bar" if r["cat"] in ("bar", "brewery") else r["tax"] or ""

# Not open yet, or never somewhere to eat, by its own name; the bakery and deli counters of supermarkets, warehouse clubs
# and gas stations; and branches listed by their store code, "WG0265 San Diego" for a WaBa Grill (Dec 28, 2026).
NOT_OPEN = re.compile(r"(?i)\b(?:coming|opening) soon\b|[-–(]\s*opening\)?$|\bnot a retail\b|^voting location\b|^office of the\b|\bregional office\b|\bdining office$|^demo vendor$|^capital one atm\b|\bat (?:the )?(?:\w+ )?state fair\b|\bseasonal store$|\bham holiday express$")
STORE = re.compile(r"(?i)^(?:wal-?mart|sam['’]?s club|kroger|safeway|albertsons|meijer|whole foods|wfm|macy['’]s south coast)\b|^(?:wawa|speedway|bass pro)$")
# Where a bread maker sells yesterday's loaves, or bakes for shops; and the shake clubs of Herbalife's distributors, which their own
# company calls clubs and not shops (Dec 28, 2026).
# Chains that shut, or sold their shops to another chain, while the map goes on showing them, and even their own store list: in
# December 2026 Salad and Go's still held the 70 shops it closed after its bankruptcy in August, and Bahama Breeze's the 14 that shut
# on April 5, with holiday hours. From the news or from the chain's own page of locations, both read on Dec 29, 2026. The second
# pattern is for "street, city, ST" where only some went. A visit by an inspector after the month given keeps a place.
SHUT = [(re.compile(rf"(?i)^(?:{n})"), last, re.compile("(?i)" + where)) for n, last, where in (
    (r"salad and go\b", "2026-08", ""), (r"smokey bones\b", "2026-04", ""), (r"o.?charley.?s\b", "2026-10", ""), (r"sprinkles cupcakes\b", "2025-12", ""),
    (r"sweet chick\b|vinaigrette salad kitchen\b", "2026-11", ""), (r"roscoe.?s house of chicken\b", "2026-12", ""), (r"gringos locos\b", "2026-08", ", FL$"),
    (r"on the border\b", "2026-06", ", (?!CA|FL|NV|SD)[A-Z]{2}$"),      # its franchises in these four states stayed open
    (r"bahama breeze\b", "2026-04", r"^(?:500 Center|3590 Breck|12395 SW 88|10205 River|1251 W|11000 Pines|1540 Rinehart|19600 Haggerty|2000 (?:Route|Rte|NJ)|3309 Wake|"
                                    r"320 Goddard|6100 Robinson|2714 Potomac|15700 South)"),
    (r"true food kitchen\b", "2026-10", r"^(?:10250 Santa Monica|860 S|4303 La Jolla|8888 SW 136|1 W Erie|630 Old Country|11901 Democracy|4052 Worth|1521 ?B? US|7100 Wisconsin)"),
    (r"compass coffee\b", "2026-12", ", (?:DC|MD|VA)$"),      # Caffè Nero bought the chain around Washington; the one in Vancouver, Washington, is another
    # not on the chain's own page
    (r"luby.?s\b", "2026-12", "^(?:10314 East F|2200 S 10th)"), (r"corner bakery\b", "2026-12", "^(?:26440 Ynez|110 N I)"), (r"mimi.?s cafe\b", "2026-12", "^17240 Chesterfield"),
    (r"planta\b", "2026-12", "^99 Krog"), (r"rusty taco\b", "2026-12", "^572 Hank"), (r"bertucci.?s\b", "2026-12", "^495 Union"), (r"roti m", "2026-12", "^100 Maiden"), (r"plnt burger\b", "2026-12", "^1147 Broadway"))]
BREAD = re.compile(r"(?i)^(?:franz|holsum|flowers|oroweat|bunny|sunbeam|nature['’]?s own|entenmann['’]?s|aunt millie['’]?s|wonder(?=\s*(?:bread|hostess))|klosterman|schwebel|butternut)\b(?!.*\b(?:caf[eé]|bakehouse)\b).*\b(?:bakery|baking|bread|outlet)\b")
CLUB = re.compile(r"(?i)\bherbalife\b|\bnutrition club\b|\bclub de nutrici")
CODED = re.compile(r"(?:[A-Z]{1,3}\d{4}\b|\d{4}\s*[-–]\s)")
SMALL = re.compile(r"(?<=\S )(?:And|Of|At|On|In|The|For|With|De|Del|Y)(?= \S)")

SAID = [(re.compile(rf"(?i)\b(?:{a})\b"), b + "_restaurant") for a, b in (("mexican|mexicano|mexicana", "mexican"), ("italian", "italian"), ("chinese", "chinese"), ("indian", "indian"), ("thai", "thai"), ("japanese", "japanese"),
    ("korean", "korean"), ("vietnamese", "vietnamese"), ("greek", "greek"), ("mediterranean", "mediterranean"), ("peruvian", "peruvian"), ("cuban", "cuban"), ("hawaiian", "hawaiian"), ("salvadoran", "salvadoran"), ("caribbean", "caribbean"))]
def said_kind(full, name):
    """What the part cut off a name says the kitchen cooks, when it says one thing: "El Lorito | Mexican"."""
    hits = [b for rx, b in SAID if rx.search(full[len(name):])]
    return hits[0] if len(hits) == 1 else ""


# Food is made here, but nobody walks in for lunch: a school district's kitchen, a shared one, a caterer's, a week of meals in boxes.
BACK_KITCHEN = re.compile(r"(?i)^(?!.*food hall).*\b(?:child nutrition|nutrition services|commercial kitchens?|shared kitchen|culinary incubator|catering kitchen|meal prep|wholesales?)\b")
# "𝑳𝑨 𝑷𝑰𝑨𝒁𝒁𝑨 𝑰𝑻𝑨𝑳𝑰𝑨𝑵 𝑩𝑰𝑺𝑻𝑹𝑶": bold letters borrowed from mathematics, which no one can search for (five restaurants, Dec 29, 2026).
def typed_plain(x):
    return re.sub("[\U0001D400-\U0001D7FF\uFF06\uFF0D\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A\uFF5C]", lambda m: unicodedata.normalize("NFKC", m[0]), x) if x else x
# About 90 names typed as a web address or a handle, spelled out; a brand that writes itself as one word keeps it (Dec 29, 2026).
SPELL = {a.lower(): b for a, b in (x.split(":") for x in (
    "煲仔皇Chaypot King:Claypot King|Halal Smashbuger:Halal Smashburger|Fradeibkln:Fradei Bistro|Albarakagrill:Albaraka Grill|atlanticbakery:Atlantic Bakery|Awesomeempanadas:Awesome Empanadas|Bakarislounge:Bakaris Lounge|Bellasinsimivalley:Bellas in Simi Valley|Bollywoodburritoandbowl:Bollywood Burrito and Bowl|"
    "buddhabodhai:Buddha Bodhai|Cafedeflores:Cafe de Flores|CafeGelabong:Cafe Gelabong|Californiaboba:California Boba|Calypsobitesresto:Calypso Bites Resto|carasauristorante:Carasau Ristorante|"
    "Casagrandemidtown:Casa Grande Midtown|CinCityCheesecakes:Cin City Cheesecakes|CircoRestaurant:Circo Restaurant|cocoluahpizzeria:Cocoluah Pizzeria|CookiesNCream:Cookies N Cream|counterpoint:Counterpoint|"
    "DaSeaFoodConnect:Da Seafood Connect|Doverproteinbar:Dover Protein Bar|Easttowntaco:East Town Taco|EatandEvolve:Eat and Evolve|Eatdrinkbodega:Eat Drink Bodega|Eddyscoffeegrill:Eddy's Coffee Grill|"
    "Eltipicocaribeno:El Tipico Caribeno|Eltoumjacksonhieghts:Eltoum|erickitoosushiscln:Erickitoo Sushi|Fonchysfastfood:Fonchy's Fast Food|Fondaelsobrinokc:Fonda El Sobrino|Freesoulcaffe:Free Soul Caffe|"
    "Freshfrutabowls:Fresh Fruta Bowls|Goatbakeshop:Goat Bakeshop|Goldencatchfishandchips:Golden Catch Fish and Chips|GypsyHighway:Gypsy Highway|Hellojoybird:Hello Joybird|Himalayanhub:Himalayan Hub|"
    "Hondurasmisabor:Honduras Mi Sabor|Hungryghostcoffee:Hungry Ghost Coffee|Ilovewafflecream:I Love Waffle Cream|Jamonjamonwoodfired:Jamon Jamon Wood Fired|Kpopramenfrisco:Kpop Ramen|Kravinwingzhtx:Kravin Wingz|"
    "KremeandKrumbs:Kreme and Krumbs|Laboinarojasteakhouse:La Boina Roja Steakhouse|LaIndustriagrill:La Industria Grill|Leonsmexicangrill:Leon's Mexican Grill|Letsdobrunchatl:Let's Do Brunch|LIGreenMarket:LI Green Market|"
    "LosAltosmexicanrestaurant:Los Altos Mexican Restaurant|LosValedores:Los Valedores|Massimositalianbakeryhershey:Massimo's Italian Bakery|Mexicanfoodpoint:Mexican Food Point|Nitroinfusions:Nitro Infusions|"
    "NonnasRistorante:Nonna's Ristorante|ohkdogtorrance:Oh K-Dog|OKCookieMomster:OK Cookie Momster|omakasetableatl:Omakase Table|Paellasaturdays:Paella Saturdays|painesvillefireandice:Fire and Ice|"
    "PandorasDestin:Pandora's Steakhouse|PerrysBurgers:Perry's Burgers|pescatorebyob:Pescatore BYOB|PhamilyTeaHouse:Phamily Tea House|PivotPleasanton:Pivot|Popsdowntownstl:Pops Downtown|pupuseriaadelita:Pupuseria Adelita|"
    "RaizesChicago:Raizes|Selfcaresips:Self Care Sips|Serenassoulfood:Serena's Soul Food|Sharkschickensfishseafood:Sharks Chicken & Fish|sirvindelights:Sirvin Delights|SnackatJacked:Snack at Jacked|"
    "SoosanghanPocha:Soosanghan Pocha|Soulbowlandcafeseoul:Soul Bowl and Cafe Seoul|SprinkledByG:Sprinkled by G|Strugglebeardbakery:Struggle Beard Bakery|Tacotacomexicano:Taco Taco Mexicano|"
    "TAJRhodeIsland:TAJ Rhode Island|TandoorTales:Tandoor Tales|thaifoodchandler:Thai Food Chandler|ThaiWoodburn:Thai Woodburn|ThayirsadamBerkeley:Thayir Sadam|Thebasilthaicuisine:The Basil Thai Cuisine|"
    "thebellaromapizza:The Bella Roma Pizza|Thechavezsnaksbars:The Chavez Snaks Bars|TinyBrickOven:Tiny Brick Oven|ToastWhittier:Toast Whittier|TortasyBirriaelchacho:Tortas y Birria El Chacho|"
    "twentyonegrains:Twentyone Grains|TzocoHealdsburg:Tzoco|Ujitiemdessert:Uji Time Dessert|Wildberrycake:Wildberry Cake|WiredCoffeeEspress:Wired Coffee Espress|Wiseguysbelleville:Wiseguys|WorldOfWhiskey:World of Whiskey|"
    "Xcaretgrillcantinaws:Xcaret Mexican Grill & Cantina|YokohamaGreenwood:Yokohama|Yoliesrestaurantbk:Yolie's Restaurant|YRPizzaPlanetReedley:YR Pizza Planet|Yuanjerseycity:Yuan|ZenhibachiMckinney:Zen Hibachi|"
    "zeytunavenue:Zeytun Avenue|"
    # letters lost on the way: a macron, an accent, a dish's name set in another alphabet
    "Bibibowlusa:Bibibowl|eatprasino:Prasino|Getaxpress:Geta Xpress|Lamhaagroup:Lamhaa|LENOXTHAI:Lenox Thai|Sushikansj:Sushi Kan|Yumofindiamckinney:Yum of India|uncledonskitchen:Uncle Don's Kitchen|"
    "Restaurantbijan:Restaurant Bijan|ilbottegonehalcyon:Il Bottegone|Jasminericelv:Jasmine Rice|Applesbyterri:Apples by Terri|Jinsbrookline:Jin's|Redefinedfoodco:Redefined Food Co.|Perfectsubs:Perfect Subs|"
    "Fiestabowls:Fiesta Bowls|Thewildmug:The Wild Mug|Overricecfl:Over Rice|"
    # a listing somebody else took over: the address, phone and website are the diner's
    "Mua bán xe toàn quốc:Johnny B. Good's Diner|"
    "The Feast at MÅkapu LÅ«Ê»au:The Feast at Mōkapu Lūʻau|MÄze:Māze|ilusioÌn Restaurant & Cocktail Lounge:Ilusión Restaurant & Cocktail Lounge|ARABITęs:Arabites|Espresso Bar,,Tiger”:Espresso Bar Tiger|Holly Crabx熊猫外卖可点:Holly Crab").split("|"))}

# What a source leaves in an address after everything else is off it (Dec 29, 2026: about 800, each kind read): "Ste 150 150", "10300 - Forest
# Hill Blvd", "902 - 904 Wildwood Dr", "443 Morrison Rd Hamilton Rd @ I-270", "2520Santa, Clara Ave", "1 Joppa Rd suite 151".
HANGS = re.compile(r"[\s.,;:#&/–-]+$")
# "994 6th Ave Temporary Closed", "354 S Maple St Online orders only", "Mobile Unit (Various locations)": a chain's own note that nobody can eat
# there now. And the words an unfinished entry still carries: "Suite TBD", "Former Pier I Imports", "temp address".
NOT_NOW = re.compile(r"(?i)\b(?:permanently|temporar(?:il)?y) closed\b|\bclosed(?: for|(?: -|,)? re)|\bonline orders? only\b|\btest location\b|\bmobile unit\b")
UNFINISHED = re.compile(r"(?i)[\s,]+(?:(?:suite|ste|unit)[ #-]*)?(?:tbd|tba|n/a|address to change|temp address|former [a-z][\w ]+)$|(?<=\S)\s+unknown(?= \()")
# A gap beside a dash: "12009 N I- 35 Service Rd", "Suite- 1272", "721 -15 N Brightleaf Blvd", "7410 Laurel - Bowie Rd", "W Sunrise Blvd - Unit 855".
STATE_ROAD = "|".join(STATES) + "|I|US|SR|CR|FM"
TWO_TOWNS = re.compile(r"^(\d+\w?\s+(?:[NSEW]\s)?[A-Z][\w']+(?:\s[A-Z][\w']+)?)\s([-–])\s([A-Z][\w']+(?:\s[A-Z][\w']+)?\s(?:Rd|Road|Hwy|Highway|Pike|Tpke|Turnpike)\b)")
def no_gap(s):
    s = re.sub(r"\s*\[[^\[\]]*\]$|,?\s*\{.*$|\*+$", "", s)                                        # "925 Camino De La Reina [Mission Valley]", "{Inside Wal-Mart"
    s = re.sub(r"(?i)(?<=[a-z.])\s*\((?!walmart|gates)[^()]*\),?\s+(?=(?:ste|suite|unit|space|#)\b)", " ", s)      # "7225 Rivers Ave(across from Target) Ste 203"
    s = re.sub(r"(?i)\s*\((?:not at airport|building \d+)\)$|\s*,?\s+between\s.*\bstreets$", "", s)
    s = re.sub(r"(?i)\b(ste|suite|unit)\.\.+\s*", r"\1 ", s)
    if not re.search(r"\s[-–—]|[-–—]\s", s):
        return s
    s = re.sub(rf"\b({STATE_ROAD})\s?-\s?(?=\d)", r"\1-", s)
    s = re.sub(r"^(\d+)\s?-\s?(\d+|[A-Z])(?=\s)", r"\1-\2", s)
    s = re.sub(r"^(\d+) ([A-Z])\s?-\s(?=[A-Z])|\b(\d+)\s-\s([A-Z])$", lambda m: f"{m[1]}-{m[2]} " if m[1] else f"{m[3]}-{m[4]}", s)      # "12599 A- Olive Blvd", "Convoy St 102 - A"
    s = re.sub(r"(?i)\b(suite|ste|unit|spc|space|bay)\s?-\s+(?=\w)", r"\1 ", s)
    s = re.sub(r"((?:\b(?:Ste|Suite|Unit|Spc|Space|Rm|Room|Bay)\s|#)[A-Z]{1,2}|\d[A-Z]?|(?<=\s)[A-DF-MO-RT-VX-Z])\s?-\s?(?=\d+\b(?!\s+[A-Z][a-z]))", r"\1-", s)      # "Ste B - 210", "Ste 125 - 129"
    s = TWO_TOWNS.sub(r"\1\2\3", re.sub(r"\bK- (?=State\b)", "K-", s))
    s = re.sub(rf"\s[-–—]+\s(?:{'|'.join(STATES)})$", "", s)
    s = re.sub(r"\s+[-–—]+\s*|(?<=\w)[-–—]+\s+", ", ", s)
    return re.sub(r"(?<=\s)(\S.{5,}?),? \1$", r"\1", s)                                                  # "Building N, Space 5 Building N, Space 5"
A_ROAD_TOO = r"(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Ln|Way|Pike|Pkwy|Hwy \d+|US \d+)"
NOTE_AT = re.compile(rf"^(\d\S*\s.*?\b{A_ROAD_TOO}(?: [NSEW]{{1,2}})?)(?:\s+(?:(?:RT|Rt|US|SR)[ -]?\d+|I-\d+|[A-Z][a-z]+ (?:Rd|Ave|St|Blvd|Dr|Pike)))?\s+@\s.*$")
IN_SMALL = re.compile(r"(?<= )(?:[nsew](?= [A-Z\d])|(?:st|rd|dr|ln|ct|pl)(?=$|,| )|[a-z]{3,})(?![\w'’&/.-])")
STAYS_SMALL = set("and the for del los las aka des von van der near between behind inside next adjacent across from with".split())
def last_touch(s):
    s = HANGS.sub("", UNFINISHED.sub("", HANGS.sub("", s)))
    s = re.sub(r"\b((?:[A-Z][\w'’.-]* ){1,4}[A-Z][\w'’.-]*) \1$", r"\1", s)      # "Campus Dr Stamp Student Union Stamp Student Union"
    if not re.match(r"^\d+(?:St|Nd|Rd|Th)\b", s):
        s = re.sub(r"^(\d+)([A-Z][a-z]{2,})", r"\1 \2", s)
    s = re.sub(r"^(\d+\s+(?:Santa|San|Los|Las|El|La|[NSEW]|North|South|East|West)),\s+(?=[A-Z])", r"\1 ", s)
    if not re.search(r"(?i)\b(?:county|co) r(?:oa)?d \w \w$", s):      # County Rd E runs east: "County Rd E E"
        s = re.sub(r"(?i)(?<=\s)([#(]?)(\S*\d\S*|[a-z]|[ns][ew]|st|rd|ave|blvd|dr|city|walmart|pentagon)\s+\2$", r"\1\2", s)
    m = re.match(r"^(\d+) [-–] (\d+)(?=\s)(?!(?:st|nd|rd|th)\b)", s)
    if m:                                                                # a range of doors, or a store's number set before the door's own
        a, b = int(m[1]), int(m[2])
        s = (f"{m[1]}-{m[2]}" if a < b <= a + 40 or b < a else m[2]) + s[m.end():]
    s = re.sub(r"^(\d+(?:-\d+)?) [-–] (?=\d+(?:st|nd|rd|th)\b|[NSEW]\s|[A-Z][\w.])", r"\1 ", s, flags=re.I)
    s = re.sub(r"^(\d+) [-–] ([A-Z]),? (?=\S)", r"\1-\2 ", s)
    s = re.sub(r"(?i)\b(unit|ste|suite) [-–] (?=\w)", r"\1 ", re.sub(r",\s*[-–]\s+", ", ", s))
    s = re.sub(r"(?i)\s+[-–]\s+corner of\b.*$", "", re.sub(r"\bTarget - T\d+$", "Target", s))
    s = NOTE_AT.sub(r"\1", re.sub(r"\s*\([^()]*@[^()]*\)", "", s))
    s = re.sub(r",?\s*Ms:\S+$", "", re.sub(r"(?i)\s+non participating\b.*$", "", s))
    s = re.sub(r"\bU S (?=(?:Hwy|Highway|Route|\d))", "US ", s)
    s = re.sub(r"(?<=[ .(/])[A-Z]{5,}\b|(?<= )(?:AVE|BLVD|PKWY|HWY|ST|RD|DR)(?=,)", lambda m: m[0].capitalize(), s)
    s = IN_SMALL.sub(lambda m: m[0] if m[0] in STAYS_SMALL else m[0].upper() if len(m[0]) == 1 else m[0].capitalize(), s)
    s = re.sub(r"(?<= )(Ste|Suite|Unit|Space|Bldg|Building) ([a-z])(?=$|,| \d)", lambda m: f"{m[1]} {m[2].upper()}", s)
    s = re.sub(r"(?<=[ ,])((?:Ste|Suite|Unit|Space|Spc) #?|# ?)(\d*[a-z]\d*)$", lambda m: m[1] + m[2].upper(), s)      # "Suite 4a", "#d", "Ste b3"
    s = re.sub(r"(?<= )([A-Z]) #\1$", r"#\1", s)                                                                # "W Indian School Rd J #J"
    s = re.sub(r"^(\d+)([NSEWnsew]) (?=(North|South|East|West|[NSEW])\b)", lambda m: f"{m[1]} " if m[2].upper() == m[3][0] else m[0], s)      # "815n N Judge Ely"
    s = re.sub(r"\b(St|Ave|Blvd) (?:St|Street)(?= #| Suite| Ste| Unit)", r"\1", s)
    s = re.sub(r"\b(St|Ave|Blvd) (?:St|Street) (?=\d{2,}$|[A-Z]$)", r"\1 Ste ", s)                                # "33 Boylston St St 3330"
    s = re.sub(r"(?i)\s+drive[ -](?:thru|through) only$", "", s)
    s = re.sub(r"(?<= )# (?=\w)", "#", s)
    return HANGS.sub("", no_gap(HANGS.sub("", s)))


# "2 Cattano Ave, 32 Speedwell Ave": two doors on one line. The first stays, unless it is no address by itself ("99 Restaurants, 10
# Main Street") or both are one number, when the second is the tidier ("14500 West Colfax Ave Entrance 3 and 3N Space 334A, 14500 W
# Colfax Ave"). About 45 places (Dec 29, 2026).
ROAD_WORD = r"(?:st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|hwy|highway|pkwy|parkway|ln|lane|way|ct|court|cir|circle|pl|place|pike|broadway|us-?\d+)\b"
TWO_DOORS = re.compile(rf"(?i)^(.+?),\s*(\d[\d/-]*\s+[^,]*\b{ROAD_WORD}.*)$")
def first_door(street):
    street = re.sub(r"(?<=\d)\s*&,\s*\d+(?=\s)", "", street)      # "87-82 &, 84 Parsons Blvd"
    street = re.sub(r"(?<=\d)[ -]1, 2(?= )", " 1/2", street)      # "4661 1, 2 Hollywood Blvd"
    m = TWO_DOORS.match(street)
    if not m:
        return street
    a, b = m[1], m[2]
    while (n := TWO_DOORS.match(b)):
        b = n[2]
    num = lambda x: re.match(r"[\d-]*", x)[0]
    return b if num(a) == num(b) or not re.search(rf"(?i)^\d[\w-]*\s.*\b{ROAD_WORD}|^\d+[EWNS]?\s+broadway\b", a) else a.strip(" ,")
def clean(r):
    if r["status"] == "permanently_closed" or r["status"] == "temporarily_closed":
        return None
    if r["status"] is None and r["conf"] < 0.85:
        return None
    if r["conf"] < 0.7:
        return None
    name = ((typed_plain(r["name"]) if r["ver"] & 13 else r["name"]) or "").strip()
    if not (2 <= len(name) <= 60) or BAD_NAME.search(name) or name.lower() in NOT_PLACES:
        return None
    if CATERING_ONLY.search(name) and not FOODISH.search(name):
        return None
    if HALL.search(name) and not DINING.search(name):
        return None
    if PROFESSIONAL.search(name) and not FOODISH.search(name):
        return None
    name = re.sub("[\u00ad\u200b-\u200f\u2060\ufeff\x80-\x9f]", "", repair(html.unescape(name)).replace("´", "'"))   # "Bellevue Restaurant &amp; Pub", "Andy´s"
    name = SPELL.get(name.lower(), name)
    if NOT_OPEN.search(name) or STORE.search(name) or BREAD.search(name) or CLUB.search(name) or "herbalife.com" in (r["web"] or "").lower():
        return None
    if r["brand"] and CODED.match(name):
        name = r["brand"].strip()
    if "_" in name:
        name = re.sub(r"_+", " ", name).strip()
    # "Dairy Queen (Treat)", "Teriyaki One (Drive-thru)", "Fat Moes - Hawthorne Location": what a name carries at its end
    # for the map's sake, unless too little is left without it ("B.O.T (Bar of Thailand)").
    bare = re.sub(r"(?i)\s*[-–—|]\s*[^-–—|]*\blocation$", "", re.sub(r"\s*\([^()]*\)$", "", name)).strip()
    if len(re.sub(r"[^A-Za-z]", "", bare)) >= 4:
        name = bare
    if (name.isupper() and len(name) > 4) or (name.islower() and " " in name):
        name = SMALL.sub(lambda m: m.group(0).lower(), name.title())
    name = fix_case(name)
    # "I'm donut ?", "Caribou Club , L Td", "T&Z Snack Shack .": a space before
    # punctuation, and a full stop after a word. "Dickey's Barbecue Pit
    # (Riverside, CA": a bracket the source never closed.
    name = re.sub(r"\s+([,.!?:;])", r"\1", name)
    name = re.sub(r"(?<=[A-Za-z]{4})\.$", "", re.sub(r"\s*\([^)]*$", "", name)).strip(" ,")
    code = re.match(r"\s*(\d{4,5})\b", r["zip"] or "")
    code = "" if not code else code[1] if len(code[1]) == 5 else "0" + code[1]       # "7306" is Jersey City's 07306
    if (r["city"] or "") == "ニューヨーク":
        r["city"], r["reg"] = "New York", "NY"
    line, city, reg, zip_ = door(html.unescape(typed_plain(r["street"]) or ""), (r["city"] or "").strip(), re.sub(r"^[A-Z]{2}-", "", (r["reg"] or "").strip()), code)
    if re.match(r"^\d+\s+(?=\w*\d)(?!\d+(?:st|nd|rd|th)\b)[a-z]\w{4,}$", line):
        return None      # "1 i28brl": somebody's test record
    full, name = name, tidy_name(name, city, reg, line)
    if re.search(r"^\d+\s.*(?:\b[A-Z]{2}\.?,?\s+\d{5}|,\s*[A-Z]{2})$", name) and not r["brand"]:
        return None      # "1902 Hwy 45 N, Ste2 Columbus MS 39705": an address, and nothing about what is there
    if len(name) < 2 or NOT_EATERY.search(name) or BACK_KITCHEN.search(name) or r["tax"] == "candy_store" or name.lower() in NOT_PLACES:
        return None
    if NO_KITCHEN.search(name) and not FOODISH.search(name) and not re.search(r"(?i)brunch|ristorante|dining|lounge|at.*golf", name):
        return None
    if TRUCK.search(name) and not HAS_ROOM.search(name) and not ((r["ver"] or 0) & 4 and r["hours"]):
        return None
    # A branch filed under its store number or its town ("Storrs CT #162 - University of Connecticut", "Fairfax, VA -
    # George Mason University") takes the name on the brand's own store list.
    if r["onlist"] and r["brand"] and re.search(r"#\s*\d+|^[A-Za-z .']+,?\s[A-Z]{2}\s*(?:-|#|$)", name) and norm(r["brand"]) not in norm(name):
        name = r["brand"].strip()
    a = {"freeform": line, "locality": city, "region": reg, "postcode": zip_}
    if not a["freeform"]:
        return None
    if re.search(r"(?i)\b(apartment|apt)\b", a["freeform"]):
        return None  # a home address: a home business or a bad record, not somewhere to eat
    if not re.match(r"^\d+(?!\d*(?:st|nd|rd|th)\b)", a["freeform"].strip(), re.I):
        return None  # no street number ("9th St"): a mall, a campus building or a bad record, not a findable door
    if re.match(r"^[2-9CFGHJMPQRVWX]{4}\+[2-9CFGHJMPQRVWX]{2,3}\b", a["freeform"].strip()):
        return None  # "9XWV+PPJ": a map code
    # "75 9th Avenue(at W 15th St": a cross-street note, cut off in the source. The door is the part before it.
    street = re.sub(r"\s*\((?:at|near|between|corner)\b[^)]*\)?", "", html.unescape(a["freeform"]).strip(), flags=re.I)
    street = re.sub(r"\s*\([^)]*$", "", street).strip(" ,")
    # "64 W Mercury St 64 W Mercury St": the same street line given twice.
    street = re.sub(r"^(.+?)\s+\1$", r"\1", street, flags=re.I)
    # "1000 Palisades Center Dr W , Fc-09" and "1199 N Washington Blvd 301)".
    street = re.sub(r"\s+([,.])", r"\1", street)
    if street.count(")") > street.count("("):
        street = street.replace(")", "")
    # "3030 E Main; Ste A10", "525 N Federal Hwy Ste: 500", "117_119 Terhune Ave", "90-15 Queens Blvd Kiosk_59764fd357dcd2096c000094"
    street = re.sub(r"(?i)\s*\bkiosk_[0-9a-f]{8,}|\s*\blocated in:.*$", "", re.sub(r"(?<=\d)_(?=\d)", "-", re.sub(r"\s*;\s*", ", ", street)))
    street = re.sub(r"(?i)\b(ste|suite|unit|space(?: ?#| no)?)\s*:\s*", r"\1 ", street).strip(" ,")
    street = last_touch(quiet(no_corner(HANGS.sub("", street))))
    if NOT_NOW.search(street):
        return None
    # "701 Market Street Philadelphia PA 19106", "7000 Arundel Mills Cir Hanover, MD 21076 Space #K003A-2"
    if len(city) > 3 and len(reg) == 2:
        street = re.sub(rf"(?i)(?<=\w)[\s,.]+{re.escape(city)},?\s+{reg}\b(?:\s+\d{{5}}\b)?", "", street).strip(" ,") or street
    street = first_door(street)
    if any(rx.search(name) and (r["vdate"] or "") <= last and where.search(f"{street}, {city}, {reg}") for rx, last, where in SHUT):
        return None
    if "°" in street or not re.search(r"[A-Za-z]", street):      # "84.3648° W", "741555352": not a door anyone can find
        return None
    if re.search(r"(?i)\bcinemark\b|\band xd\b", street):      # "Pizza Hut Express, 440 S Teller St, Cinemark #478": past the ticket check
        return None
    if r["brand"]:
        BRAND_SAYS.setdefault(norm(r["brand"]), r["brand"])
    return {
        "n": name, "lat": round(r["y"], 5), "lng": round(r["x"], 5),
        "cat": AS_CAT.get(r["cat"], r["cat"]), "tax": said_kind(full, name) if as_tax(r) in ("", None, "restaurant", "casual_eatery") and full != name and said_kind(full, name) else as_tax(r), "brand": bool(r["brand"]),
        "conf": r["conf"], "st": street, "loc": (a.get("locality") or "").strip(),
        "reg": re.sub(r"^[A-Z]{2}-", "", (a.get("region") or "").strip()), "zip": (a.get("postcode") or "")[:5],
        "web": bool(r["web"]), "bk": norm(r["brand"] or ""), "dom": site_domain([r["web"]]),
        # What backs the listing up, and what is known about it: evidence bits (1 inspection file, 2 the brand's store
        # list, 4 its own website shows this address or phone number, 8 owner-kept map record), month of the last
        # inspection, posted hours, price tier, feature bits, licensed seats, phone, on a brand's list.
        "ver": r["ver"], "vd": r["vdate"] or "", "hrs": sane_hours(r["hours"]), "price": r["price"] or 0, "fl": r["flags"] or 0,
        "seats": r["seats"] or 0, "ph": re.sub(r"\D", "", r["phone"] or "")[-10:], "onlist": bool(r["onlist"]), "id": r["id"],
    }

places = [p for p in map(clean, t) if p]
print("usable places", len(places), file=sys.stderr)

# A listing named for nothing but its own town: "Tampa, FL - Fowler Ave" is a
# Blaze Pizza, "Lakeland, FL" a Krystal and "Grand Prairie, TX" a Portillo's;
# the brand is in the website each gives. Such a listing takes the name most
# listings on that website use, when one name has at least half of them and
# three or more listings. With no website to go by ("Granbury, TX", "Culver
# City, CA 90230") it says nothing about what it is, and goes (Dec 20, 2026).
TOWN_NAME = re.compile(r"^\s*([^,]+?)\s*,\s*[A-Z]{2}\b")
def town_named(p):
    m = TOWN_NAME.match(p["n"])
    return bool(m) and bool(p["loc"]) and m.group(1).lower() == p["loc"].lower()
names_on_site = defaultdict(Counter)
for p in places:
    if p["dom"] and not town_named(p):
        names_on_site[p["dom"]][p["n"]] += 1
kept, renamed, unnamed = [], [], 0
for p in places:
    if town_named(p):
        on_site = names_on_site.get(p["dom"]) if p["dom"] else None
        top = on_site.most_common(1)[0] if on_site else None
        if not top or top[1] < 3 or top[1] / sum(on_site.values()) < 0.5:
            unnamed += 1
            continue
        renamed.append((p["n"], top[0]))
        p["n"] = top[0]
    kept.append(p)
places = kept
print("listings named only for their town:", len(renamed), "given their brand's name,", unnamed, "dropped",
      renamed[:8], file=sys.stderr)

# One chain, one name (Dec 27, 2026). The sources write the same chain several ways: "Starbucks Coffee Company" and
# "Starbucks", "Dunkin Donuts" and "Dunkin'", "Qdoba", "QDOBA Mexican Eats" and "Qdoba Mexican Grill". Spellings that differ only
# in capitals, accents and punctuation all take the commonest one; the rest are listed here, from a read of every
# chain in the data with 40 branches or more.
def squash(n):
    n = re.sub(r"(?i)(?<=\S)\s+and\s+(?=\S)", " ", n)   # "Braum's Ice Cream & Dairy Store" and "... Ice Cream and Dairy Store"
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", n.lower()).encode("ascii", "ignore").decode())
SAY = {k: v for v, ks in {
    "Starbucks": "starbucks starbuckscoffeecompany starbuckscoffee starkbucks", "Dunkin'": "dunkin dunkindonuts", "Domino's": "dominos dominospizza burlingtonwinooskidominos",
    "Papa Johns": "papajohns papajohnspizza", "Little Caesars": "littlecaesars littlecaesarspizza littleceasers littleceaserspizza", "Sonic Drive-In": "sonicdrivein sonic",
    "Jersey Mike's": "jerseymikes jerseymikessubs", "Denny's": "dennys dennysrestaurant", "Applebee's": "applebees applebeesgrillbar applebeesneighborhoodgrillbar",
    "Raising Cane's": "raisingcanes raisingcaneschickenfingers", "Dairy Queen": "dairyqueen dairyqueenstore dairyqueenrestaurant",
    "DQ Grill & Chill": "dqgrillchill dqgrillchillrestaurant dairyqueengrillandchill dairyqueengrillchill", "Dutch Bros Coffee": "dutchbros dutchbroscoffee",
    "Qdoba": "qdoba qdobamexicangrill qdobamexicaneats", "Popeyes": "popeyes popeyeslouisianakitchen popeyeslouisianachicken", "Potbelly": "potbelly potbellysandwichshop",
    "Bojangles": "bojangles", "Honey Baked Ham": "honeybakedham thehoneybakedhamcompany", "A&W": "aw awrestaurant awrestaurants", "Bob Evans": "bobevans bobevansrestaurants",
    "Bonchon": "bonchon bonchonchicken", "L&L Hawaiian Barbecue": "llhawaiianbarbecue landlhawaiianbarbecue", "Jack's": "jacks jacksfamilyrestaurant", "Togo's": "togos togossandwiches",
    "Great Harvest Bread Co.": "greatharvestbreadco greatharvestbreadcompany greatharvestbread", "The Melting Pot": "meltingpot themeltingpot themeltingpotrestaurant",
    "Perkins": "perkinsamericanfoodco perkinsrestaurantbakery perkinsrestaurantandbakery perkinsfamilyrestaurant", "Papa Murphy's": "papamurphys papamurphystakenbakepizza",
    "Aroma Joe's": "aromajoes aromajoescoffee", "MOOYAH": "mooyah mooya mooyahburgersfriesshakes mooyahburgers mooyahburgersfriesandshakes", "Crumbl Cookies": "crumbl crumblcookies",
    "Charleys Cheesesteaks": "charleyscheesesteaks charleysphillysteaks charleyscheesesteaksandwings charleyscheesesteakswings charleysgrilledsubs",
    "LaRosa's Pizzeria": "larosaspizzeria larosaspizza", "Cheba Hut": "madisongilmanchebafam milwaukeekinnickinnicchebafam newmexicochebafam", "Chick-fil-A": "chickfila chicfila chicfilla chickfilla cfauptownmemphis cfa288broad",
    "Buffalo Wild Wings": "buffalowildwings bwwdetroitmi bdubsaustintown", "Schlotzsky's": "schlotzskys shlotzkys", "Handel's Homemade Ice Cream": "handelshomemadeicecream handelshendersonville",
    "IHOP": "ihop internationalhouseofpancakes internationalhouseofpancake ihopinternationalhouseofpancake ihopinternationalhouseofpancakes", "KFC": "kfc kentuckyfriedchicken", "Ben & Jerry's": "benjerrys", "Little Daddy's Gumbo Bar": "littledaddysgumbobar historicdowntowngalvestontx",
    "P. Terry's Burger Stand": "pterrysburgerstand pterrys drippingsprings lakecreek williamcannon stoneoak slaughter24hours", "Pizza Twist": "pizzatwist pt",
    "Winchell's": "winchells winchellsdonuthouse winchellsdonuts", "The Original Pancake House": "theoriginalpancakehouse originalpancakehouse", "sweetFrog": "sweetfrog sweetfrogpremiumfrozenyogurt",
    "Robeks": "robeks robeksfreshjuicessmoothies robeksjuice", "Golden Krust": "goldenkrust goldenkrustcaribbeanrestaurant goldenkrustcaribbeanbakerygrill", "Golden Corral": "goldencorral goldencorralbuffetgrill",
    "Chopt Creative Salad Co.": "choptcreativesaladco chopt", "Braum's Ice Cream & Dairy Store": "braumsicecreamdairystore braums", "Ninety Nine Restaurant & Pub": "ninetyninerestaurantpub 99restaurants ninetynine",
    "Pick Up Stix": "pickupstix pickupstixfreshasianflavors", "Carl's Jr.": "carlsjr sanysidro", "Kung Fu Tea": "kungfutea kftlittleton kftmarketplace", "P.F. Chang's": "pfchangs txftworthalliance", "Imo's Pizza": "imospizza kirkwoodimos downtownstlouis4thstreet",
    "Rubio's Coastal Grill": "rubios rubioscoastalgrill rubioscoastalgrille", "Mission BBQ": "missionbbq missionbarbecue missionbarbeque", "Steak 'n Shake": "steaknshake steakandshake stakeandshake stakenshake", "Smashburger": "smashburger smashbuger",
    "Smallcakes": "smallcakes smallcakescupcakery smallcakescupcakerycreamery smallcakescupcakeryandcreamery", "World of Beer": "worldofbeer", "Runza": "runza runzarestaurant", "Chipotle Mexican Grill": "chipotlemexicangrill chipotle chilpolte chiptole huronstclaire lubbocksouth kingsport", "Gong Cha": "gongcha gongchausa",
    "Häagen-Dazs": "haagendazs haagendazsshop", "Subway": "subway subwayrestaurant subwayrestaurants", "Hungry Howie's Pizza": "hungryhowiespizza hungryhowies hungryhowiespizzaandsubs",
    "Tous Les Jours": "touslesjours touslesjoursbakeryandcafe touslesjoursbakerycafe", "Café Zupas": "cafezupas", "Rita's Italian Ice": "ritasitalianiceandfrozencustard ritasitalianice",
}.items() for j in ks.split() for k in (j, j.replace("and", ""))}
# Chains that write the town into every branch's name, "bb.q Chicken Suwanee", "SoBol Bayshore", or their menu, "Pure Green - Juice Bar
# Hoboken" (Dec 28, 2026: about 260 branches of 23 chains, each name read).
IN_FULL = [(re.compile("(?i)" + a), b, st) for a, b, st in (
    (r"^bb\.?q chicken\b", "bb.q Chicken", ""), (r"^crafty crab\b", "Crafty Crab", ""), (r"^so ?bol\b", "SoBol", ""), (r"^pure green\b", "Pure Green", ""), (r"^k-?pot\b", "KPOT Korean BBQ", ""),
    (r"^taichi (?:bubble|boba|express)\b", "Taichi Bubble Tea", ""), (r"^ralph['’]?s (?:famous )?(?:italian )?ices?\b", "Ralph's Famous Italian Ices", ""),
    (r"^whit['’]?s (?:frozen custard\b|cleveland$)", "Whit's Frozen Custard", ""), (r"^happy lemon\b(?!.*mochinut)", "Happy Lemon", ""), (r"^hard rock caf[eé]\b", "Hard Rock Cafe", ""),
    (r"^big boy restaurant$", "Big Boy", ""), (r"^frisch['’]?s big boy restaurant$", "Frisch's Big Boy", ""), (r"^jollibee\b", "Jollibee", ""), (r"^williams chicken\b", "Williams Chicken", ""),
    (r"^twistee treat\b", "Twistee Treat", ""), (r"^fogo de ch[aã]o\b", "Fogo de Chão", ""), (r"^mr\.? (?:&|and) mrs\.? crab\b", "Mr. and Mrs. Crab", ""), (r"^la granja\b(?! de oro)", "La Granja", "FL"),
    (r"^just pok[eé]\b", "Just Poké", ""), (r"^kung fu tea\b(?!.*ramen)", "Kung Fu Tea", ""), (r"^teaspoon\b", "Teaspoon", ""), (r"^sushi sake\b", "Sushi Sake", "FL"),
    (r"^crumbl\b", "Crumbl Cookies", ""), (r"^tsaoc+a+\b", "Tsaocaa", ""),
    (r"^pho hoa (?:and|\+) jazen tea$", "Pho Hoa", ""), (r"^dig inn$", "DIG", ""))]
in_full = 0
for p in places:
    for rx, to, st in IN_FULL:
        if rx.search(p["n"]) and (not st or p["reg"] == st):
            in_full += p["n"] != to
            p["n"] = to
            break
print("small chains by their plain name:", in_full, file=sys.stderr)
spelled = defaultdict(Counter)
for p in places:
    spelled[squash(p["n"])][p["n"]] += 1
one_name = 0
for p in places:
    k = squash(p["n"])
    say = SAY.get(k) if SAY.get(k) and (k != "jacks" and k != "aw" and k != "sonic" or p["onlist"]) else spelled[k].most_common(1)[0][0] if k and sum(spelled[k].values()) >= 15 else p["n"]
    if say != p["n"]:
        p["n"] = say
        one_name += 1
print("one chain, one name:", one_name, "listings respelled", file=sys.stderr)

# A chain's branches under a longer name, an older one or their own town: "Red Robin Gourmet Burgers And Brews", "Famous Dave's
# Bar-B-Que", "Condado East Liberty". Where a website has five listings or more and one name has half of them, the others on it that
# start with the same two words (or with a first word hardly anyone else uses) take that name, cut to the shortest form the chain
# itself goes by. A name that says it is another kind of branch ("Express", "Cantina", an airport terminal) stays (Dec 28, 2026).
BRANCH_KIND = re.compile(r"(?i)\b(?:express|go|cantina|truck|trailer|cart|biergarten|reserve|catering|terminal|airport|concourse|gate|kiosk|buffet|commissary)\b")
LONG_FORM = {"penn-station.com"}   # "Penn Station" alone is a railway station
def name_ws(n):
    n = unicodedata.normalize("NFKD", n.lower().replace("’", "").replace("'", "")).encode("ascii", "ignore").decode()
    return [w for w in re.sub(r"[^a-z0-9 ]", "", n.replace("-", " ").replace("/", " ")).split() if w != "and"]
def cut_to(name, k):
    out, got = [], 0
    for t in name.split():
        w = name_ws(t)
        if got >= k and (w or got > k):
            break
        out.append(t)
        got += len(w)
    return re.sub(r"[\s,\-–—&+|•:(]+$", "", " ".join(out)) if got == k and len(out) < len(name.split()) else name
on_site, first_w, site_first = defaultdict(Counter), Counter(), Counter()
for p in places:
    w = name_ws(p["n"])
    if w:
        first_w[w[0]] += 1
        if p["dom"]:
            on_site[p["dom"]][p["n"]] += 1
            site_first[(p["dom"], w[0])] += 1
usual, took = {}, Counter()
for d, c in on_site.items():
    total, (top, k) = sum(c.values()), c.most_common(1)[0]
    w = name_ws(top)
    if total >= 5 and k / total >= 0.5 and w:
        own = site_first[(d, w[0])] / first_w[w[0]] >= 0.8
        forms = [len(name_ws(n)) for n, m in c.items() if m >= 2 and name_ws(n) == w[:len(name_ws(n))] and not BRANCH_KIND.search(n)
                 and (len(name_ws(n)) >= 2 or own and len(w[0]) >= 5)]
        # a name settled above; not a sister brand on the same site (Yum Yum Donuts and Winchell's share one)
        ours = next((n for n, m in c.most_common() if m >= 2 and SAY.get(squash(n)) == n and name_ws(n)[:1] == w[:1]), "")
        usual[d] = (ours or (top if d in LONG_FORM or not forms else cut_to(top, min(forms))), w, own)
for p in places:
    if p["dom"] not in usual or BRANCH_KIND.search(p["n"]):
        continue
    say, w, own = usual[p["dom"]]
    mine = name_ws(p["n"])
    if p["n"] != say and mine and (mine[:2] == w[:2] and len(w) > 1 or mine[0] == w[0] and own or p["loc"] and p["n"].lower() == p["loc"].lower()):
        took[(p["n"], say)] += 1
        p["n"] = say
print("one name per chain website:", sum(took.values()), "listings,", len(took), "names", took.most_common(12), file=sys.stderr)

# Drop places whose map pin is far from where their own ZIP code is. The
# centre of each ZIP is the median of every place in the data that claims it,
# so one mis-pinned record cannot move it. This is what catches a Brooklyn
# restaurant pinned in lower Manhattan.
by_zip = {}
for p in places:
    if p["zip"]:
        by_zip.setdefault(p["zip"], []).append(p)
centre = {}
for z, ps in by_zip.items():
    if len(ps) >= 5:
        la = sorted(q["lat"] for q in ps); ln = sorted(q["lng"] for q in ps)
        centre[z] = (la[len(la) // 2], ln[len(ln) // 2])
# A ZIP can be longer than that: all of Ocean City, Maryland is one, and a country ZIP covers a county. Beyond four miles a listing
# stays when places next to it are in the same ZIP, or when it stands alone within ten (Dec 28, 2026: 1,100 of 1,525 were right).
def _miles(a, b, c, d):
    return math.hypot((a - c) * 69.0, (b - d) * 69.17 * math.cos(math.radians(a)))
near_pins = defaultdict(list)
for p in places:
    near_pins[(int(p["lat"] * 20), int(p["lng"] * 20))].append(p)
# Where the places around it are in another ZIP, its street decides: other numbers close to its own next to it, and none of them somewhere
# else in its town or ZIP. Failing that, one place in its ZIP within two miles, or neighbours that give its town. The far edge of a big
# ZIP used to lose real places, more of them the fuller the table got (Dec 28, 2026: 529 of 793).
ROAD_SKIP = set("street st avenue ave road rd drive dr boulevard blvd highway hwy parkway pkwy lane ln n s e w north south east west nw ne sw se ste suite unit us state route rt".split())
def road_of(s):
    m = re.match(r"\s*(\d+)", s or "")
    w = next((w for w in re.findall(r"[a-z0-9]+", re.sub(r"^\s*\d+\S*", "", (s or "").lower())) if w not in ROAD_SKIP), "")
    return (int(m[1]), w) if m and w else None
on_road = defaultdict(list)
for p in places:
    r = road_of(p["st"])
    if r:
        on_road[(r[1], p["reg"])].append((r[0], p))
def on_its_street(p):
    r = road_of(p["st"])
    for close, same, reach in ((400, 60, 1.0), (1000, 1000, 1.5)) if r else ():
        here = there = False
        for n, q in on_road[(r[1], p["reg"])]:
            if q is not p and abs(n - r[0]) <= max(close, same):
                d = _miles(p["lat"], p["lng"], q["lat"], q["lng"])
                here |= d <= reach and abs(n - r[0]) <= close
                there |= d > 2.5 and abs(n - r[0]) <= same and (q["zip"] == p["zip"] or q["loc"].lower() == p["loc"].lower())
        if here or there:
            return here and not there
    return None
# Read one by one: the pin is in another city than the address, and no neighbor or ZIP gives it away (Dec 28, 2026).
WRONG_PIN = {("4200 genesee st", "buffalo"), ("7810 us hwy 19 n", "port richey"), ("9116 us highway 19", "port richey"), ("100 s outer rd", "sullivan"),
             ("7253 park blvd n", "tampa"), ("0437 fl-7 b6", "boca raton"),
             # the address of a branch in another state, on a pin of its own (Dec 29, 2026)
             ("11902 montgomery road", "aurora"), ("9525 e county line rd", "aurora"), ("8230 talbert ave", "rancho cucamonga"),
             ("1909 landstown centre way", "wheat ridge"), ("1705 calle san javier, san juan, 00926, san juan, pr 926", "pharr")}
OFF_BY_ID = {"b6abbfd3-1f04-48da-bd0a-fbd160235cd4",      # the Sbarro in Ontario Mills, pinned at Ontario's airport
             "e4faf39e-6da7-4ba1-afd5-8d471b953d33", "c072d7fc-436b-4845-9355-ef1bdf2d177c",       # airport counters pinned in town: Las Vegas, Denver
             "6ce98713-749d-4839-b4dc-f885f6f7dcbd",      # a second record of a Starbucks inside the Las Vegas airport
             "58ffd09a-a49b-4e42-9be1-603756630a1e",      # JJ's Bakery in Erie: the plant of JTM Foods, which makes the packaged pies
             "bd39c6c6-0708-4be3-9d02-544efccf2b8a",      # the Roxy Delicatessen on 7th Ave in New York: the Carnegie Deli reopened there on September 15, 2026
             # the second listing of a restaurant under another form of its name, at the same door: Charlie Vergos' Rendezvous, Bánh Anh Em, Oren's Coffee,
             # Versailles in Miami, Aux Merveilleux de Fred, Arepera Guacuco, The Nauti Dawg, Mia Francesca, Tumbleweed, The Original Soup Kitchen, Fradei
             # Bistro, Slate Cafe, Halal Smashburger (Dec 29, 2026)
             "0b825615-2196-4750-ba46-2af384cb3582", "a6a15868-7ca8-4133-9c4b-dbf9671e9f3f", "0e1be968-32e9-45c2-b3a9-f78c222abe18", "dea8240b-0276-4bf8-851e-c41f0021d009",
             "26427cc0-d90b-44ff-ad9c-d68f95a63c9a", "b94f1031-747e-4000-9b02-b19de3840596", "a927e55e-df57-4286-97e1-2a5004d24eb6", "c1fb2c08-1469-4f57-9c1a-e3b5bb9cfd7c",
             "5cc06a24-581c-449f-a0b8-b800a65f4126", "ae7bfd04-1121-4776-a43f-eef0a8d739fe", "49764c4f-7bfa-4080-9045-fd56c26d9b2d", "a3d6dadf-10e0-402b-9653-b13997880770",
             "22e6ab88-8783-4efe-b0b1-fef58e135258"}
def pinned_right(p):
    if ((p["st"] or "").lower(), (p["loc"] or "").lower()) in WRONG_PIN or p["id"] in OFF_BY_ID:
        return False
    c = centre.get(p["zip"])
    if not c or abs(c[0] - p["lat"]) * 69 < 4 and abs(c[1] - p["lng"]) * 69 * math.cos(math.radians(c[0])) < 4:
        return True
    a, b = int(p["lat"] * 20), int(p["lng"] * 20)
    round_it = sorted((_miles(p["lat"], p["lng"], q["lat"], q["lng"]), q["zip"], q["loc"].lower()) for i in (-1, 0, 1) for j in (-1, 0, 1) for q in near_pins.get((a + i, b + j), ()) if q is not p)
    by, far = [z for m, z, _ in round_it[:6] if m <= 3], _miles(p["lat"], p["lng"], *c)
    if by.count(p["zip"]) >= (2 if len(by) > 3 else 1) if by else far <= 10:
        return True
    says = on_its_street(p)
    if says is not None:
        return says
    towns = [t for m, _, t in round_it[:12] if m <= 2.5]
    return any(m <= 2 and z == p["zip"] for m, z, _ in round_it) or far <= 8 and bool(towns) and towns.count(p["loc"].lower()) * 2 >= len(towns)
STAGE = len(places)
places = [p for p in places if pinned_right(p)]
print("after ZIP check", len(places), "of", STAGE, file=sys.stderr)
# A town that hardly anyone else in the ZIP gives. The ZIP and the point agree, so the place is where it says it is: "Alamo Heights" in
# San Antonio's 78209 keeps its name, as others close by use it too; "Tuscon", "Suite 1500 Arlington" and "Clinton" for Hell's Kitchen
# take the one most of the ZIP gives. These listings used to be dropped, 1,500 of them (Dec 28, 2026).
town = {z: Counter((q["loc"], q["reg"]) for q in ps if q["loc"] and q["reg"]) for z, ps in by_zip.items()}
retowned = Counter()
for p in places:
    t = town.get(p["zip"])
    if not t or not p["loc"] or sum(t.values()) < 5 or sum(n for (l, r_), n in t.items() if l.lower() == p["loc"].lower()) / sum(t.values()) >= 0.05:
        continue
    a, b = int(p["lat"] * 20), int(p["lng"] * 20)
    if sum(1 for i in (-2, -1, 0, 1, 2) for j in (-2, -1, 0, 1, 2) for q in near_pins.get((a + i, b + j), ()) if q["loc"].lower() == p["loc"].lower() and _miles(p["lat"], p["lng"], q["lat"], q["lng"]) <= 5) >= 3:
        continue
    to = t.most_common(1)[0][0]
    if to[0].lower() != p["loc"].lower():
        retowned[(p["loc"], to[0])] += 1
        p["loc"], p["reg"] = to
        p["st"] = door(p["st"], *to, p["zip"])[0]
print("towns taken from the ZIP:", sum(retowned.values()), retowned.most_common(8), file=sys.stderr)

# Fallback points. A geocoder that cannot place an address drops it on the
# middle of the town, so one exact point collects places from all over it:
# New York's City Hall point held listings on 9th Ave, E 38th St and W 14th St,
# each "0.1 miles" from the centre. A real building with several kitchens (a
# food hall, a mall, an airport concourse) shares one street; a fallback point
# collects several. Every place on a point holding 4 or more places on 3 or more
# different streets goes (Dec 20, 2026).
# The street line without its suite, unit or floor. "Hwy #64-264" is a road
# number, not a unit: "948 North Hwy #64-264" and "948 N Hwy 64-264" are one
# door in Manteo.
def street_line(addr):
    a = re.sub(r"\b(hwy|highway|route|rte|rt|us|sr|cr)\s*#\s*(?=\d)", r"\1 ", addr, flags=re.I)
    return re.split(r",|\(|\s(?:(?:ste|suite|unit|bldg|building|fl|floor|rm|room)\b\.?|#)", a, flags=re.I)[0].lower()
DIRS = {"n": "n", "s": "s", "e": "e", "w": "w", "ne": "ne", "nw": "nw", "se": "se", "sw": "sw",
        "north": "n", "south": "s", "east": "e", "west": "w",
        "northeast": "ne", "northwest": "nw", "southeast": "se", "southwest": "sw", "no": "n", "so": "s"}
NTH = {w: n for n, w in zip("1st 2nd 3rd 4th 5th 6th 7th 8th 9th 10th 11th 12th".split(), "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split())}
ROAD = {"route": "rt", "rte": "rt", "rt": "rt"}   # "251 Route 7 S" and "251 Rte 7 S"
# "6051 TN-100" and "6051 Highway 100", "3012 NY-417" and "3012 Nys Route 417": the number is the road.
ROAD_NO = re.compile(r"\b(?:state|county|nys|interstate|ih?|us|u\.? ?s\.?|sr|sh|cr|fm|rt|rte|route|hwy|highway|" + "|".join(c.lower() for c in STATES) + r")[\s.-]*(?=\d+\b)")
def street_key(addr):
    a = re.sub(r"^\s*\d+[a-z]?(?:-\d+)?\s+", "", street_line(addr))
    while ROAD_NO.search(a):
        a = ROAD_NO.sub("", a)
    words = [NTH.get(w, ROAD.get(w, w)) for w in re.sub(r"[^a-z0-9 ]", " ", a).split() if w not in DIRS and w not in (
        "st", "street", "ave", "avenue", "av", "rd", "road", "blvd", "boulevard", "dr", "drive", "ln", "lane",
        "hwy", "highway", "pkwy", "parkway", "pl", "place", "ct", "court", "way", "the")]
    return " ".join(words)
# The compass words in a street line, so "310 N Santa Fe Ave" and "310 S Santa
# Fe Ave" (two doors in Salina, half a mile apart) never count as one address.
def directions(addr):
    a = re.sub(r"^\s*\d+[a-z]?(?:-\d+)?\s+", "", street_line(addr))
    return {DIRS[w] for w in re.sub(r"[^a-z0-9 ]", " ", a).split() if w in DIRS}
at_point = defaultdict(list)
for p in places:
    at_point[(p["lat"], p["lng"])].append(p)
fallback = {k for k, ps in at_point.items() if len(ps) >= 4 and len({street_key(q["st"]) for q in ps}) >= 3}
places = [p for p in places if (p["lat"], p["lng"]) not in fallback]
print("after dropping", len(fallback), "fallback points", len(places), file=sys.stderr)

# The same fallback for a single record: a place pinned on a city's centre
# point whose own ZIP code is far from there. "The Nugget Spot, 230 E 14th St"
# sat on New York's centre point, 0.0 miles from City Hall, though E 14th St is
# a mile and a half north; a Denver van at 1490 Eudora St sat on Civic Center.
# Far means more than three times the distance within which four in five of
# that ZIP's places sit (at least 1.25 miles), so a place at the edge of a big
# ZIP is not mistaken for one. Only pins within 100 metres of a centre point
# are tested: that is where a geocoder that gave up puts them (Dec 20, 2026).
def _mi(a, b):
    return math.hypot((a[0] - b[0]) * 69.0, (a[1] - b[1]) * 69.17 * math.cos(math.radians(a[0])))
zip_reach = {}
for z, ps in by_zip.items():
    if len(ps) >= 8 and z in centre:
        ds = sorted(_mi(centre[z], (q["lat"], q["lng"])) for q in ps)
        zip_reach[z] = max(3 * ds[int(len(ds) * 0.8)], 1.25)
city_points = {}
for c in load("us-cities.json"):
    # the points a geocoder would fall back on: the city's own and its map label, not the middle of its restaurants
    for la, ln in {(c.get("lat0", c["lat"]), c.get("lng0", c["lng"])), (c["lat"], c["lng"]) if c.get("by") != "cluster" else (c["lat0"], c["lng0"])}:
        city_points.setdefault((int(la * 10), int(ln * 10)), []).append((la, ln))
def on_centre_point(p):
    for cl in city_points.get((int(p["lat"] * 10), int(p["lng"] * 10)), ()):
        if _mi(cl, (p["lat"], p["lng"])) <= 0.06:
            return True
    return False
dropped = [p for p in places if p["zip"] in zip_reach and on_centre_point(p)
           and _mi(centre[p["zip"]], (p["lat"], p["lng"])) > zip_reach[p["zip"]]]
gone = {id(p) for p in dropped}
places = [p for p in places if id(p) not in gone]
print("after dropping", len(dropped), "places pinned on a city centre far from their ZIP", len(places),
      [(p["n"], p["st"]) for p in dropped[:12]], file=sys.stderr)

# One restaurant listed twice. Two sources often describe the same door. Two
# listings within about 100 metres are one place when their names are the same
# letters (an aside in brackets aside: "F.A.R.M. (Feed All Regardless of Means)
# Cafe" and "F.a.r.m. Cafe" at 617 W King St in Boone), or one name is the
# start of the other (six letters or more), or they give the same house number
# and street and share most of their words. The listing kept is the one the
# data is surest of. Farther apart, see the address pass below.
NAME_STOP = {"the", "and", "of", "restaurant", "cafe", "café", "grill", "bar", "kitchen", "co", "company", "llc", "inc"}
def name_words(n):
    return {w for w in re.sub(r"[^a-z0-9 ]", " ", n.lower()).split() if w not in NAME_STOP and len(w) > 1}
# Queens, Hawaii and Fair Lawn, New Jersey, number their houses 157-52, and some listings leave the dash out; elsewhere 1601-11
# is a unit and 115-117 a wide building, and the first number says it (Dec 29, 2026: 157-52 and 157-14 used to be one door).
DASHED = re.compile(r"11[01346]|96[78]|07410")
def house(p):
    m = re.match(r"^\s*(\d+)(?:\s*[-–]\s*(\d+))?", p["st"])
    return "" if not m else m[1] + m[2] if m[2] and DASHED.match(p["zip"] or "") else m[1]
# A name without an aside in brackets: "F.A.R.M. (Feed All Regardless of
# Means) Cafe" and "F.a.r.m. Cafe" are both "farmcafe".
def bare(n):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKD", re.sub(r"\([^)]*\)", " ", n.lower())).encode("ascii", "ignore").decode())
# At one street address, a name inside a longer one is the same restaurant: "Terrace Cafe" and "The Carroll and Milton Petrie
# Terrace Café" at the Museum of Modern Art. A "Wow Bao at TGI Friday's" or a "Benne's by Peninsula Grill" is its own place.
def inside(a, b):
    a, b = sorted((a["n"], b["n"]), key=len)
    x, y = re.sub(r"^the(?=.{5})", "", bare(a)), bare(b)
    return len(x) >= 8 and x in y and not re.search(r"(?i)\b(?:at|by|behind|inside|above|next to)\b|@", b)
# One business under two of its names at one door: "Condado Easton" and "Condado Tacos", "Sam's Place" and "Sam's Sports Grill". The same
# first word, and the same website or posted hours: both, for a chain; for the rest the hours, or the site and the same kind of food,
# and only when the word is somebody's name.
APART = re.compile(r"(?i)\bnext door\b|\bfood ?truck\b|\binside\b|\bat the\b")
COMMON_FIRST = set("the new old original little big golden wild great good best royal pizza cafe coffee burger burgers taco tacos sushi noodle thai china chinese mexican italian american asian indian greek saint santa north south east west downtown city main casa mama papa blue green black white".split())
one_word_chains = {"chopt"}   # "Chopt Creative Salad Co." and "Chopt"
def unit(addr):
    m = re.search(r"(?i)(?:\b(?:ste|suite|unit|spc|space|rm|room)\b\.?|#)\s*([a-z]?-?\d*[a-z]?)\b", addr)
    return m[1].lower() if m else ""
def kin(a, b):
    wa, wb = name_ws(a["n"]), name_ws(b["n"])
    if not wa or not wb or wa[0] != wb[0] or BRANCH_KIND.search(a["n"]) or BRANCH_KIND.search(b["n"]):
        return False
    hours, site = bool(a["hrs"]) and a["hrs"] == b["hrs"], bool(a["dom"]) and a["dom"] == b["dom"]
    if a["onlist"] or b["onlist"]:
        return hours or site or wa[0] in one_word_chains and min(len(wa), len(wb)) == 1
    # "Truth Chicago" and "Truth Italian Restaurant", "Two Dads Cafe" and "Two Dad's Deli": one site, one door, one name. Two units are two places.
    if site and not APART.search(a["n"] + " | " + b["n"]) and not (unit(a["st"]) and unit(b["st"]) and unit(a["st"]) != unit(b["st"])) and (
            wa[:2] == wb[:2] and len(wa) > 1 or len(wa[0]) >= 4 and wa[0] not in COMMON_FIRST):
        return True
    return bool(re.match(r"\w+['’]s\b", a["n"]) or re.match(r"\w+['’]s\b", b["n"])) and (hours or site and (a["tax"] == b["tax"] or not a["tax"] or not b["tax"]))
def names_match(a, b):
    na, nb = bare(a["n"]), bare(b["n"])
    if not na or not nb:
        return False
    return na == nb or (min(len(na), len(nb)) >= 6 and (na.startswith(nb) or nb.startswith(na)))
# The same street address: one ZIP, one house number, and one street, where
# "College Street Trivette Hall" counts as "College St" with a building added.
def same_street(a, b):
    h = house(a)
    if not h or h != house(b):
        return False
    da, db = directions(a["st"]), directions(b["st"])
    if da and db and da != db:
        return False
    ka, kb = street_key(a["st"]), street_key(b["st"])
    return bool(ka and kb) and (ka == kb or ka.startswith(kb + " ") or kb.startswith(ka + " "))
def same_address(a, b):
    return bool(a["zip"]) and a["zip"] == b["zip"] and same_street(a, b)
def same_place(a, b):
    if abs(a["lat"] - b["lat"]) > 0.0024 or abs(a["lng"] - b["lng"]) > 0.003:
        return False
    d = miles(a["lat"], a["lng"], b["lat"], b["lng"])
    if d > 0.065:      # one name at one number, two pins a block apart; a big building may hold two counters of one name
        return d <= 0.16 and bare(a["n"]) == bare(b["n"]) and bool(house(a)) and house(a) == house(b) and street_key(a["st"]) == street_key(b["st"]) and tenants[door_of(a)] < 10 and tenants[door_of(b)] < 10
    if names_match(a, b):
        return True
    if house(a) and house(a) == house(b) and street_key(a["st"]) == street_key(b["st"]):
        wa, wb = name_words(a["n"]), name_words(b["n"])
        if wa and wb and len(wa & wb) / len(wa | wb) >= 0.5 or inside(a, b) or kin(a, b):
            return True
    return False
def miles(a_lat, a_lng, b_lat, b_lng):
    r = 3958.8
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = p2 - p1, math.radians(b_lng - a_lng)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))
# A listing that leaves out its town or state takes them from the listings around it: what most of its ZIP gives, or most within five miles.
towns_of = {z: Counter((q["loc"], q["reg"]) for q in ps if q["loc"] and q["reg"]) for z, ps in by_zip.items()}
grid, filled = defaultdict(list), 0
for q in places:
    if q["loc"] and q["reg"]:
        grid[(int(q["lat"] * 12), int(q["lng"] * 12))].append(q)
for p in places:
    if p["loc"] and p["reg"]:
        continue
    if not p["reg"] and re.match(r"00[679]", p["zip"]):
        p["reg"] = "PR"
        filled += 1
    at = (int(p["lat"] * 12), int(p["lng"] * 12))
    round_ = Counter((q["loc"], q["reg"]) for i in (-1, 0, 1) for j in (-1, 0, 1) for q in grid.get((at[0] + i, at[1] + j), ()) if miles(p["lat"], p["lng"], q["lat"], q["lng"]) <= 5)
    for c in (towns_of.get(p["zip"]) or Counter(), round_):
        fit = [(n, l, r_) for (l, r_), n in c.items() if (not p["loc"] or p["loc"].lower() == l.lower()) and (not p["reg"] or p["reg"] == r_)] or [(n, p["loc"], r_) for (l, r_), n in c.items() if p["loc"] and not p["reg"]]
        if fit:
            _, p["loc"], p["reg"] = max(fit)
            filled += 1
            break
print("towns or states filled in:", filled, "; still without one", sum(1 for p in places if not p["loc"] or not p["reg"]), file=sys.stderr)

def door_of(p):
    return p["zip"], house(p), street_key(p["st"])
tenants = Counter(map(door_of, places))
fine = defaultdict(list)
kept, merged = [], 0
def absorb(twin, p):
    """Two listings of one door: the kept one takes what only the other knew."""
    twin["ver"] |= p["ver"]
    twin["onlist"] = twin["onlist"] or p["onlist"]
    for k in ("vd", "hrs", "price", "seats", "ph"):
        twin[k] = twin[k] or p[k]
    twin["fl"] |= p["fl"]


for p in sorted(places, key=lambda q: (-bin(q["ver"]).count("1"), not q["hrs"], -q["conf"], -len(q["tax"] or ""), q["n"])):
    cell = (int(p["lat"] * 1000), int(p["lng"] * 1000))
    twin = None
    for i in (0, -1, 1, -2, 2):
        for j in (0, -1, 1, -2, 2):
            for q in fine.get((cell[0] + i, cell[1] + j), ()):
                if same_place(p, q):
                    twin = q
                    break
            if twin: break
        if twin: break
    if twin:
        merged += 1
        if not twin["tax"] and p["tax"]:
            twin["tax"] = p["tax"]   # keep the more specific type ("Mexican" over a bare "restaurant")
        twin["brand"] = twin["brand"] or p["brand"]
        twin["bk"], twin["dom"] = twin["bk"] or p["bk"], twin["dom"] or p["dom"]
        absorb(twin, p)
        continue
    fine[cell].append(p)
    kept.append(p)
places = kept
print("after merging", merged, "duplicate listings", len(places), file=sys.stderr)

# Names that start with the same two words, at the same street address, are
# one place too: "Sawadee (Utah) Thai Cuisine" and "Sawadee (Utah) Thai
# Restaurant" at 754 E South Temple, "Granny Ogle's Ham and Beans" and "Ham n'
# Beans" at Dollywood. Two words, so "Alabama Biscuit" and "Alabama Bagel" in
# one food hall stay two.
def lead_words(n):
    ws = [w for w in re.sub(r"[^a-z0-9 ]", " ", n.lower()).split() if w not in NAME_STOP and len(w) > 1]
    return ws[:2] if len(ws) >= 2 else None
def same_name_here(a, b):
    if names_match(a, b):
        return True
    la, lb = lead_words(a["n"]), lead_words(b["n"])
    return bool(la) and la == lb or inside(a, b) or kin(a, b)

# The same name at the same street address is one place even when its two pins
# are farther apart than 100 metres: Boone's "Black Cat Burritos" and "Black
# Cat Burrito" both give 127 S Depot St but sit 0.37 miles apart, and the two
# McAlister's at 221 College St, 0.25 miles. Two geocoders can disagree by
# more: Salina's Sonic at 310 S Santa Fe Ave has pins 0.7 miles apart, and
# the Mountainside Cafe at 251 Route 7 S ("Rte 7 S") two and a half. Up to
# half a mile when the two street lines differ in a compass word one of them
# leaves out, and up to three when they agree on it; the pin kept is the one
# the data is surest of (Dec 20, 2026).
#
# With one phone number as well the ZIP may differ or be missing (Dec 29, 2026).
#
# Not in a big building, though: an airport, a mall or a food hall holds ten or
# more listings at one street address, and there two counters of one name
# far apart are two counters (Ethel M Chocolates has shops in more than one
# Las Vegas concourse, all at 5757 Wayne Newton Blvd).
tenants = Counter((p["zip"], house(p), street_key(p["st"])) for p in places)
by_address, by_call, kept, merged = defaultdict(list), defaultdict(list), [], 0
for p in places:   # still surest first
    key = (p["zip"], house(p))
    call = (p["ph"], key[1]) if len(p["ph"]) == 10 and key[1] and tenants[door_of(p)] < 10 else None
    twin = None
    if key[0] and key[1] and tenants[(p["zip"], house(p), street_key(p["st"]))] < 10:
        for q in by_address[key]:
            if tenants[(q["zip"], house(q), street_key(q["st"]))] >= 10:
                continue
            if same_address(p, q) and same_name_here(p, q):
                d = miles(p["lat"], p["lng"], q["lat"], q["lng"])
                if d <= 0.5 or (d <= 3 and directions(p["st"]) == directions(q["st"])):
                    twin = q
                    break
    if call and not twin:
        twin = next((q for q in by_call[call] if same_street(p, q) and names_match(p, q) and miles(p["lat"], p["lng"], q["lat"], q["lng"]) <= 3), None)
    if twin:
        merged += 1
        if not twin["tax"] and p["tax"]:
            twin["tax"] = p["tax"]
        twin["brand"] = twin["brand"] or p["brand"]
        twin["bk"], twin["dom"] = twin["bk"] or p["bk"], twin["dom"] or p["dom"]
        # The inspector's address before the map's: Catch in New York is at 21 9th Ave and not at 21 E 9th St.
        if p["ver"] & 1 and not twin["ver"] & 1 and street_line(p["st"]) != street_line(twin["st"]):
            for k in ("st", "zip", "loc", "lat", "lng"):
                twin[k] = p[k]
        elif twin["loc"].lower() in twin["st"].lower() and twin["loc"].lower() not in p["st"].lower():
            twin["st"] = p["st"]      # "2019 6th Ave Suite 5 Decatur AL SE"
        absorb(twin, p)
        continue
    by_address[key].append(p)
    if call:
        by_call[call].append(p)
    kept.append(p)
places = kept
print("after merging", merged, "listings at the same address", len(places), file=sys.stderr)

# A chain is a name that turns up 15 or more times across the country. The
# data's own brand field misses most of them (Denny's, KFC, Round Table), so
# counting names is the more honest test. A brand counts by its own name, so
# "Krispy Kreme Boone" is a Krispy Kreme. A name many unrelated restaurants
# share is not a chain, though: there are 174 China Ones and 43 India
# Palaces, and their listings almost never give the same website (one domain
# covers 7% of China One's and 12% of India Palace's, against 90% of Denny's
# and 98% of Laredo Taco Company's). A name whose commonest website covers
# under a quarter of the 10 or more listings that give one is a shared name,
# whatever the brand field says; it tags 123 of the China Ones (Dec 20, 2026).
def plain(n):
    return unicodedata.normalize("NFKD", n.lower()).encode("ascii", "ignore").decode().replace("'", "")
MORE_THAN_PLACE = re.compile(r"(?i)[&+/]|\b(?:plus|premium|express|buffet|caf[eé]|bar|pub|inn|grille?|pizz\w*|pasta|sand\w*wich\w*|subs?|taqueria\w*|tacos?|cocina|fiestas|restaurants?|restaurante|reserve|cart|kiosk|catering|cantina|biergarten|brew\w*|donuts?|doughnuts?|"
                             r"pretzels?|cupcake\w*|frozen|yogurt|treats|chicken|tenders|wings?|bbq|bar-b-\w+|barbecue|juice|smoothies?|bowls?|tea|boba|bubble|coffee|co|company|pies|cakes?|hamburgers?|burgers?|steak\w*|ice|cream|bakery|deli|famous|family|tavern|kitchen|popcorn|"
                             r"mochinut|sushi|teriyaki|japanese|chinese|korean|thai|african|indian?|cuisine|peruvian|mexican|irish|italian|seafood|bistro|gourmet|diner|spot|to go|pick-?up|slice|takeout|salads?|x|lounge|market|store|by)\b")
# The brand on a listing is often a guess from its name: Coneflower Creamery is filed under Cold Stone, Kebab King under Burger King,
# and every restaurant one New York food writer listed under that writer. A listing keeps its brand when the brand's own store list has
# it, when it gives a website the brand's places give, or when it is called what they are called. Otherwise its name has to open the
# same way, go on with nothing but a place ("Popeyes Fort Hood"), and hardly anyone else's may open like that (Dec 28, 2026: about 1,070
# of 1,110 were somebody else's, all of them read).
def name_words(n):
    w = tuple(x for x in re.findall(r"[a-z0-9]+", plain(n)) if x != "and")
    return w[1:] if len(w) > 1 and w[0] == "the" else w
def look_alikes(places):
    by_brand, by_word, on_site = defaultdict(list), defaultdict(list), Counter(p["dom"] for p in places if p["dom"])
    called = {id(p): name_words(p["n"]) for p in places}
    for p in places:
        if p["bk"]:
            by_brand[p["bk"]].append(p)
        if called[id(p)]:
            by_word[called[id(p)][0]].append(p)
    out = []
    for bk, ps in by_brand.items():
        if len(ps) < 15:
            continue
        said = name_words(BRAND_SAYS.get(bk, "")) or ("?",)
        site = {d for d, k in Counter(p["dom"] for p in ps if p["dom"]).items() if k >= max(3, 0.1 * len(ps))}
        names, gives = Counter(called[id(p)] for p in ps), Counter(called[id(p)] for p in ps if p["dom"] or p["onlist"])
        its = Counter(called[id(p)] for p in ps if p["dom"] in site or p["onlist"])
        usual = {w for w, k in names.items() if w and k >= max(3, 0.03 * len(ps)) and (w[0] == said[0] or its[w] and its[w] * 2 >= gives[w])} | {said}
        heads, own = {w[:i] for w in usual for i in range(1, len(w) + 1)}, {x for w in usual for x in w}
        def sure(p):
            return p["onlist"] or p["dom"] in site or called[id(p)] in usual
        for p in ps:
            if sure(p):
                continue
            w = called[id(p)]
            i = next((i for i in range(len(w), 0, -1) if w[:i] in heads), 0)
            if i and (len("".join(w[:i])) >= 9 or w[:i] in usual) and not {m.group(0).lower() for m in MORE_THAN_PLACE.finditer(" ".join(w[i:]))} - own:
                like = [q for q in by_word[w[0]] if called[id(q)][:i] == w[:i]]
                same = sum(1 for q in like if q["bk"] == bk and sure(q) or q["dom"] in site)
                other = sum(1 for q in like if q["bk"] != bk and q["dom"] not in site and q["dom"] and on_site[q["dom"]] < 15)
                mine = p["dom"] and on_site[p["dom"]] < 15
                if other <= 0.04 * same and (not mine or other == 0 and same >= 40):
                    continue
            out.append((BRAND_SAYS.get(bk, bk), p))
    return out
alike = look_alikes(places)
for _, p in alike:
    p["bk"], p["brand"] = "", False
print("tied to a brand by a look-alike name only:", len(alike), [(b, p["n"]) for b, p in alike[:6]], file=sys.stderr)

def chain_keys(p):
    return {k for k in (norm(p["n"]), p["bk"]) if k}
key_count, web_count, dom_count = Counter(), Counter(), defaultdict(Counter)
for p in places:
    for k in chain_keys(p):
        key_count[k] += 1
        if p["dom"]:
            web_count[k] += 1
            dom_count[k][p["dom"]] += 1
def shared_name(k):
    return web_count[k] >= 10 and dom_count[k].most_common(1)[0][1] < 0.25 * web_count[k]
# A chain's own website marks its branches whatever they are called: "Krispy
# Kreme Boone", whose brand field says Krispy Kreme Thailand, gives
# krispykreme.com. A chain's site is the domain on three in four or more of a
# 15-plus name's listings that give one; hosting domains shared by unrelated
# sites do not count.
HOSTS = {"com.mx", "co.uk", "com.hk", "com.au", "co.nz", "com.br", "hub.biz", "blogspot.com", "squarespace.com",
         "webflow.io", "yolasite.com", "site123.me", "jimdosite.com", "netlify.app", "vercel.app", "github.io"}
chain_site = set()
for k, n in key_count.items():
    if n >= 15 and web_count[k] >= 10:
        d, m = dom_count[k].most_common(1)[0]
        if m >= 0.75 * web_count[k] and d not in HOSTS:
            chain_site.add(d)
# The name has to bear the website out: Pie Hut in Sandpoint gives arbys.com, Passaic Fried Chicken kfc.com (about 90 places, Dec 28, 2026).
PLAIN_WORDS = COMMON_FIRST | set("pizza pizzeria chicken fried bagel bagels donut donuts doughnuts deli grill bar house hot tea steak steakhouse york hut dogs dog texas bbq wok express chinese restaurant and food foods cafe burgers "
                                 "ice cream creamery sub subs sandwich sandwiches kitchen shop street market bakery seafood asian mexican sushi fresh frozen yogurt drive store".split())
site_words, site_head = defaultdict(set), defaultdict(set)
for p in places:
    if p["dom"] in chain_site and sum(dom_count[norm(p["n"])].values()) >= 5:
        site_words[p["dom"]] |= {w for w in re.findall(r"[a-z0-9]{3,}", plain(p["n"])) if w not in PLAIN_WORDS}
        site_head[p["dom"]].add(squash(p["n"])[:4])
def by_site(p):
    return p["dom"] in chain_site and (squash(p["n"])[:4] in site_head[p["dom"]] or bool(site_words[p["dom"]] & set(re.findall(r"[a-z0-9]{3,}", plain(p["n"])))))
for p in places:
    p["chain"] = p["onlist"] or any(key_count[k] >= 15 and not shared_name(k) for k in chain_keys(p)) or by_site(p)
print("chains", sum(1 for p in places if p["chain"]), "of", len(places), "; shared names not counted as chains:",
      sum(1 for k, c in key_count.items() if c >= 15 and shared_name(k)), file=sys.stderr)

# A branch listed by its town, its mall or its corner: "Pretzelmaker Fairlane Town Center", "Subway 86 and Lex" (about 100, Dec 28, 2026).
known_as = Counter(p["n"] for p in places if p["chain"])
known_as = {squash(n): n for n, k in known_as.items() if k >= 25 and len(n) >= 4 and n != "&pizza"}
branches = 0
for p in places:
    if p["n"].startswith("&pizza -"):
        p["n"] = "&pizza"
    w = p["n"].split(" ")
    if not p["chain"] or len(w) < 2 or squash(p["n"]) in known_as:
        continue
    for i in range(len(w) - 1, 0, -1):
        head = known_as.get(squash(" ".join(w[:i])))
        if head:
            site = dom_count[norm(head)].most_common(1)
            if (p["onlist"] or (p["dom"] and site and p["dom"] == site[0][0])) and not MORE_THAN_PLACE.search(" ".join(w[i:])):
                p["n"], branches = head, branches + 1
            break
print("branches listed by their town or mall:", branches, file=sys.stderr)

# One chain, one kind of food (Dec 27, 2026). The map files each branch as whoever entered it saw it: 11,000 Dunkin' as
# coffee shops and 1,500 as donut shops, 1,300 Buffalo Wild Wings as sports bars and 324 as wing places. Every branch
# takes the kind most of the chain's have, where at least half agree. A bar with no chain to go by is what its name says.
VAGUE = {"restaurant", "casual_eatery", "fast_food_restaurant", "food_and_drink", "", "bar"}
# Chains the map files under nothing more than "restaurant".
CHAIN_KIND = {squash(n): t for t, ns in {
    "burger_restaurant": "Sonic Drive-In|Hardee's|Krystal|Jack in the Box|Jack's|A&W|Habit Burger & Grill|DQ Grill & Chill|Baker's Drive-Thru|Spangles|Fosters Freeze|Zip's Drive In|Freddy's Frozen Custard & Steakburgers|Rally's|Roy Rogers|Savvy Sliders|Stars Drive-in|Pal's Sudden Service|Arctic Circle|Eureka|Big Boy",
    "taco_restaurant": "Del Taco|Taco Casa|Torchy's Tacos", "seafood_restaurant": "Long John Silver's", "bar_and_grill_restaurant": "Chili's Grill & Bar|Chili's|BJ's Restaurant & Brewhouse|Yard House|Quaker Steak & Lube|Flanigan's Seafood Bar and Grill",
    "american_restaurant": "Bob Evans|Hard Rock Cafe|Rainforest Cafe|Shoney's|Eat'n Park|Gold Star|Friendly's|Sedona Taphouse", "diner": "Perkins",
    "sandwich_shop": "Runza|Panera Bread|Corner Bakery Cafe|Corner Bakery|Chicken Salad Chick|Eegee's|Lion's Choice|Amato's", "korean_restaurant": "KPOT Korean BBQ|KPOT Korean BBQ & Hot Pot",
    "chicken_wings_restaurant": "American Deli|East Coast Wings + Grill|Pluckers Wing Bar|Roosters|Chex Grill & Wings|Wing Daddy's", "cheesesteak_restaurant": "Great Steak", "soup_restaurant": "Café Zupas", "japanese_restaurant": "Teriyaki Madness", "health_food_restaurant": "Flower Child|Bolay|Clean Eatz|Tender Greens|DIG|Fresh Kitchen",
    "noodles_and_pasta": "Noodles & Company", "dessert_shop": "Swig|FiiZ Drinks|Thirst Drinks", "asian_fusion_restaurant": "Pick Up Stix",
    "chicken_restaurant": "Chicken Express|Champs Chicken|Bush's Chicken|Bonchon|Louisiana Famous Fried Chicken|Raising Cane's|PDQ", "bakery": "Tous Les Jours|Crumbl Cookies|Tatte|Tatte Bakery & Cafe|Great American Cookies", "smoothie_juice_bar": "Pressed Juicery",
    # and those it files two or three ways, with no kind that half of them share (Dec 29, 2026: about 400 branches)
    "tea_room": "HTeaO", "frozen_yogurt_shop": "Menchie's|Menchie's Frozen Yogurt|sweetFrog|Sweet Frog Frozen Yogurt", "breakfast_and_brunch_restaurant": "Tudor's Biscuit World|Maple Street Biscuit Company|Village Inn",
    "delicatessen": "Honey Baked Ham|Honey Baked Ham Express|HoneyBaked Ham Holiday Express", "hot_dog_restaurant": "Dog Haus|Dog Haus Biergarten", "bagel_shop": "Bruegger's Bagels|Bruegger's", "pizza_restaurant": "D.P. Dough|Fresh Brothers",
    "acai_bowls": "Oakberry Acai|Oakberry Acai Bowls and Smoothies", "mexican_restaurant": "Baja Fresh|Cafe Rio|Amigos/Kings Classic", "steakhouse": "Sizzler", "gelato_shop": "Amorino|Amorino Gelato", "middle_eastern_restaurant": "NAYA",
    "ice_cream_shop": "Ralph's Famous Italian Ices", "salad_bar": "Modern Market", "portuguese_restaurant": "The Port of Peri Peri",
}.items() for n in ns.split("|")}
for p in places:
    if p["chain"] and squash(p["n"]) in CHAIN_KIND:
        p["tax"] = CHAIN_KIND[squash(p["n"])]
        if p["cat"] == "cafe":
            p["cat"] = "casual_eatery"      # a Tatte is a bakery and an HTeaO a tea shop on every page, not a coffee shop on some
by_chain = defaultdict(list)
for p in places:
    if p["chain"]:
        by_chain[p["bk"] if p["bk"] and key_count[p["bk"]] >= 15 else norm(p["n"])].append(p)
one_kind = 0
for ps in by_chain.values():
    kinds = Counter(p["tax"] for p in ps if p["tax"] not in VAGUE)
    top, k = kinds.most_common(1)[0] if kinds else ("", 0)
    if k < 5 or k < 0.5 * sum(kinds.values()):
        continue
    for p in ps:
        if p["tax"] != top:
            p["tax"] = top
            one_kind += 1
BAR_FOOD = [(re.compile(r"(?i)" + a), b) for a, b in (
    (r"pizz|pie\b", "pizza_restaurant"), (r"\bwings?\b", "chicken_wings_restaurant"), (r"bbq|barbe|smokehouse|\bribs\b", "barbecue_restaurant"),
    (r"taco|taqueria", "taco_restaurant"), (r"cantina|mexican|cocina", "mexican_restaurant"), (r"sushi", "sushi_restaurant"), (r"burger", "burger_restaurant"),
    (r"oyster|crab|seafood|shrimp|fish", "seafood_restaurant"), (r"steak|chop ?house", "steakhouse"), (r"trattoria|italian", "italian_restaurant"),
    (r"gastropub|public house|ale ?house", "gastropub"), (r"diner\b", "diner"))]
for p in places:
    if p["tax"] == "bar":
        p["tax"] = next((t for rx, t in BAR_FOOD if rx.search(p["n"])), "bar_and_grill_restaurant")

# A name that says what the kitchen cooks, where the map says no more than "restaurant": Manny's Pizza, Ollie's Market &
# Deli. Only when it says one thing: "Mahi Sushi Thai Cuisine & Pho" stays without a label (Dec 28, 2026).
SAYS = [(re.compile(rf"(?i)(?<![\w'’])(?:{a})(?![\w'’])"), b) for a, b in (
    ("pizzas?|pizzeria|pizzaria", "pizza_restaurant"), ("sushi", "sushi_restaurant"), ("ramen", "ramen_restaurant"), ("tacos?|taqueria|taquería", "taco_restaurant"),
    ("chicken", "chicken_restaurant"), ("bbq|barbecue|barbeque|bar-b-q(?:ue)?|smokehouse", "barbecue_restaurant"), ("steak ?house|chop ?house", "steakhouse"), ("bakery|panader[ií]a|bakehouse|bakeshop", "bakery"),
    ("deli|delicatessen", "delicatessen"), ("bagels?", "bagel_shop"), ("donuts?|doughnuts?", "donut_shop"), ("pho|vietnamese", "vietnamese_restaurant"),
    ("burgers?|hamburgers?", "burger_restaurant"), ("seafood|mariscos|oysters?|crab|crabs|lobster", "seafood_restaurant"), ("buffet", "buffet_restaurant"),
    ("hibachi|teppanyaki|japanese", "japanese_restaurant"), ("wings", "chicken_wings_restaurant"), ("subs|sandwich|sandwiches|hoagies|po'? ?boys", "sandwich_shop"),
    ("ice cream|creamery", "ice_cream_shop"), ("gelato|gelateria", "gelato_shop"), ("diner", "diner"), ("smoothies?|juice bar|juicery", "smoothie_juice_bar"), ("poke", "poke_restaurant"),
    ("hot dogs?", "hot_dog_restaurant"), ("soul food", "soul_food"), ("falafel|shawarma", "middle_eastern_restaurant"), ("empanadas?", "empanada_restaurant"),
    ("pupuser[ií]a|pupusas", "salvadoran_restaurant"), ("trattoria|ristorante|italian", "italian_restaurant"), ("jamaican", "jamaican_restaurant"), ("dominican", "dominican_restaurant"),
    ("colombian", "colombian_restaurant"), ("lebanese", "lebanese_restaurant"), ("turkish", "turkish_restaurant"), ("ethiopian", "ethiopian_restaurant"), ("brazilian", "brazilian_restaurant"))]
SAYS += [(rx, b) for rx, b in SAID if b not in {k for _, k in SAYS}]
SAYS_BAR = re.compile(r"(?i)\b(?:sports bar|bar (?:&|and|n) grille?)\b")
from_name = 0
for p in places:
    if p["tax"] in VAGUE or p["tax"] == "theme_restaurant":
        if p["cat"] == "cafe":
            continue
        got = {b for rx, b in SAYS if rx.search(p["n"])}
        if "korean_restaurant" in got:
            got.discard("barbecue_restaurant")
        t = got.pop() if len(got) == 1 else "bar_and_grill_restaurant" if not got and SAYS_BAR.search(p["n"]) else ""
        if t:
            p["tax"] = t
            from_name += 1
    elif p["tax"] == "pancake_house" and re.search(r"(?i)cr[eêé]pe", p["n"]) and not re.search(r"(?i)pancake", p["n"]):
        p["tax"] = "crepe_restaurant"      # a crêperie is not where anyone looks for a stack
    elif p["tax"] == "japanese_restaurant" and re.search(r"(?i)\bramen\b", p["n"]) and not re.search(r"(?i)sushi|hibachi|steak|izakaya", p["n"]):
        p["tax"] = "ramen_restaurant"
# Where the map and the name disagree. A name that says one kind of food is right against a label one size bigger ("Mike's Thai" filed
# as Asian), a neighbor's ("Jamaican" as Caribbean, "Korean BBQ" as Chinese), and a bar's or a sandwich shop's on a pizzeria. Left alone:
# chains, names that say two things, and pairs where the map was right as often as not (Dec 28, 2026: about 330, all read).
_K = lambda s: {k + ("" if k in ("bakery", "soul_food") else "_restaurant") for k in s.split()}
_ASIAN = (_K("thai vietnamese chinese japanese korean ramen poke indian sushi"), r"asian?\b|fusion|orient|viet|china|izakaya|yakitori|french|malaysian|tibetan|mongolian|teriyaki|\bwok|noodle|dumpling|cajun|pakistani|guyan|boba|samurai|burrito|\bpoki\b|sakura|\bfuji\b|nigiri|thai wasabi|pho-?shi|peking|(?:kitchen|grill|bistro|stone)\s*(?:&|and|\+)\s*sushi")
NAME_WINS = {k: (to, re.compile(r"(?i)" + no) if no else None) for k, (to, no) in {
    "american_restaurant": (_K("chicken_wings burger barbecue pizza soul_food ramen italian mexican"), r"american|breakfast|bistro|home cooking|grill\s*(?:&|and)\s*pizz"),
    "asian_restaurant": _ASIAN, "pan_asian_restaurant": _ASIAN, "asian_fusion_restaurant": _ASIAN, "southeast_asian_restaurant": _ASIAN,
    "latin_american_restaurant": (_K("mexican taco salvadoran peruvian dominican"), r"latin|american|empanad|bakery|panader|indian wells|spanish|(?:costa ric|cub|colombi|hondur|guatemal|salvadore)a?n"),
    "chinese_restaurant": (_K("korean japanese"), None), "japanese_restaurant": (_K("korean"), None), "thai_restaurant": (_K("japanese"), None),
    "caribbean_restaurant": (_K("jamaican mexican"), None), "mediterranean_restaurant": (_K("greek turkish"), None), "mexican_restaurant": (_K("salvadoran"), r"mex"),
}.items()}
JUST_PIZZA = {"bar_and_grill_restaurant", "gastropub", "sandwich_shop", "mexican_restaurant", "steakhouse", "bakery", "dessert_shop", "chicken_wings_restaurant", "delicatessen", "burger_restaurant", "cafe"}
NOT_JUST = re.compile(r"(?i)nitro|gastro|\by pan\b|\b(?:bar|grille?|tavern|pub|public|ale|alehouse|brew\w*|beer|taps?|tap ?house|ribs?|steaks?|roast beef|cheese ?steaks?|caf[eé]|bakery|pastry|baking|tortas|burritos?|subs?|mexico|mexican|wings?|coffee|burgers?|deli)\b")
# "Rosetta Bakery", "Pearl's Bagels" and "Grace Deli" filed as coffee shops, with nothing about coffee in the name.
COFFEEISH = re.compile(r"(?i)coffee|caf[eé]|caff|calfe|kopi|espresso|roast|latte|java|mocha|brew|bean|grind|barista|\bcup\b|\bkaf|\btea\b|boba|perk|\bjoe\b|cortado|cappuc|boul[aá]nge|grill and juice")
NOT_COFFEE = {"bakery", "bagel_shop", "donut_shop", "delicatessen", "pizza_restaurant", "ice_cream_shop", "smoothie_juice_bar", "crepe_restaurant", "sandwich_shop", "burger_restaurant"}
COFFEE_SAYS = SAYS + [(re.compile(r"(?i)\bpatisserie\b"), "bakery"), (re.compile(r"(?i)\bcr[eê]pes?\b"), "crepe_restaurant"), (re.compile(r"(?i)\bjuice\b"), "smoothie_juice_bar")]
ONE_OFF = {"sivestar indian tacos": "taco_restaurant", "courtney's fine west indian cuisine": "caribbean_restaurant", "kestrel kitchen indian wells": "restaurant"}
better = Counter()
for p in places:
    if p["chain"]:
        continue
    n, was = p["n"], p["tax"]
    if n.lower() in ONE_OFF:
        p["tax"] = ONE_OFF[n.lower()]
    elif p["cat"] == "cafe" and re.search(r"(?i)\bdiner\b", n) and "coffee" not in n.lower():      # "Carnegie Diner & Cafe"
        p["cat"], p["tax"] = "casual_eatery", "diner"
    elif p["cat"] == "cafe" and re.search(r"(?i)\b(?:ristorante|trattoria)\b", n):                   # Carasau Ristorante
        p["cat"], p["tax"] = "restaurant", "italian_restaurant"
    elif p["cat"] == "cafe":
        got = {b for rx, b in COFFEE_SAYS if rx.search(n)}
        if len(got) == 1 and got <= NOT_COFFEE and not COFFEEISH.search(n):
            p["cat"], p["tax"] = "casual_eatery", got.pop()
    else:
        got = {b for rx, b in SAYS if rx.search(n)}
        if "korean_restaurant" in got:
            got.discard("barbecue_restaurant")
        t = got.pop() if len(got) == 1 else ""
        to, no = NAME_WINS.get(was, ((), None))
        if t and t != was and t in to and not (no and no.search(n)) and not (t == "japanese_restaurant" and not re.search(r"(?i)\bjapanese\b", n) and was in ("chinese_restaurant", "thai_restaurant")):
            p["tax"] = t
        elif t == "pizza_restaurant" and was in JUST_PIZZA and not NOT_JUST.search(n):
            p["tax"] = t
    if p["tax"] != was:
        better[(was, p["tax"])] += 1
print("kind of food put right by the name:", sum(better.values()), better.most_common(8), file=sys.stderr)
# The map has one drawer for noodles and calls it ramen: hand-pulled Lanzhou, Yunnan rice noodles, pho. A name that says one of those, and
# nothing about ramen, is taken at its word (about 270 places, Dec 28, 2026). Noodles & Company, 330 more, has a kind of its own above.
RAMENISH = re.compile(r"(?i)ramen|menya|men-ya|tonkotsu|tsukemen|mazesoba|aburasoba|\bsoba\b|\bjinya\b|ippudo|ichiran|santouka")
NOODLISH = [(re.compile(r"(?i)" + a), b) for a, b in (
    (r"\bthai\b", "thai_restaurant"), (r"\bph[oở]\b", "vietnamese_restaurant"), (r"noodle|\bnoods\b|n[uú]odle|noodo|\boodles\b|saimin|\bmi gia\b|lan ?zhou|biang|mifen|\bmian\b|jibei ?chuan|ji bei chuan|lamian|lamen|kooksoo|dun ?huang|ten seconds|米线|拉面|面馆", "noodle_restaurant"),
    (r"dumpling", "dumpling_restaurant"), (r"\bchin(?:a|ese)\b", "chinese_restaurant"), (r"\bsushi\b", "sushi_restaurant"), (r"hibachi|japanese", "japanese_restaurant"))]
noodles = 0
for p in places:
    if p["tax"] == "ramen_restaurant" and not RAMENISH.search(p["n"]):
        t = next((t for rx, t in NOODLISH if rx.search(p["n"])), "")
        if t:
            p["tax"], noodles = t, noodles + 1
print("noodle shops the map calls ramen:", noodles, file=sys.stderr)
print("kind of food taken from the name:", from_name, file=sys.stderr)
print("one chain, one kind:", one_kind, "branches took their chain's", file=sys.stderr)

# One door, two names (Dec 27, 2026). A restaurant that takes over another's space leaves both on the map: Mayday Ice
# Cream and Hyppo Gourmet Ice Pops at 627 Central Ave in St Petersburg. Two listings are one door when they share a phone
# number and sit within 150 metres, or when they are the only two at an address that names no unit and their pins are
# within 15 metres. The one with the better proof stays (an inspection, then a store list, then its own website). With one
# phone number and equal proof there is no telling which is open, so neither is listed, unless both are the same brand,
# both are on a chain's store list, or it is one name spelled two ways ("Nak Won Korean Cuisine", "Nakwon Korean Restaurant").
# Two different chains under one roof (a KFC with a Taco Bell) stay as they are.
# With the same kitchen the pins may be a block apart: Thai Aroma beside Siam Noodle & Rice, one confirmed and one only on the
# map. "Cafe" and "American" do not count as the same kitchen: a hotel or a shopping center has two of those at one number, like
# Atlas and Astor Court at the St. Regis in Atlanta. And one restaurant spelled two ways at such an address ("La Placito",
# "La Placita") is one listing, but not Peninsula Grill and Benne's by Peninsula Grill, nor Cal's Creamery and Cal's Brick Oven
# Pizza (Dec 29, 2026).
UNIT = re.compile(r"#|\b(?:ste|suite|unit|apt|bldg|building|spc|space|fl|floor|rm|room|kiosk|stall|gate|terminal)\b", re.I)
def proof(p):
    return ((p["ver"] & 1) * 8 + (p["ver"] & 2) * 2 + (p["ver"] & 4) // 2 + bool(p["ver"] & 8), p["vd"])
def two_chains(a, b):
    return a["chain"] and b["chain"] and a["dom"] != b["dom"] and a["bk"] != b["bk"]
SAYS_LITTLE = PLAIN_WORDS | set("korean thai indian japanese mexico cuisine cuisines fusion spot eats bistro lounge diner buffet noodle noodles rice pho wonder by at on of in s n go "
                                "place room company co family famous home original peruvian peruano ristorante restaurante ny nyc el la los las de del y mi don pollo taqueria "
                                "studio highland highlands park village plaza hotel club center corner polish maine texas florida virginia california carolina georgia hawaii vegas".split())
def two_spellings(a, b):
    if squash(a["n"]) == squash(b["n"]):
        return True
    x, y = ([w for w in name_ws(p["n"]) if w not in SAYS_LITTLE and w not in name_ws(p["loc"])] for p in (a, b))
    s, t = sorted(("".join(x), "".join(y)), key=len)
    return len(s) >= 5 and s in t or any(u == v or min(len(u), len(v)) >= 5 and one_letter(u, v) for u in x for v in y)
NOT_ITS_NAME = SAYS_LITTLE | set("restaurants homemade brewing pub brasserie catering eatery eateries original bakehouse coffeehouse cantina gourmet authentic halal kosher vegan "
                                 "sports lounge bar grille grill cuisine takeout express modern contemporary bistro taproom ices famous".split())
SWEETS = [{"ice_cream_shop", "gelato_shop", "frozen_yogurt_shop", "shaved_ice_shop", "dessert_shop"}, {"bakery"}, {"donut_shop"}, {"cafe"}, {"bubble_tea_shop"}, {"smoothie_juice_bar"}]
def one_kitchen(a, b):
    x, y = a["tax"] or "", b["tax"] or ""
    return x == y or x in ANY_FOOD or y in ANY_FOOD or next((g for g in SWEETS if x in g), x and None) == next((g for g in SWEETS if y in g), y and None)
FOODS = [(re.compile(rf"(?i)\b(?:{x})"), x) for x in ("pizz", "bagel", "burger", "taco|taquer", "sushi", "ramen", "pho\\b", "bbq|barbe[cq]ue", "coffee", "do(?:ugh)?nut", "wings", "steak", "deli\\b|delicat",
                                                       "noodle", "dumpling", "curry", "kebab|kabob", "gelato|ice cream|creamery|ices\\b", "juice", "tea\\b", "baker|pastr", "sandwich|subs\\b|hoagie", "chicken", "crepe")]
def same_spelled(a, b):
    """One restaurant's name written two ways, for two listings at one door."""
    if re.search(r"(?i)\S\s+(?:at|by|behind|inside|above|next to|next door)\b|@", a["n"] + " | " + b["n"]) or not one_kitchen(a, b):
        return False
    x, y = ({k for rx, k in FOODS if rx.search(p["n"])} for p in (a, b))
    if x and y and not x & y:      # the Bronx Pizza Co. and the Bronx Bagel & Deli in one plaza in Deerfield Beach
        return False
    here = set(name_ws(a["loc"])) | set(name_ws(re.sub(r"^\s*\S+", "", a["st"]))) | {(a["reg"] or "").lower(), "bbq", "barbecue", "barbeque"}
    for skip in (NOT_ITS_NAME - {"la", "el", "los", "las", "de"} | here, NOT_ITS_NAME | here):
        x, y = sorted(("".join("mister" if w == "mr" else w for w in name_ws(p["n"]) if w not in skip) for p in (a, b)), key=len)
        if len(x) >= 4 and x == y or len(x) >= 5 and one_letter(x, y) or len(x) >= 8 and y.startswith(x):
            return True
    return False
def one_letter(u, v):
    u, v = sorted((u, v), key=len)
    i = next((k for k in range(len(u)) if u[k] != v[k]), len(u))
    return len(v) - len(u) <= 1 and (u[i + 1:] == v[i + 1:] or u[i:] == v[i + 1:])
ANY_FOOD = {None, "", "restaurant", "fast_food_restaurant", "casual_eatery", "food_court", "eat_and_drink", "food_and_beverage_store"}
WIDE_FOOD = ANY_FOOD | {"american_restaurant", "cafe", "bar", "bar_and_grill_restaurant", "bakery", "gastropub", "breakfast_and_brunch_restaurant"}
gone, unsure = set(), 0
by_phone, by_door = defaultdict(list), defaultdict(list)
for p in places:
    if len(p["ph"]) == 10:
        by_phone[p["ph"]].append(p)
    if p["zip"] and house(p):
        by_door[(p["zip"], house(p), street_key(p["st"]))].append(p)
for ps in by_phone.values():
    for i, a in enumerate(ps):
        for b in ps[i + 1:]:
            if id(a) in gone or id(b) in gone or miles(a["lat"], a["lng"], b["lat"], b["lng"]) > 0.093 or two_chains(a, b):
                continue
            one_door = house(a) == house(b)      # El Toro Bravo and El Pollo Bravo, round the corner from each other, are two
            if proof(a) != proof(b) or a["dom"] and a["dom"] == b["dom"] or a["chain"] != b["chain"] or one_door and (a["ver"] & b["ver"] & 2 or two_spellings(a, b)):
                gone.add(id(min(a, b, key=lambda q: (proof(q), bool(q["hrs"]), q["conf"]))))
            elif one_door:
                gone |= {id(a), id(b)}
                unsure += 1
shared, respelled = len(gone), 0
for ps in by_door.values():
    if len(ps) != 2 or any(id(p) in gone or UNIT.search(p["st"]) for p in ps) or two_chains(*ps):
        continue
    a, b = sorted(ps, key=lambda q: (proof(q), bool(q["hrs"]), q["conf"]))
    apart = miles(a["lat"], a["lng"], b["lat"], b["lng"])
    if directions(a["st"]) != directions(b["st"]) or apart > 0.16:
        continue
    if same_spelled(a, b):
        absorb(b, a)
        gone.add(id(a))
        respelled += 1
    elif a["ver"] == 8 and b["ver"] & 7 and (apart <= 0.0094 or a["tax"] == b["tax"] and (a["tax"] not in WIDE_FOOD or b["ver"] & 2)):
        gone.add(id(a))
latin = re.compile(r"[A-Za-zÀ-ÿ]")
unread = sum(1 for p in places if id(p) not in gone and not latin.search(p["n"]))
places = [p for p in places if id(p) not in gone and latin.search(p["n"])]
print("one door, two names:", shared, "by phone (of them", 2 * unsure, "with no telling which),", len(gone) - shared, "by address (of them", respelled, "one name spelled two ways);",
      unread, "with no name in Latin letters; left", len(places), file=sys.stderr)

# Grid index, 0.1 degree cells.
grid = {}
for p in places:
    grid.setdefault((int(p["lat"] * 10), int(p["lng"] * 10)), []).append(p)

def miles(a_lat, a_lng, b_lat, b_lng):
    r = 3958.8
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = p2 - p1, math.radians(b_lng - a_lng)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))

def near(lat, lng, radius):
    span = int(radius / 6.9) + 1  # 0.1 deg lat ~ 6.9 mi
    out = []
    for i in range(int(lat * 10) - span, int(lat * 10) + span + 1):
        for j in range(int(lng * 10) - span * 2, int(lng * 10) + span * 2 + 1):
            for p in grid.get((i, j), ()):
                d = miles(lat, lng, p["lat"], p["lng"])
                if d <= radius:
                    out.append((d, p))
    return out

# Restaurant type in the data -> the food guide that covers it. Types with no
# guide still count in the food-scene numbers; they just get no link.
TAX_GUIDE = {
    "mexican_restaurant": "mexican-food", "pizza_restaurant": "pizza", "bakery": "bakery", "cafe": "coffee",
    "sandwich_shop": "sandwiches", "american_restaurant": "american-food", "seafood_restaurant": "seafood",
    "burger_restaurant": "burgers", "ice_cream_shop": "ice-cream", "chinese_restaurant": "chinese-food",
    "italian_restaurant": "italian-food", "taco_restaurant": "tacos", "barbecue_restaurant": "bbq",
    "chicken_restaurant": "fried-chicken", "sushi_restaurant": "sushi", "breakfast_and_brunch_restaurant": "breakfast",
    "delicatessen": "deli", "diner": "diner", "donut_shop": "donuts", "japanese_restaurant": "japanese-food",
    "dessert_shop": "dessert", "steakhouse": "steak", "indian_restaurant": "indian-food", "thai_restaurant": "thai-food",
    "vietnamese_restaurant": "vietnamese-food", "mediterranean_restaurant": "mediterranean-food",
    "asian_fusion_restaurant": "asian-fusion-food", "bagel_shop": "bagels", "chicken_wings_restaurant": "wings",
    "gastropub": "gastropub", "korean_restaurant": "korean-food", "buffet_restaurant": "buffet",
    "texmex_restaurant": "tex-mex-food", "hot_dog_restaurant": "hot-dogs", "greek_restaurant": "greek-food",
    "caribbean_restaurant": "caribbean-food", "frozen_yogurt_shop": "dessert", "salad_bar": "salad",
    "southern_american_restaurant": "southern-food", "french_restaurant": "french-food",
    "cajun_and_creole_restaurant": "cajun-food", "shaved_ice_shop": "shaved-ice", "pancake_house": "pancakes",
    "tapas_bar": "tapas", "middle_eastern_restaurant": "mezze", "soul_food": "soul-food", "ramen_restaurant": "ramen", "noodle_restaurant": "noodles", "noodles_and_pasta": "noodles",
    "peruvian_restaurant": "peruvian-food", "poke_restaurant": "poke", "cuban_restaurant": "cuban-food",
    "salvadoran_restaurant": "salvadoran-food", "jamaican_restaurant": "jamaican-food",
    "filipino_restaurant": "filipino-food", "halal_restaurant": "halal-food", "hawaiian_restaurant": "hawaiian-food",
    "brazilian_restaurant": "brazilian-food", "spanish_restaurant": "spanish-food", "lebanese_restaurant": "lebanese-food",
    "gelato_shop": "gelato", "argentine_restaurant": "argentinian-food", "colombian_restaurant": "colombian-food",
    "fish_and_chips_restaurant": "fish-and-chips", "puerto_rican_restaurant": "puerto-rican-food",
    "soup_restaurant": "soup", "dominican_restaurant": "dominican-food", "german_restaurant": "german-food",
    "venezuelan_restaurant": "venezuelan-food", "dim_sum_restaurant": "dim-sum", "ethiopian_restaurant": "ethiopian-food",
    "turkish_restaurant": "turkish-food", "persian_restaurant": "persian-food", "honduran_restaurant": "honduran-food",
    "pakistani_restaurant": "pakistani-food", "portuguese_restaurant": "portuguese-food",
    "doner_kebab_restaurant": "kebabs", "taiwanese_restaurant": "taiwanese-food",
    "cheesesteak_restaurant": "cheesesteak", "afghani_restaurant": "afghan-food", "nepalese_restaurant": "nepali-food",
    "haitian_restaurant": "haitian-food", "mongolian_restaurant": "mongolian-food", "polish_restaurant": "polish-food",
    "falafel_restaurant": "falafel", "guatemalan_restaurant": "guatemalan-food", "ecuadorian_restaurant": "ecuadorian-food",
    "acai_bowls": "acai-bowls", "moroccan_restaurant": "moroccan-food", "malaysian_restaurant": "malaysian-food",
    "dumpling_restaurant": "dumplings", "cambodian_restaurant": "cambodian-food", "burmese_restaurant": "burmese-food",
    "russian_restaurant": "russian-food", "indonesian_restaurant": "indonesian-food",
    "bangladeshi_restaurant": "bangladeshi-food", "nigerian_restaurant": "nigerian-food", "syrian_restaurant": "syrian-food",
    "egyptian_restaurant": "egyptian-food", "armenian_restaurant": "armenian-food", "empanada_restaurant": "empanadas",
    "ukrainian_restaurant": "ukrainian-food", "irish_restaurant": "irish-food", "georgian_restaurant": "georgian-food",
    "uzbek_restaurant": "uzbek-food", "sri_lankan_restaurant": "sri-lankan-food", "israeli_restaurant": "israeli-food",
    "cantonese_restaurant": "cantonese-food", "west_african_restaurant": "west-african-food",
    "waffle_restaurant": "waffles", "hungarian_restaurant": "hungarian-food", "trinidadian_restaurant": "trinidadian-food",
    "sichuan_restaurant": "sichuan-food", "laotian_restaurant": "laotian-food", "tibetan_restaurant": "tibetan-food",
    "yemenite_restaurant": "yemeni-food", "wrap_restaurant": "wraps", "rotisserie_chicken_restaurant": "rotisserie-chicken",
    "smoothie_juice_bar": "smoothies", "bubble_tea_shop": "boba",
    "vegetarian_restaurant": "diet:vegetarian", "vegan_restaurant": "diet:vegan",
    "gluten_free_restaurant": "diet:gluten-free", "kosher_restaurant": "diet:kosher",
}

# Dishes no restaurant type names on its own, and the kind of place that serves
# them. Their guides show where those places are, and say so.
DISH_VIA = {
    "mexican_restaurant": "birria al-pastor carnitas mole pozole menudo burritos enchiladas tortas chilaquiles carne-asada "
                          "nachos quesadillas tamales churros breakfast-burritos oaxacan-food mariscos fish-tacos",
    "taco_restaurant": "birria al-pastor carnitas fish-tacos",
    "salvadoran_restaurant": "pupusas", "venezuelan_restaurant": "arepas", "colombian_restaurant": "arepas",
    "vietnamese_restaurant": "banh-mi pho bun-bo-hue spring-rolls",
    "indian_restaurant": "biryani dosa tandoori chaat butter-chicken thali curry",
    "nepalese_restaurant": "momos", "tibetan_restaurant": "momos",
    "japanese_restaurant": "udon soba katsu tempura yakitori izakaya omakase teriyaki okonomiyaki matcha mochi",
    "korean_restaurant": "korean-bbq bibimbap tteokbokki sundubu korean-fried-chicken",
    "chinese_restaurant": "soup-dumplings peking-duck hand-pulled-noodles chinese-bbq fried-rice congee noodles dumplings",
    "thai_restaurant": "pad-thai khao-soi curry",
    "jamaican_restaurant": "jerk-chicken oxtail", "caribbean_restaurant": "jerk-chicken oxtail roti",
    "trinidadian_restaurant": "roti",
    "middle_eastern_restaurant": "hummus shawarma", "lebanese_restaurant": "hummus shawarma",
    "mediterranean_restaurant": "hummus shawarma gyros", "greek_restaurant": "gyros",
    "pizza_restaurant": "neapolitan-pizza new-york-pizza deep-dish-pizza detroit-style-pizza",
    "italian_restaurant": "pasta italian-beef", "burger_restaurant": "smash-burgers",
    "barbecue_restaurant": "brisket ribs pulled-pork", "steakhouse": "prime-rib",
    "breakfast_and_brunch_restaurant": "pancakes waffles chicken-and-waffles biscuits-and-gravy eggs-benedict brunch",
    "seafood_restaurant": "oysters lobster crab lobster-rolls clam-chowder seafood-boil crawfish fried-catfish ceviche",
    "cajun_and_creole_restaurant": "gumbo jambalaya po-boys beignets crawfish shrimp-and-grits",
    "southern_american_restaurant": "shrimp-and-grits meat-and-three biscuits-and-gravy",
    "chicken_restaurant": "hot-chicken chicken-sandwich",
    "dessert_shop": "cheesecake crepes", "ice_cream_shop": "gelato",
    "polish_restaurant": "pierogi", "cuban_restaurant": "cuban-sandwich", "peruvian_restaurant": "ceviche",
    "sandwich_shop": "cheesesteak cuban-sandwich wraps", "delicatessen": "bagels",
}

GENERIC = {"restaurant", "casual_eatery", "fast_food_restaurant", "cafe", "food_and_drink", ""}

def cuisine(p):
    tax = p["tax"]
    if tax in GENERIC or not tax:
        return {"cafe": "Café", "fast_food_restaurant": "Fast food"}.get(p["cat"], "")
    words = tax.replace("_restaurant", "").split("_")
    return " ".join(w if w in ("and", "or") else w.capitalize() for w in words if w)

def guide_of(p):
    g = TAX_GUIDE.get(p["tax"])
    if g:
        return g
    return "coffee" if p["cat"] == "cafe" else None

def pick_spots(lat, lng, radii, min_d=0):
    # min_d: an airport page's picks start past the terminals, where someone who has landed can go.
    for radius in radii:
        cands = [c for c in near(lat, lng, radius) if c[0] > min_d]
        if len(cands) >= 3:
            break
    # Local before chains, a listed website before none (the clearest sign a
    # record is a real, trading restaurant), sit-down before fast food, then closest.
    def rank(dp):
        d, p = dp
        vague = not cuisine(p) and not FOODISH.search(p["n"])  # "Faith & Work Chicago": maybe not a restaurant at all
        return (p["chain"], not p["web"], vague, p["cat"] in ("fast_food_restaurant", "cafe"), round(d, 2), -p["conf"], p["n"])
    cands.sort(key=rank)
    chosen, names, cuisines, streets = [], set(), {}, {}
    for d, p in cands:
        key = re.sub(r"[^a-z0-9]", "", p["n"].lower())
        if key in names:
            continue
        street = re.sub(r"[^a-z0-9]", "", p["st"].lower())
        if streets.get(street, 0) >= 1 and len(cands) > 8:
            continue  # one per address when there is room to; shared addresses are often bad data
        cu = cuisine(p)
        if cu and cuisines.get(cu, 0) >= 1 and len(cands) > 8:
            continue  # spread the cuisines when there is room to
        names.add(key)
        streets[street] = streets.get(street, 0) + 1
        cuisines[cu] = cuisines.get(cu, 0) + 1
        chosen.append((d, p, cu))
        if len(chosen) == 5:
            break
    chosen.sort(key=lambda x: x[0])
    return [{
        "n": p["n"], "c": cu, "st": p["st"], "loc": p["loc"], "reg": p["reg"], "zip": p["zip"],
        "lat": p["lat"], "lng": p["lng"], "mi": round(d, 1),
        **({"g": guide_of(p)} if guide_of(p) else {}),
    } for d, p, cu in chosen]

result, short = {}, 0
for key, lat, lng, radii in targets:
    got = pick_spots(lat, lng, radii)
    if len(got) >= 3:
        result[key] = got
    else:
        short += 1
print("pages with a list", len(result), "without", short, file=sys.stderr)
write("nearby-places", {"source": f"Overture Maps Foundation, places release {RELEASE}", "pages": result})


# ---------------------------------------------------------------------------
# Food scene: what is around each campus and city, and where each food is.
# Written to scripts/data/food-scene.json.
# ---------------------------------------------------------------------------

LABEL_FIX = {
    "Live and Raw Food": None, "Molecular Gastronomy": None, "Gluten Free": "Gluten-free", "Indo Chinese": "Indo-Chinese", "Pie Shop": "Pies", "Macaron Shop": "Macarons", "Waffle": "Waffles",
    "Texmex": "Tex-Mex", "Afghani": "Afghan", "Yemenite": "Yemeni", "Chicken Wings": "Wings",
    "Delicatessen": "Deli", "Southern American": "Southern", "Ice Cream Shop": "Ice cream",
    "Salad Bar": "Salad", "Tapas Bar": "Tapas", "Sandwich Shop": "Sandwiches", "Donut Shop": "Donuts",
    "Bagel Shop": "Bagels", "Taco": "Tacos", "Dessert Shop": "Dessert", "Frozen Yogurt Shop": "Frozen yogurt",
    "Gelato Shop": "Gelato", "Shaved Ice Shop": "Shaved ice", "Pancake House": "Pancakes",
    "Acai Bowls": "Açaí bowls", "Doner Kebab": "Kebabs", "Breakfast and Brunch": "Breakfast & brunch",
    "Bar and Grill": "Bar & grill", "Cajun and Creole": "Cajun & Creole", "Asian Fusion": "Asian fusion",
    "Fish and Chips": "Fish & chips", "Hot Dog": "Hot dogs", "Burger": "Burgers", "Chicken": "Chicken",
    "Soul Food": "Soul food", "Dim Sum": "Dim sum", "Candy Store": None, "Internet Cafe": None,
    "Chocolatier": "Chocolate", "Cupcake Shop": "Cupcakes", "Pretzel Shop": "Pretzels", "Popcorn Shop": None,
    "Noodle": "Noodles", "Noodles and Pasta": "Noodles", "Theme": None, "Comfort Food": "Comfort food", "Health Food": "Health food", "Pop Up": None,
    "Latin American": "Latin American", "Pan Asian": "Pan-Asian", "Middle Eastern": "Middle Eastern",
    "Crepe": "Crepes", "Smoothie Juice Bar": "Smoothies", "Bubble Tea Shop": "Bubble tea", "Tea Room": "Tea",
}

def scene_label(p):
    # The same test the coffee guide counts by, so a page's coffee tile and the
    # coffee guide's count for that page agree.
    if guide_of(p) == "coffee":
        return "Coffee"
    if p["tax"] in GENERIC or not p["tax"]:
        return None
    lab = cuisine(p)
    return LABEL_FIX.get(lab, lab)

KIND_FIX = {
    "bakery": "bakeries", "cafe": "coffee shops and cafés", "sandwich_shop": "sandwich shops",
    "ice_cream_shop": "ice cream shops", "delicatessen": "delis", "diner": "diners", "donut_shop": "donut shops",
    "dessert_shop": "dessert shops", "steakhouse": "steakhouses", "bagel_shop": "bagel shops", "gastropub": "gastropubs",
    "salad_bar": "salad bars", "frozen_yogurt_shop": "frozen yogurt shops", "shaved_ice_shop": "shaved ice shops",
    "pancake_house": "pancake houses", "crepe_restaurant": "crêperies", "tapas_bar": "tapas bars", "soul_food": "soul food restaurants",
    "gelato_shop": "gelato shops", "acai_bowls": "açaí bowl shops", "texmex_restaurant": "Tex-Mex restaurants",
    "chicken_wings_restaurant": "wing spots", "chicken_restaurant": "chicken restaurants",
    "breakfast_and_brunch_restaurant": "breakfast and brunch spots", "middle_eastern_restaurant": "Middle Eastern restaurants",
    "afghani_restaurant": "Afghan restaurants", "argentine_restaurant": "Argentine restaurants",
    "yemenite_restaurant": "Yemeni restaurants", "southern_american_restaurant": "Southern restaurants",
    "cajun_and_creole_restaurant": "Cajun and Creole restaurants", "doner_kebab_restaurant": "kebab shops",
    "fish_and_chips_restaurant": "fish and chips shops", "asian_fusion_restaurant": "Asian fusion restaurants",
    "dim_sum_restaurant": "dim sum restaurants", "hot_dog_restaurant": "hot dog spots", "burger_restaurant": "burger joints",
    "pizza_restaurant": "pizzerias", "taco_restaurant": "taquerias and taco shops", "barbecue_restaurant": "barbecue joints",
    "empanada_restaurant": "empanada shops", "wrap_restaurant": "wrap shops", "waffle_restaurant": "waffle houses",
    "rotisserie_chicken_restaurant": "rotisserie chicken spots", "dumpling_restaurant": "dumpling houses",
    "falafel_restaurant": "falafel shops", "poke_restaurant": "poké shops", "ramen_restaurant": "ramen shops", "noodle_restaurant": "noodle shops", "noodles_and_pasta": "noodle shops",
    "sushi_restaurant": "sushi restaurants", "soup_restaurant": "soup restaurants",
    "vietnamese_restaurant": "pho and Vietnamese noodle-soup shops",
    "cheesesteak_restaurant": "cheesesteak shops", "vegetarian_restaurant": "vegetarian restaurants",
    "vegan_restaurant": "vegan restaurants", "gluten_free_restaurant": "gluten-free restaurants",
    "kosher_restaurant": "kosher restaurants", "halal_restaurant": "halal restaurants",
    "american_restaurant": "American restaurants", "seafood_restaurant": "seafood restaurants",
    "mexican_restaurant": "Mexican restaurants", "comfort_food_restaurant": "comfort food restaurants",
    "health_food_restaurant": "health food restaurants", "buffet_restaurant": "buffets",
    "smoothie_juice_bar": "smoothie and juice bars", "bubble_tea_shop": "bubble tea shops", "tea_room": "tea rooms",
}

def kind(tax):
    if tax in KIND_FIX:
        return KIND_FIX[tax]
    words = tax.replace("_restaurant", "").split("_")
    return " ".join(w.capitalize() for w in words) + " restaurants"

for p in places:
    p["g"] = guide_of(p)
    p["lab"] = scene_label(p)

# What gives a posted week away as wrong once the kind of place is known, and "takes reservations" where nobody books a
# table (Dec 28, 2026). A day that cannot be right becomes "not posted"; the rest of the week stays.
NO_TABLES = {"Bagels", "Bakery", "Deli", "Coffee", "Donuts", "Ice cream", "Sandwiches", "Juice & smoothies"}
MORNINGS = {"Breakfast & brunch", "Diner", "Bagels", "Donuts", "Bakery", "Coffee", "Pancakes", "Waffles"}
# Kinds of place that can keep 9 to 5 seven days a week. For anything else it is the week a website starts out with (Dec 29, 2026).
BY_DAY = MORNINGS | {"Deli", "Sandwiches", "Smoothies", "Health food", "Salad", "Cupcakes", "Dessert", "Cafeteria", "Tea", "Bubble tea", "Ice cream", "Gelato", "Frozen yogurt", "Shaved ice", "Açaí bowls", "Soup", "Chocolate", "Pies", "Macarons", "Pretzels", "Crepes"}
def odd_day(d, morning, chain):
    """A day no kitchen keeps: evening hours read as AM, midnight read as noon, 11 PM read as 11 AM the next day."""
    a_night = lambda a, b: a >= 80 and b - a <= 48      # 10 PM to 7 AM is a night kitchen
    if any(a > 0 and b >= 124 and not a_night(a, b) and not (chain and b - a >= 95) for a, b in d):
        return True
    if not morning and all(b <= 47 for a, b in d) and (chain or any(a < 24 for a, b in d)):
        return True
    if not morning and not chain and any(4 <= a < 18 and b - a < 90 for a, b in d):
        return True
    return any(a < 4 and 5 <= b <= 62 for a, b in d) and not any(b >= 96 for a, b in d)

# What a chain's store finder gets wrong. "Fri 6 AM-4 AM, Sat 4 AM-4 AM, Sun 4 AM-midnight" is a Saturday open all day,
# read as a day of no length. And a weekday shut at a few of a chain's thousands of branches is a holiday in the week the
# file was read, not a day off: it becomes "not posted". A week with one or two days in it is no week at all.
branches, off_days = Counter(), defaultdict(Counter)
for p in places:
    w = (p["hrs"] or "").split(",")
    if p["chain"] and len(w) == 7:
        branches[squash(p["n"])] += 1
        off_days[squash(p["n"])].update(i for i, d in enumerate(w) if d == "x")

# "24 hours" at a branch of a chain that keeps no such hours anywhere: 17 branches of these, against 3,400 that post a closing time.
NOT_ALL_NIGHT = {squash(n) for n in ("Applebee's", "Red Lobster", "Moe's Southwest Grill", "Marco's Pizza", "Jimmy John's", "Einstein Bros. Bagels", "Tropical Smoothie Cafe", "American Deli",
                                          "Panera Bread", "Hangry Joe's Hot Chicken & Wings", "Chuck E. Cheese", "Little Caesars", "Quiznos", "Dog Haus", "Häagen-Dazs", "Kobe Japanese Steakhouse", "Noah's New York Bagels", "Carvel",
                                          "Carvel Express", "Pret A Manger", "Wok N Roll", "Chipotle Mexican Grill", "Buffalo Wild Wings")}
# An independent open round the clock (Dec 29, 2026: 240 said so, a French café, two ramen shops and four steakhouses among them). A diner,
# a deli or a donut shop can be, a bar in Nevada, and a place with the hour in its name; for the rest it is the week a website starts out with.
ALL_NIGHT, NEVADA = {"Diner", "Deli", "Donuts", "Breakfast & brunch", "Pancakes"}, {"Bar & grill", "American", "Burgers", "Coffee"}
SAYS_NIGHT = re.compile(r"(?i)\b24\b|24[- ]?h|all[- ]?ni(?:te|ght)|midnight|round the clock|\bdiner\b|\bdeli\b|\w+berto.?s?\b")
KNOWN_NIGHT = {squash(n) for n in ("Bova's Bakery", "Geno's Steaks", "The Floridian", "Pakiza", "Tyson's Tacos")}

def whole_days(p):
    w = (p["hrs"] or "").split(",")
    round_clock = p["hrs"] == "0-96" or sum(bool(re.match(r"0-(?:9[6-9]|1\d\d)$", d)) for d in w) >= 3
    if p["chain"] and squash(p["n"]) in NOT_ALL_NIGHT and round_clock:
        return ""
    if not p["chain"] and round_clock and not (p["lab"] in ALL_NIGHT or SAYS_NIGHT.search(p["n"]) or squash(p["n"]) in KNOWN_NIGHT or p["reg"] == "NV" and p["lab"] in NEVADA):
        return ""
    if len(w) != 7:
        return p["hrs"]
    if p["chain"]:
        for i in range(7):
            past = max(int(t.split("-")[1]) for t in w[i].split("+")) - 96 if "-" in w[i] else 0
            if past <= 0:
                continue
            j = 1
            while j < 7 and w[(i + j) % 7] in ("x", "?"):
                j += 1
            then = w[(i + j) % 7]
            if 1 < j < 7 and "-" in then and min(int(t.split("-")[0]) for t in then.split("+")) == past:
                for k in range(1, j):
                    w[(i + k) % 7] = "0-96"
        k = squash(p["n"])
        if branches[k] >= 100 and not (w[5] == "x" and w[6] == "x"):
            w = ["?" if d == "x" and i < 6 and off_days[k][i] < 0.05 * branches[k] else d for i, d in enumerate(w)]
        if sum("-" in d for d in w) < 3:
            return ""
    return "" if sum(d != "?" for d in w) < 3 else ",".join(w)

# Kinds of place that can live on lunch alone.
AT_NOON = {"Coffee", "Bakery", "Tea", "Deli", "Sandwiches", "Comfort food", "Southern", "Soul food", "Barbecue", "Soup", "Salad", "Cafeteria", "Health food"}
def one_meal(p, days, open_days, evening):
    """The breakfast, the lunch or the happy hour of a place that serves more, read as its whole week (Dec 29, 2026: about 140 places: a pizza
    place open 8 to 11 AM, a steakhouse from 3 to 6). No hours are better than those."""
    if not open_days:
        return False
    size = lambda d: sum(b - a for a, b in d)
    end = max(d[-1][1] for d in open_days)
    if evening and (end <= 48 and p["lab"] not in BY_DAY or all(d[0][0] >= 88 and size(d) <= 16 for d in open_days)):
        return True
    if all(size(d) <= 8 for d in open_days) or p["chain"] and p["g"] == "coffee" and end <= 48 and len(open_days) == 7:
        return True
    if evening and sum(size(d) <= 14 and d[0][0] >= 56 and d[-1][1] <= 76 for d in open_days) >= 4:
        return True
    noon = all(size(d) <= 12 and d[0][0] >= 40 and d[-1][1] <= 60 for d in open_days)
    # "11 AM to 2 PM, closed Saturday and Sunday" is a whole statement; the same with the weekend left out is the lunch line of a longer one
    whole = None not in days and [] in days[5:] and len(open_days) >= 4
    return noon and p["lab"] not in AT_NOON and not whole


def tidy_week(p):
    h = p["hrs"]
    week = h.split(",") * 7 if h and "," not in h else (h or "").split(",")
    if len(week) != 7:
        return h
    days = [None if d == "?" else [] if d in ("x", "") else [tuple(map(int, t.split("-"))) for t in d.split("+")] for d in week]
    size = lambda d: sum(b - a for a, b in d)
    first, last = [min(a for a, b in d) if d else None for d in days], [max(b for a, b in d) if d else None for d in days]
    open_days, evening, out = [d for d in days if d], p["lab"] not in MORNINGS and p["g"] != "coffee", list(week)
    # "Mon 11 AM-10 PM, closed Tue-Sun": the first line of a table read as the whole. Weekend smokehouses are real, a Nepalese kitchen that
    # opens on Mondays alone is not (Dec 29, 2026: 145 places post three days or fewer, and these are the ones that cannot be right).
    if sum(d == [] for d in days) >= 4 and (len(open_days) == 1 or not (days[4] or days[5])):
        return ""
    # fewer than five days left to go by, and the week is not worth printing
    odd = [bool(d) and odd_day(d, not evening, p["chain"]) for d in days]
    if any(odd):
        out = ["?" if o else w for o, w in zip(odd, out)]
        if sum(1 for d in out if d != "?") < 5:
            return ""
        days = [None if o else d for o, d in zip(odd, days)]
        first, last = [min(a for a, b in d) if d else None for d in days], [max(b for a, b in d) if d else None for d in days]
        open_days = [d for d in days if d]
    # "Midnight to 10 PM": an opening time left blank and read as zero (Dec 29, 2026: about 450 listings). A kitchen that does trade past
    # midnight says so on the day before, and a coffee stand that opens at 3 AM is one of a chain's.
    blank = [bool(d) and len(d) == 1 and d[0][0] < 12 and d[0][1] >= 60 and size(d) < 95 and not (d[0][0] == 0 and (last[i - 1] or 0) >= 96)
             and not (p["chain"] and p["g"] == "coffee" and d[0][0] >= 8) for i, d in enumerate(days)]
    if any(blank):
        out = ["?" if b else w for b, w in zip(blank, out)]
        if out.count("?") > 2:
            return ""
        days = [None if b else d for b, d in zip(blank, days)]
        first, last = [min(a for a, b in d) if d else None for d in days], [max(b for a, b in d) if d else None for d in days]
        open_days = [d for d in days if d]
    if p["lab"] and p["lab"] not in BY_DAY and all(d == [(36, 68)] for d in days):
        return ""
    # every day 3 to 6 PM: the happy hour, not the opening hours
    if open_days and all(size(d) <= 14 and d[0][0] >= 56 and d[-1][1] <= 76 for d in open_days):
        return ""
    if one_meal(p, days, open_days, evening):
        return ""
    for i, d in enumerate(days):
        if not d:
            continue
        # "11 AM to noon" is midnight typed as noon; 5 AM on two days and 5 PM on the others is one slip, typed twice
        if size(d) <= 6 or (evening and first[i] <= 24 and size(d) < 95 and any(v is not None and v >= 60 and abs(v - 48 - first[i]) <= 4 for v in first)):
            out[i] = "?"
    # "11 AM to 1 PM" where the other days run to 9 PM or later is 1 AM typed as 1 PM. Two hours at most: a Sunday
    # brunch from 10 to 2 is real.
    ends = sorted(v for v in last if v is not None)
    for i, d in enumerate(days):
        if d and len(d) == 1 and 48 <= last[i] <= 53 and size(d) <= 8 and ends[len(ends) // 2] >= 84:
            out[i] = "?"
    # a dinner place shut at 4 on Saturday, between a Friday and a Sunday that both run to 9 or later
    if evening and last[5] is not None and last[5] <= 72 and (last[4] or 0) >= 84 and (last[6] or 0) >= 84:
        out[5] = "?"
    if all(d in ("?", "x", "") for d in out):
        return ""
    return h if out == week else ",".join(out)

for p in places:
    if p["lab"] == "Coffee" and re.search(r"daiquiri", p["n"], re.I):      # filed with the coffee shops for its drive-thru
        p["lab"], p["g"] = "Bar & grill", ""
    if p["lab"] in NO_TABLES:
        p["fl"] &= ~8
    p["hrs"] = whole_days(p)
    p["hrs"] = tidy_week(p)

national_lab = Counter(p["lab"] for p in places if p["lab"])
national_labeled = sum(national_lab.values())
lab_guide = {}
for p in places:
    if p["lab"] and p["g"] and p["lab"] not in lab_guide:
        lab_guide[p["lab"]] = p["g"]

SUFFIX = {"street": "St", "st": "St", "avenue": "Ave", "ave": "Ave", "av": "Ave", "boulevard": "Blvd", "blvd": "Blvd",
          "road": "Rd", "rd": "Rd", "drive": "Dr", "dr": "Dr", "lane": "Ln", "ln": "Ln", "parkway": "Pkwy", "pkwy": "Pkwy",
          "highway": "Hwy", "hwy": "Hwy", "place": "Pl", "pl": "Pl", "court": "Ct", "ct": "Ct", "square": "Sq",
          "sq": "Sq", "plaza": "Plaza", "plz": "Plaza", "way": "Way", "terrace": "Ter", "circle": "Cir"}
DIRS = {"north": "N", "south": "S", "east": "E", "west": "W", "n": "N", "s": "S", "e": "E", "w": "W",
        "ne": "NE", "nw": "NW", "se": "SE", "sw": "SW", "northeast": "NE", "northwest": "NW", "southeast": "SE", "southwest": "SW"}

def street_of(addr):
    """'1000 E University Ave Ste 4' -> 'E University Ave'. None when there is no house number to strip:
    that is a mall, a campus building or a PO box rather than a street someone could walk down."""
    a = re.split(r",|\s(?:ste|suite|unit|#|apt|bldg|building|fl|floor|rm|room)\b\.?", addr, flags=re.I)[0].strip()
    m = re.match(r"^\d+[A-Za-z]?(?:-\d+)?\s+(.+)$", a)
    if not m:
        return None
    words = m.group(1).replace(".", "").split()
    out = []
    for i, w in enumerate(words):
        lw = w.lower()
        if lw in DIRS and (i == 0 or i == len(words) - 1):
            out.append(DIRS[lw])
        elif lw in SUFFIX and i == len(words) - 1:
            out.append(SUFFIX[lw])
        else:
            out.append(w if not w.isupper() or len(w) <= 3 or re.match(r"[A-Z]{2}-\d", w) else w.capitalize())
    st = " ".join(out)
    return st if 3 <= len(st) <= 40 and not re.search(r"\d{3,}", st.split()[0]) else None

# East and Southeast Asian kitchens, for /food/asian-food and the line on each
# campus and city page that points to it. South Asian is its own guide set.
ASIAN = {"chinese_restaurant", "japanese_restaurant", "korean_restaurant", "thai_restaurant", "vietnamese_restaurant",
         "asian_restaurant", "asian_fusion_restaurant", "pan_asian_restaurant", "sushi_restaurant", "ramen_restaurant", "noodle_restaurant",
         "dim_sum_restaurant", "filipino_restaurant", "taiwanese_restaurant", "cantonese_restaurant", "sichuan_restaurant",
         "malaysian_restaurant", "indonesian_restaurant", "burmese_restaurant", "cambodian_restaurant", "laotian_restaurant",
         "mongolian_restaurant", "hong_kong_style_cafe", "dumpling_restaurant", "shanghainese_restaurant", "hunan_restaurant",
         "singaporean_restaurant", "southeast_asian_restaurant", "fujian_restaurant", "wok_restaurant"}

def scene(lat, lng, radius, walk):
    ps = near(lat, lng, radius)
    if len(ps) < 5:
        return None
    labs = Counter(p["lab"] for d, p in ps if p["lab"])
    labeled = sum(labs.values()) or 1
    top = [[l, lab_guide.get(l, ""), n] for l, n in labs.most_common(12) if n >= 2][:10]
    hi = []
    for l, n in labs.items():
        if n < 3 or l == "Coffee" or national_lab[l] < 500:
            continue  # a rare type makes a silly multiple out of three places
        ratio = (n / labeled) / (national_lab[l] / national_labeled)
        if ratio >= 2:
            hi.append([l, lab_guide.get(l, ""), round(ratio, 1), n])
    hi.sort(key=lambda x: -x[2])
    # Where the food is: the streets with the most places on them. Keyed
    # case-insensitively so "E University Ave" and "E UNIVERSITY AVE" count once.
    # Keyed without direction words, so "Abbe Rd N", "N Abbe Rd" and "Abbe Rd"
    # count as the one road they are, and shown in their commonest spelling.
    streets, spellings = Counter(), {}
    for d, p in ps:
        st = street_of(p["st"])
        if st:
            key = " ".join(w for w in st.lower().split() if w.upper() not in DIRS.values())
            if not key:
                continue
            streets[key] += 1
            spellings.setdefault(key, Counter())[st] += 1
    food_streets = [[spellings[k].most_common(1)[0][0] if len(spellings[k]) == 1 else
                     " ".join(w for w in spellings[k].most_common(1)[0][0].split() if w not in DIRS.values()), n]
                    for k, n in streets.most_common(4) if n >= 3]
    # A wider count for campuses on the edge of town, where a mile holds only a
    # handful: three miles is a short drive or bus ride, and says more.
    wide = len(ps) if radius == 3 else len(near(lat, lng, 3.0))  # always the 3-mile count, also when the radius is 4
    return {
        "st": food_streets, "n3": wide, "as": sum(1 for d, p in ps if p["tax"] in ASIAN),
        # Counts for the core cuisine guides, so a page links to one only where
        # that cuisine is actually there, whatever its place in the top ten.
        "cz": {k: labs.get(k, 0) for k in ("Mexican", "Korean", "Vietnamese")},
        "r": radius, "n": len(ps), "w": sum(1 for d, p in ps if d <= walk),
        "loc": round(100 * sum(1 for d, p in ps if not p["chain"]) / len(ps)),
        "ff": sum(1 for d, p in ps if p["cat"] == "fast_food_restaurant"),
        "cof": labs.get("Coffee", 0), "top": top, "hi": hi[:3],
    }

pages_scene = {}
city_g, city_t, camp_g, camp_t, city_own, camp_own = {}, {}, {}, {}, {}, {}
# "St Paul", "St. Paul" and "Saint Paul" are one town, and so are "Mt Prospect" and "Mount Prospect". New York is all five
# boroughs, by ZIP: their addresses name Brooklyn, Flushing or the Bronx.
def town_key(t):
    t = re.sub(r"[^a-z ]", " ", (t or "").lower().replace("'", ""))
    for a, b in (("saint", "st"), ("mount", "mt"), ("fort", "ft")):
        t = re.sub(rf"\b{a}\b", b, t)
    return re.sub(r"\s+", " ", t).strip()
NYC = {"100", "101", "102", "103", "104", "111", "112", "113", "114", "116"}
VILLAGES = {"barnstable-town-ma": {"hyannis", "hyannis port", "centerville", "osterville", "cotuit", "marstons mills", "west barnstable"},
            "weymouth-town-ma": {"south weymouth", "east weymouth", "north weymouth"}}
def in_city(p, c):
    if p["reg"].upper() != c["r"]:
        return False
    if c["s"] == "new-york-ny":
        return p["zip"][:3] in NYC
    k = town_key(p["loc"])
    return k == town_key(c["c"]) or k in VILLAGES.get(c["s"], ())
cities = load("us-cities.json")
campuses = load("campuses.json") + load("campuses-more.json") + load("campuses-third.json")
def scene_at(lat, lng, radii, walk):
    for r in radii:
        sc = scene(lat, lng, r, walk)
        if sc:
            return sc
    return None

for c in campuses:
    sc = scene_at(c["lat"], c["lng"], (1.0, 2.0, 4.0), 0.5)
    if sc:
        pages_scene["campus/" + c["s"]] = sc
    ps = near(c["lat"], c["lng"], 1.0)
    camp_own[c["s"]] = [p for d, p in ps]
    camp_g[c["s"]] = Counter(p["g"] for d, p in ps if p["g"])
    camp_t[c["s"]] = Counter(p["tax"] for d, p in ps if p["tax"])
for c in cities:
    sc = scene_at(c["lat"], c["lng"], (2.0, 4.0), 0.5)
    if sc:
        pages_scene["eat/" + c["s"]] = sc
    # A city's own restaurants are the ones whose address names it. A radius
    # would hand Hoboken half of Manhattan.
    ps = [p for d, p in near(c["lat"], c["lng"], 20.0 if c["p"] >= 300000 else 12.0) if in_city(p, c)]
    city_own[c["s"]] = ps
    city_g[c["s"]] = Counter(p["g"] for p in ps if p["g"])
    city_t[c["s"]] = Counter(p["tax"] for p in ps if p["tax"])
city_by = {c["s"]: c for c in cities}

# Each guide: the restaurant types that serve it, directly or as "where it is usually found".
guide_direct = {}
for tax, g in TAX_GUIDE.items():
    guide_direct.setdefault(g, []).append(tax)
guide_direct.setdefault("coffee", []).append("cafe")
guide_via = {}
for tax, gs in DISH_VIA.items():
    for g in gs.split():
        guide_via.setdefault(g, []).append(tax)

natl_g = Counter(p["g"] for p in places if p["g"])
natl_t = Counter(p["tax"] for p in places if p["tax"])

# Guides whose food lives at several kinds of place, as the guide itself says.
# Soup: "pho shops, ramen shops ... when the soup is the reason the restaurant
# exists". Dedicated soup restaurants alone are 656 listings, mostly one chain.
GUIDE_SET = {"soup": ["soup_restaurant", "ramen_restaurant", "noodle_restaurant", "vietnamese_restaurant"],
             "asian-food": sorted(ASIAN)}
# How a guide names what it counts, where one type's label would not do.
GUIDE_KINDS = {"asian-food": ["Chinese, Japanese, Korean, Thai, Vietnamese and other East and Southeast Asian restaurants"]}
# Within those types, the places that are actually about the soup. A
# Vietnamese grill or banh mi shop is not a pho house.
SOUP_NAME = re.compile(r"(?i)\b(pho|phở|bun bo|bún|hu tieu|hủ tiếu|noodle|soup|ramen|udon|menudo|pozole|caldo)")
def soup_match(p):
    return p["tax"] in ("soup_restaurant", "ramen_restaurant", "noodle_restaurant") or (p["tax"] == "vietnamese_restaurant" and SOUP_NAME.search(p["n"]))
for g, T in GUIDE_SET.items():
    guide_via[g] = T

# Online-only schools have an office address, not a campus anyone eats near.
ONLINE = re.compile(r"(?i)University of the People|\bGlobal\b|\bOnline\b|National and Global|"
                    # and the same exclusions scripts/lib/campuses.js applies (NO_CAMPUS), so
                    # nothing is picked here that the site never builds a page for
                    r"digital immersion|global campus|world campus|\bdistrict\b|system office|\bvirtual\b")

guides = {}
for g in set(guide_direct) | set(guide_via):
    direct = g in natl_g and natl_g[g] >= 20 and g not in GUIDE_SET
    if direct:
        taxes = sorted(set(guide_direct.get(g, [])), key=lambda t: -natl_t.get(t, 0))
        count_city = lambda s: city_g[s][g]
        count_camp = lambda s: camp_g[s][g]
        match = lambda p: p["g"] == g
        natl = natl_g[g]
    else:
        taxes = list(GUIDE_SET[g]) if g in GUIDE_SET else sorted(set(guide_via.get(g, [])), key=lambda t: -natl_t.get(t, 0))
        if not taxes:
            continue
        if g == "soup":
            match = soup_match
            count_city = lambda s: sum(1 for p in city_own[s] if soup_match(p))
            count_camp = lambda s: sum(1 for p in camp_own[s] if soup_match(p))
            natl = sum(1 for p in places if soup_match(p))
        else:
            count_city = lambda s, T=tuple(taxes): sum(city_t[s][t] for t in T)
            count_camp = lambda s, T=tuple(taxes): sum(camp_t[s][t] for t in T)
            match = lambda p, T=tuple(taxes): p["tax"] in T
            natl = sum(natl_t.get(t, 0) for t in taxes)
    top_cities = sorted(((count_city(c["s"]), c["s"]) for c in cities), reverse=True)
    top_cities = [[s, n] for n, s in top_cities if n >= 3][:12]
    top_camps = sorted(((count_camp(c["s"]), c["s"]) for c in campuses if not ONLINE.search(c["n"])), reverse=True)
    top_camps = [[s, n] for n, s in top_camps if n >= 2][:10]
    examples = []
    for s, n in top_cities[:6]:
        c = city_by[s]
        cands = [(miles(c["lat"], c["lng"], p["lat"], p["lng"]), p) for p in city_own[s] if match(p) and not p["chain"]]
        cands.sort(key=lambda dp: (not dp[1]["web"], round(dp[0], 1), -dp[1]["conf"]))
        if cands:
            d, p = cands[0]
            examples.append({"n": p["n"], "st": p["st"], "loc": p["loc"], "reg": p["reg"], "zip": p["zip"],
                             "lat": p["lat"], "lng": p["lng"], "city": s, "c": cuisine(p)})
    if not top_cities and not top_camps:
        continue
    guides[g] = {"via": not direct and g not in GUIDE_KINDS,
                 "kinds": GUIDE_KINDS.get(g) or [kind(t) for t in taxes[:3 if g in GUIDE_SET else 2]], "natl": natl,
                 "cities": top_cities, "campuses": top_camps, "ex": examples}

print("scene pages", len(pages_scene), "guides with data", len(guides), file=sys.stderr)
write("food-scene", {"source": f"Overture Maps Foundation, places release {RELEASE}", "pages": pages_scene,
                     "guides": guides})


# ---------------------------------------------------------------------------
# Campus x cuisine pages: /campus/<school>/<food>, e.g. "Korean food near NYU".
# Written to scripts/data/campus-cuisine.json. A pair qualifies only with
# min_places real matching listings within a mile; the batch is the top
# `batch` qualifying pairs, highest-priority campuses first, spread wide.
# ---------------------------------------------------------------------------

with open(os.path.join(REPO, "scripts", "data", "niche-config.json"), encoding="utf-8") as f:
    NICHE = json.load(f)

# Cuisines people search "<food> near <school>" for, each with how a place is
# matched. Food-guide slugs, so every page sits under a real guide.
NICHE_FOODS = ["mexican-food", "asian-food", "chinese-food", "japanese-food", "korean-food", "thai-food",
               "vietnamese-food", "indian-food", "italian-food", "mediterranean-food", "sushi", "ramen", "pizza",
               "tacos", "burgers", "bbq", "coffee", "bakery", "sandwiches", "fried-chicken", "wings", "breakfast",
               "seafood", "halal-food", "greek-food", "deli", "ice-cream", "bagels", "donuts", "dessert"]

def niche_match(g):
    if g == "asian-food":
        return lambda p: p["tax"] in ASIAN
    return lambda p: p["g"] == g

def read_js_slugs(path, pattern):
    with open(os.path.join(REPO, path), encoding="utf-8") as f:
        return re.findall(pattern, f.read())

focus = read_js_slugs("scripts/data/search-focus.js", r'"/campus/([a-z0-9-]+)"')

with open(os.path.join(REPO, "scripts", "make-campus-pages.js"), encoding="utf-8") as f:
    src = f.read()
m = re.search(r"CTR_TEST = new Set\(\[([\s\S]*?)\]\)", src)
clicked = re.findall(r'"([a-z0-9-]+)"', m.group(1)) if m else []
by_slug = {c["s"]: c for c in campuses}
order = []
for s_ in focus + clicked:
    if s_ in by_slug and s_ not in order:
        order.append(s_)
rest = sorted((c["s"] for c in campuses if c["s"] not in order and not ONLINE.search(c["n"])),
              key=lambda s_: -len(camp_own.get(s_, [])))
order += rest

def pair(c, g, need=NICHE["min_places"]):
    ps = [(miles(c["lat"], c["lng"], p["lat"], p["lng"]), p) for p in camp_own.get(c["s"], []) if niche_match(g)(p)]
    if len(ps) < need:
        return None
    ps.sort(key=lambda dp: dp[0])
    streets = Counter()
    for d, p in ps:
        st = street_of(p["st"])
        if st:
            streets[" ".join(w for w in st.split() if w not in DIRS.values())] += 1
    ring = [(d, p) for d, p in near(c["lat"], c["lng"], 3.0) if niche_match(g)(p)]
    wide = len(ring)
    seen, shown = set(), []
    for d, p in sorted(ps, key=lambda dp: (dp[1]["chain"], dp[0])):   # local first, then closest
        k = norm(p["n"])
        if k in seen:
            continue
        seen.add(k)
        shown.append((d, p))
        if len(shown) == LIST_MAX:
            break
    shown.sort(key=lambda dp: dp[0])
    # Fewer than LIST_MAX within a mile: the next closest out to three miles, a
    # short drive or bus ride, listed apart from the walkable ones (Dec 20, 2026).
    # A page with six Thai places within a mile is thin; the same six plus the
    # six beyond them answer "where is Thai food near campus".
    far = []
    for d, p in sorted(ring, key=lambda dp: dp[0]):
        if len(shown) + len(far) >= LIST_MAX:
            break
        k = norm(p["n"])
        if d <= 1.0 or k in seen:
            continue
        seen.add(k)
        far.append((d, p))
    row = lambda d, p: {"n": p["n"], "c": cuisine(p), "st": p["st"], "loc": p["loc"], "reg": p["reg"], "zip": p["zip"],
                        "lat": p["lat"], "lng": p["lng"], "mi": round(d, 1), "chain": p["chain"]}
    return {
        "campus": c["s"], "food": g, "n": len(ps), "w": sum(1 for d, p in ps if d <= 0.5), "n3": wide,
        "loc": round(100 * sum(1 for d, p in ps if not p["chain"]) / len(ps)),
        "st": [[s_, n] for s_, n in streets.most_common(2) if n >= 2],
        "places": [row(d, p) for d, p in shown],
        **({"far": [row(d, p) for d, p in far]} if far else {}),
    }
LIST_MAX = 12

# One page per family of food per campus, so a campus gets "Thai", "Mexican"
# and "coffee" rather than "Asian", "Chinese" and "sushi". Within a family the
# specific cuisine beats the umbrella: "Thai food near Simmons" is a narrower,
# less contested search than "Asian food near Simmons".
FAMILY = {"asian-food": "asian", "chinese-food": "asian", "japanese-food": "asian", "korean-food": "asian",
          "thai-food": "asian", "vietnamese-food": "asian", "sushi": "asian", "ramen": "asian",
          "mexican-food": "mexican", "tacos": "mexican", "pizza": "italian", "italian-food": "italian",
          "coffee": "cafe", "bakery": "cafe", "bagels": "cafe", "donuts": "cafe", "dessert": "sweet", "ice-cream": "sweet",
          "burgers": "american", "bbq": "american", "fried-chicken": "american", "wings": "american",
          "sandwiches": "american", "deli": "american", "breakfast": "breakfast", "mediterranean-food": "med",
          "greek-food": "med", "halal-food": "med", "indian-food": "indian", "seafood": "seafood"}

def pick(cands):
    best = {}
    for x in sorted(cands, key=lambda x: (x["food"] == "asian-food", -x["n"])):
        best.setdefault(FAMILY[x["food"]], x)
    return sorted(best.values(), key=lambda x: -x["n"])

# A page already published stays published while it still qualifies, even if
# new data would now pick a different food of its family for that campus: a
# page that drops out would 404 for every search engine and person that has
# it. Published pages go first for their campus and claim their families;
# only new pages count against the batch.
CC_FILE = os.path.join(REPO, "scripts", "data", "campus-cuisine.json")
try:
    with open(CC_FILE, encoding="utf-8") as f:
        published = {(x["campus"], x["food"]) for x in json.load(f)["pages"]}
except (OSError, ValueError, KeyError):
    published = set()

tier1 = [s_ for s_ in order if s_ in focus or s_ in clicked]
per, eligible = {}, 0
for s_ in order:
    cands = [x for x in (pair(by_slug[s_], g) for g in NICHE_FOODS) if x]
    eligible += len(cands)
    # A published page needs keep_places to stay (fewer than min_places a new
    # page needs), so a page does not come and go with each data release.
    keep = [pair(by_slug[s_], g, NICHE.get("keep_places", NICHE["min_places"])) for g in NICHE_FOODS
            if (s_, g) in published and not any(x["food"] == g for x in cands)]
    old = sorted([x for x in cands if (s_, x["food"]) in published] + [x for x in keep if x],
                 key=lambda x: -x["n"])
    fams = {FAMILY[x["food"]] for x in old}
    new = pick([x for x in cands if FAMILY[x["food"]] not in fams])[:max(0, NICHE["per_campus"] - len(old))]
    if old or new:
        per[s_] = old + new

# The campuses Google already shows us for go first, every one of them up to
# per_campus pages, round-robin so each gets its best page before any gets a
# third; then the rest of the list the same way.
room = NICHE["batch"] - sum(1 for v in per.values() for x in v if (x["campus"], x["food"]) in published)
batch = []
for tier in (tier1, [s_ for s_ in order if s_ not in tier1]):
    for rank in range(max((len(v) for v in per.values()), default=0)):
        for s_ in tier:
            if s_ in per and len(per[s_]) > rank:
                x = per[s_][rank]
                if (s_, x["food"]) in published:
                    batch.append(x)
                elif room > 0:
                    batch.append(x)
                    room -= 1
lost = published - {(x["campus"], x["food"]) for x in batch}
print("campus x cuisine: eligible", eligible, "published", len(batch), "kept", len(published) - len(lost),
      "no longer qualifying", len(lost), sorted(lost), file=sys.stderr)
if want("campus-cuisine"):
    if "campus-cuisine" in ADD_ONLY:
        sys.exit("campus-cuisine has its own rule for published pages; use --only for it")
    write("campus-cuisine", {"source": f"Overture Maps Foundation, places release {RELEASE}", "eligible": eligible,
                             "pages": batch})


# ---------------------------------------------------------------------------
# Campus directory: the places to eat within the radius a campus page counts,
# closest first, up to DIRECTORY_MAX. Written to scripts/data/campus-places.json.
# Someone searching "restaurants near <campus>" wants the list itself, and the
# page's count and its list come from the same places, so they agree.
#
# The radius is the one the page's title quotes (make-campus-pages.js reach()):
# a mile, or three miles for a campus on the edge of town with fewer than 25
# places within a mile but at least twice as many within three.
# Page: {"r": radius, "n": places within it, "rows": [...]}
# Row: [name, label, street, town, region, zip, lat, lng, miles, guide, chain]
# ---------------------------------------------------------------------------
DIRECTORY_MAX = 50
STORE_NO = re.compile(r"(?i)\s*(?:[-–#]\s*#?|\((?:store\s*)?#?\s*)\d{1,6}\)?\s*$")
directory = {}
for c in campuses:
    sc = pages_scene.get("campus/" + c["s"])
    if not sc:
        continue
    r = 3.0 if sc["r"] < 3 and sc["n"] < 25 and sc["n3"] >= 25 and sc["n3"] >= 2 * sc["n"] else sc["r"]
    found = near(c["lat"], c["lng"], r)
    seen, rows = set(), []
    for d, p in sorted(found, key=lambda x: (round(x[0], 3), x[1]["n"])):
        key = (norm(p["n"]), norm(p["st"]))
        if key in seen:
            continue
        seen.add(key)
        # "Boston Market - 822": a store number means a chain, and is no part of the name.
        name = STORE_NO.sub("", p["n"]).strip() or p["n"]
        rows.append([name, p["lab"] or "", p["st"], p["loc"], p["reg"], p["zip"], p["lat"], p["lng"],
                     round(d, 2), p["g"] or "", 1 if p["chain"] or name != p["n"] else 0])
        if len(rows) >= DIRECTORY_MAX:
            break
    directory[c["s"]] = {"r": r, "n": len(found), "rows": rows}
print("campus directory", len(directory), "campuses,", sum(len(v["rows"]) for v in directory.values()), "places",
      file=sys.stderr)
write("campus-places", {"source": f"Overture Maps Foundation, places release {RELEASE}", "max": DIRECTORY_MAX,
                        "pages": directory})


# ---------------------------------------------------------------------------
# Venue pages: /near/<slug>, "restaurants near" a stadium, ballpark, arena,
# airport or hospital (scripts/data/near-points.json). Written to
# scripts/data/near-places.json. The same places and rules as a campus page,
# so a venue page's count, its list and its picks come from one set of
# listings and agree with each other.
#
# Stadiums, arenas and hospitals are about what is walkable: a mile, or three
# for a venue out by the highway with almost nothing within a mile (the same
# rule as a campus on the edge of town). An airport sits in the middle of its
# runways, so its radius starts at three miles and nobody is told to walk.
# The closest fifty to an airport's middle are often all terminal concessions
# (at LAX every one of them), which is no answer for someone outside looking for
# a meal. So an airport's list keeps at most 15 places within a mile, the ones
# on or beside the airport, and fills the rest from beyond it, closest first. A
# theme park is measured from its middle (Disney's from the castle), so the same
# goes for the restaurants inside its gates, at half a mile. "split" marks a list
# built that way and "n_in" counts the places inside that distance.
# Page: {"sc": scene, "spots": [...], "dir": {"r", "n", "rows", "split"?, "n_in"?}}
# ---------------------------------------------------------------------------
with open(os.path.join(REPO, "scripts", "data", "near-points.json"), encoding="utf-8") as f:
    VENUES = json.load(f)
# Venues people reach and leave by car, usually out past the walkable part of town: their circle can grow to eight miles.
BY_CAR = {"airport", "themepark", "natpark", "racetrack", "trail", "exit", "ev", "border", "outlet", "youth", "ski", "amph",
          "fairground", "marina"}
venue_pages = {}
for v in VENUES:
    air = v["k"] == "airport"
    # A national park or outdoor sight is measured like a theme park: from its visitor center, often far out.
    # So is a race track, from its middle: a speedway's infield and grandstands fill the first half mile.
    split_at = {"airport": 1.0, "themepark": 0.5, "natpark": 0.5, "racetrack": 0.5}.get(v["k"])
    radii, walk = {"airport": ((3.0, 5.0, 8.0), 1.0)}.get(
        v["k"], ((1.0, 3.0, 5.0, 8.0), 1.0) if v["k"] in BY_CAR else ((1.0, 2.0, 4.0), 0.5))
    if split_at:
        # The first radius with 20 places past the split: three miles for most airports, farther where
        # that holds little beyond the airport itself (Denver's runways and concourses fill most of it);
        # a mile for a park in town, more for one out in the country.
        r0 = next((x for x in radii if sum(1 for d, p in near(v["lat"], v["lng"], x) if d > split_at) >= 20), radii[-1])
        radii = tuple(x for x in radii if x >= r0)
    sc = scene_at(v["lat"], v["lng"], radii, walk)
    if not sc:
        print("venue without a scene:", v["s"], file=sys.stderr)
        continue
    r = 3.0 if not split_at and sc["r"] < 3 and sc["n"] < 25 and sc["n3"] >= 25 and sc["n3"] >= 2 * sc["n"] else sc["r"]
    found = near(v["lat"], v["lng"], r)
    seen, rows = set(), []
    for d, p in sorted(found, key=lambda x: (round(x[0], 3), x[1]["n"])):
        key = (norm(p["n"]), norm(p["st"]))
        if key in seen:
            continue
        seen.add(key)
        name = STORE_NO.sub("", p["n"]).strip() or p["n"]
        rows.append([name, p["lab"] or "", p["st"], p["loc"], p["reg"], p["zip"], p["lat"], p["lng"],
                     round(d, 2), p["g"] or "", 1 if p["chain"] or name != p["n"] else 0])
    page_dir = {"r": r, "n": len(found), "rows": rows[:DIRECTORY_MAX]}
    if split_at and len(rows) > DIRECTORY_MAX:
        inner = [x for x in rows if round(x[8], 1) <= split_at]   # as the page shows it: 1.04 reads "1.0"
        outer = [x for x in rows if round(x[8], 1) > split_at]
        k_out = min(len(outer), DIRECTORY_MAX - min(len(inner), 15))
        page_dir = {"r": r, "n": len(found), "rows": inner[:DIRECTORY_MAX - k_out] + outer[:k_out],
                    "split": split_at, "n_in": len(inner)}
    spots = pick_spots(v["lat"], v["lng"], radii, split_at) if split_at else []
    if len(spots) < 3:
        spots = pick_spots(v["lat"], v["lng"], radii)
    venue_pages[v["s"]] = {"sc": sc, "spots": spots, "dir": page_dir}
print("venue pages", len(venue_pages), "of", len(VENUES), file=sys.stderr)
write("near-places", {"source": f"Overture Maps Foundation, places release {RELEASE}", "max": DIRECTORY_MAX,
                      "pages": venue_pages})

# ---------------------------------------------------------------------------
# The venue guides (scripts/data/revive.json, scripts/lib/venue-formats.js):
# venues whose page is laid out around why people go there. Those layouts
# work in bands a directory of fifty cannot fill (after the game, a mile and a
# half out; the towns around an airport), so each gets the closest GUIDE_MAX
# places out to a wider radius, plus exact counts from every place, not just
# the ones kept: by distance band, by town, by side of the venue, and the one
# street address most of the closest share (a mall's, a casino's).
# Written to scripts/data/venue-guides.json.
# ---------------------------------------------------------------------------
GUIDE_MAX = 150
GUIDE_BANDS = (0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 5.0, 8.0)
SIDE = ("north", "east", "south", "west")


def side_of(lat, lng, p):
    y = math.sin(math.radians(p["lng"] - lng)) * math.cos(math.radians(p["lat"]))
    x = (math.cos(math.radians(lat)) * math.sin(math.radians(p["lat"])) -
         math.sin(math.radians(lat)) * math.cos(math.radians(p["lat"])) * math.cos(math.radians(p["lng"] - lng)))
    return SIDE[round(((math.degrees(math.atan2(y, x)) + 360) % 360) / 90) % 4]


def addr_key(st):
    """"3333 Bristol St Ste 2601" and "3333 Bristol Street" are one address."""
    m = re.match(r"\s*(\d+[A-Za-z]?)\s+(?:[NSEW]\.?\s+)?([A-Za-z0-9]+)", st or "")
    return f"{m.group(1)} {m.group(2).lower()}" if m else ""


US_STATES = {"AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY",
             "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH",
             "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "PR"}
with open(os.path.join(REPO, "scripts", "data", "revive.json"), encoding="utf-8") as f:
    REVIVE = {x["s"]: x["f"] for x in json.load(f)["pages"]}
guide_pages = {}
for v in VENUES:
    if v["s"] not in REVIVE or v["s"] not in venue_pages:
        continue
    base = venue_pages[v["s"]]["dir"]["r"]
    r = max(base, 2.0 if REVIVE[v["s"]] in ("inside", "gameday", "visitor", "longstay", "tailgate") else 1.5)
    found = sorted(near(v["lat"], v["lng"], r), key=lambda x: (round(x[0], 3), x[1]["n"]))
    seen, rows, ps = set(), [], []
    for d, p in found:
        key = (norm(p["n"]), norm(p["st"]))
        if key in seen:
            continue
        seen.add(key)
        ps.append((d, p))
        if len(rows) < GUIDE_MAX:
            name = STORE_NO.sub("", p["n"]).strip() or p["n"]
            rows.append([name, p["lab"] or "", p["st"], p["loc"], p["reg"], p["zip"], p["lat"], p["lng"],
                         round(d, 2), p["g"] or "", 1 if p["chain"] or name != p["n"] else 0])
    # Towns as the listings spell them ("New York", "New york", "NEW YORK" are
    # one), only in a US state, and only with at least three places: a town
    # named by one or two stray listings is a typo, not a place to eat in.
    towns = defaultdict(list)
    for d, p in ps:
        t, rg = (p["loc"] or "").strip(), (p["reg"] or "").strip().upper()
        if t and rg in US_STATES:
            towns[(t.lower(), rg)].append((d, p))
    town_rows = []
    for (t, rg), xs in towns.items():
        if len(xs) < 3:
            continue
        shown = Counter(p["loc"].strip() for _, p in xs).most_common()
        shown = next((n for n, _ in shown if not n.isupper() and not n.islower()), shown[0][0].title())
        town_rows.append([shown, rg, len(xs), round(min(d for d, _ in xs), 2),
                          [[c, k] for c, k in Counter(p["lab"] for _, p in xs if p["lab"]).most_common(3)]])
    town_rows.sort(key=lambda x: x[3])
    addrs = Counter(addr_key(p["st"]) for d, p in ps if d <= 0.35 and addr_key(p["st"]))
    top_addr = addrs.most_common(1)[0] if addrs else ("", 0)
    guide_pages[v["s"]] = {
        "r": r, "n": len(ps), "base": base,
        "bands": {str(b): sum(1 for d, _ in ps if d <= b) for b in GUIDE_BANDS if b <= r},
        "sides": {s: sum(1 for d, p in ps if d <= 1.0 and side_of(v["lat"], v["lng"], p) == s) for s in SIDE},
        "towns": town_rows[:12],
        "addr": [top_addr[0], top_addr[1]],
        "chains": sum(1 for _, p in ps if p["chain"]),
        "cats": [[c, k] for c, k in Counter(p["lab"] for _, p in ps if p["lab"]).most_common(10)],
        "rows": rows,
    }
print("venue guides", len(guide_pages), "of", len(REVIVE), file=sys.stderr)
write("venue-guides", {"source": f"Overture Maps Foundation, places release {RELEASE}", "max": GUIDE_MAX,
                       "pages": guide_pages})


# ---------------------------------------------------------------------------
# The open dataset (scripts/data/dataset.json -> /data/ downloads). One row per
# campus and per venue, from the same listings and the same near() as the pages,
# at the same fixed distances for every row (a quarter mile, half a mile, one
# mile, three miles, straight line from the point the page measures from), so
# rows can be compared and ranked. For the same reason a place only a local
# inspection file proves is left out: few cities publish one, and counting those
# places would rank the cities that do above the rest.
# Write it alone with: --only dataset
# ---------------------------------------------------------------------------
def dataset_row(lat, lng):
    ps = [(d, p) for d, p in near(lat, lng, 3.0) if p["ver"] & 14]
    r1 = [p for d, p in ps if d <= 1.0]
    labs = Counter(p["lab"] for p in r1 if p["lab"])
    streets = Counter()
    for p in r1:
        st = street_of(p["st"])
        if st:
            streets[st] += 1
    return {
        "q": sum(1 for d, p in ps if d <= 0.25), "h": sum(1 for d, p in ps if d <= 0.5),
        "m": len(r1), "t": len(ps),
        "near": round(min((d for d, p in ps), default=-1), 2),
        "chain": round(100 * sum(1 for p in r1 if p["chain"]) / len(r1)) if r1 else None,
        "ff": sum(1 for p in r1 if p["cat"] == "fast_food_restaurant"),
        "cafe": sum(1 for p in r1 if p["cat"] == "cafe"),
        "kinds": len(labs),
        "top": [[l, n] for l, n in labs.most_common(3)],
        "street": [[s, n] for s, n in streets.most_common(1) if n >= 3],
    }

if want("dataset"):
    ds_rows = {"campus": {}, "venue": {}}
    for c in campuses:
        ds_rows["campus"][c["s"]] = dataset_row(c["lat"], c["lng"])
    for v in VENUES:
        ds_rows["venue"][v["s"]] = dataset_row(v["lat"], v["lng"])
    write("dataset", {"source": f"Overture Maps Foundation, places release {RELEASE}", "pages": ds_rows})
    print("dataset rows", len(ds_rows["campus"]), "campuses", len(ds_rows["venue"]), "venues", file=sys.stderr)



# City directory for the embeddable map (/embed): the 50 places closest to
# each city's center point, within a mile, in the campus directory's row
# format. Campuses and venues already have theirs (campus-places, near-places).
if want("city-places"):
    city_dir = {}
    for c in cities:
        found = near(c["lat"], c["lng"], 1.0)
        seen, rows = set(), []
        for d, p in sorted(found, key=lambda x: (round(x[0], 3), x[1]["n"])):
            key = (norm(p["n"]), norm(p["st"]))
            if key in seen:
                continue
            seen.add(key)
            name = STORE_NO.sub("", p["n"]).strip() or p["n"]
            rows.append([name, p["lab"] or "", p["st"], p["loc"], p["reg"], p["zip"], p["lat"], p["lng"],
                         round(d, 2), p["g"] or "", 1 if p["chain"] or name != p["n"] else 0])
            if len(rows) >= DIRECTORY_MAX:
                break
        city_dir[c["s"]] = {"r": 1.0, "n": len(found), "rows": rows}
    write("city-places", {"source": f"Overture Maps Foundation, places release {RELEASE}", "max": DIRECTORY_MAX,
                          "pages": city_dir})


# Campus art for the share cards (make-cards.js): every place within 1.5
# miles of each campus, as flat [x, y, x, y, ...] offsets east and north in
# hundredths of a mile. Drawn as glowing dots, the places trace the streets
# around a campus, which no other school shares. Capped at the 1,500 closest.
ART_R, ART_MAX = 1.5, 1500
if want("campus-art"):
    art = {}
    for c in campuses:
        cosl = math.cos(math.radians(c["lat"]))
        pts = sorted(near(c["lat"], c["lng"], ART_R), key=lambda x: x[0])[:ART_MAX]
        flat = []
        for d, p in pts:
            flat += [round((p["lng"] - c["lng"]) * 69.17 * cosl * 100), round((p["lat"] - c["lat"]) * 69.0 * 100)]
        art[c["s"]] = flat
    write("campus-art", {"source": f"Overture Maps Foundation, places release {RELEASE}", "r": ART_R, "unit": 0.01, "pages": art})


# ---------------------------------------------------------------------------
# Candidates for scripts/places/travel-times.py, which measures the real walk
# and drive to each and builds data/places.json and data/around.json from them.
# Every place within 3.4 miles of a page's point, as far as the roads around it
# are timed, so "within a 10-minute drive" counts them all; out to twelve miles
# until there are forty. (Until Dec 28, 2026 the circle stopped at a mile and a
# half once it held forty, or at 900 places, and those counts came out low.)
# ---------------------------------------------------------------------------
if os.environ.get("AROUND_RAW"):
    import pickle
    around, used = {}, {}
    key_of = {id(p): (norm(p["n"]), norm(p["st"])) for p in places}
    def candidates(lat, lng, city=None):
        for r in (3.4, 5.0, 8.0, 12.0):
            found = near(lat, lng, r)
            # a city's page lists that city's own places, so two neighbours never print one list
            if city and len(city_own[city["s"]]) >= 30:
                found = [(d, p) for d, p in found if in_city(p, city)]
            if len(found) >= 40 and (r > 3.4 or sum(1 for d, _ in found if d <= 2.2) >= 45):
                break
        seen, out = set(), []
        for d, p in sorted(found, key=lambda x: (round(x[0], 3), x[1]["n"])):
            key = key_of[id(p)]
            if key not in seen:
                seen.add(key)
                out.append((d, p))
        return out
    pages = [("campus/" + c["s"], c) for c in campuses] + [("eat/" + c["s"], c) for c in cities] + [("near/" + v["s"], v) for v in VENUES]
    for key, c in pages:
        got = candidates(c["lat"], c["lng"], c if key.startswith("eat/") else None)
        for d, p in got:
            used.setdefault(id(p), (len(used), p))
        around[key] = {"lat": c["lat"], "lng": c["lng"], "k": c.get("k", key.split("/")[0]),
                       "c": [(used[id(p)][0], round(d, 3)) for d, p in got]}
    # A region page (/eat/oyster-bay-ny, data/regions.json) covers its towns by ZIP code, each measured from its own train
    # station or main corner; travel-times.py writes them to data/region-places.json.
    for rg in load("regions.json"):
        for a in rg["areas"]:
            zips, seen, got = set(a["zips"]), set(), []
            for d, p in sorted(((miles(a["lat"], a["lng"], p["lat"], p["lng"]), p) for p in places
                                if p["zip"][:5] in zips and p["reg"].upper() == rg["r"]), key=lambda x: (round(x[0], 3), x[1]["n"])):
                key = (norm(p["n"]), norm(p["st"]))
                if d <= 8 and key not in seen:
                    seen.add(key)
                    used.setdefault(id(p), (len(used), p))
                    got.append((used[id(p)][0], round(d, 3)))
            around[f"area/{rg['s']}/{a['s']}"] = {"lat": a["lat"], "lng": a["lng"], "k": "area", "c": got}
    rows = [dict(p, n=STORE_NO.sub("", p["n"]).strip() or p["n"]) for _, p in sorted(used.values(), key=lambda x: x[0])]
    # Whole-city counts for the city pages and the city rankings: every verified place with the city in its address.
    own = {s_: [(p["lab"], p["chain"], p["hrs"], p["cat"], p["tax"], p["zip"], p["lat"], p["lng"], p["st"], p["n"], p["ver"]) for p in ps]
           for s_, ps in city_own.items()}
    with open(os.environ["AROUND_RAW"], "wb") as f:
        # "rest": the places near none of the pages, for the national counts (scripts/places/dish-stats.py)
        pickle.dump({"release": RELEASE, "places": rows, "rest": [p for p in places if id(p) not in used], "pages": around, "own": own, "lab_guide": lab_guide}, f)
    print("around: pages", len(around), "places", len(rows), "pairs", sum(len(v["c"]) for v in around.values()), file=sys.stderr)
