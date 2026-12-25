"""Build scripts/data/nearby-places.json: 3-5 real, open restaurants near every
campus and city page, from the Overture Maps places dataset (open data,
CDLA-Permissive-2.0, read anonymously from s3://overturemaps-us-west-2).

Run occasionally to refresh the lists, not on every build; the build only
reads the JSON and never touches the network.

  python3 -m venv /tmp/ov && /tmp/ov/bin/pip install pyarrow
  /tmp/ov/bin/python scripts/fetch-nearby-places.py

The first step downloads about 1.7M US food places (~180 MB) into /tmp and
is skipped if that file is already there. Bump RELEASE to the newest folder
under release/ when refreshing; Overture keeps only the last two or so. Each
file records its release in "source", and the pages print that month.

  --only campus-cuisine,near-places   writes just those files, leaving the rest
  --add-only nearby-places,campus-places,food-scene
                                      keeps every page already in those files
                                      as it is and adds only pages they lack
                                      (new campuses), each noted in "rel" with
                                      its release, so its page quotes its month

nearby-places, campus-places and food-scene were last built from release
2026-09-23.1, which Overture no longer serves; rewriting them (a run with no
--only) moves every campus and city page onto the newer data at once.

Also writes scripts/data/campus-places.json (every place within a campus
page's radius, closest first), scripts/data/food-scene.json (per-page food scene, per-guide
rankings), scripts/data/campus-cuisine.json (the campus x cuisine pages;
batch size and the minimum-listings gate are in data/niche-config.json) and
scripts/data/near-places.json (the stadium, arena, airport and hospital pages
listed in data/near-points.json).
"""
import html, json, math, os, re, sys, time
from collections import Counter, defaultdict

RELEASE = os.environ.get("OVERTURE_RELEASE", "2026-11-18.0")
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = "/tmp/overture-us-food.parquet"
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
        with open(path) as f:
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
    with open(path, "w") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)


def extract():
    import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    base = f"overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/"
    d = ds.dataset(base, filesystem=s3, format="parquet")
    F = pc.field
    flt = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72)
           & F("basic_category").isin(["restaurant", "casual_eatery", "fast_food_restaurant", "cafe"])
           & (F("confidence") >= 0.5))
    cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
            "status": F("operating_status"), "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"),
            "brand": F("brand", "names", "primary"), "addr": F("addresses"), "web": F("websites")}
    w, n, t = None, 0, time.time()
    for b in d.to_batches(columns=cols, filter=flt, batch_size=200000, fragment_readahead=2, batch_readahead=4):
        if b.num_rows == 0:
            continue
        if w is None:
            w = pq.ParquetWriter(CACHE + ".part", b.schema)
        w.write_batch(b)
        n += b.num_rows
        print(f"{n} rows {time.time() - t:.0f}s", file=sys.stderr, flush=True)
    w.close()
    os.replace(CACHE + ".part", CACHE)


if not os.path.exists(CACHE):
    extract()

import pyarrow.parquet as pq

def load(name):
    with open(os.path.join(REPO, "scripts", "data", name)) as f:
        rows = json.load(f)
    if name.startswith("campuses"):
        # Same overrides as scripts/lib/campuses.js: where IPEDS has an office, not a campus.
        with open(os.path.join(REPO, "scripts", "data", "campus-locations.json")) as f:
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
    r"(?i)\b(closed|permanently|ghost kitchen|test|wholesale|distribut\w*|bakeries|warehouse|supply|"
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
    # Snack and chocolate plants filed as bakeries (Dec 15, 2026: Kansas City, Augusta, Hershey).
    "Kellogs Snacks", "Kellogg's Snacks", "West Hershey Plant",
]}

def fix_case(name):
    """What str.title() and some sources get wrong: "Kia'S Eats", "Joey's Bbq",
    "China Bistro Ii". The stored data files were put through this too (Dec 2026)."""
    name = re.sub(r"(?<=[A-Za-z][a-z])(['’])S\b", r"\1s", name)
    name = re.sub(r"\bBbq\b", "BBQ", name)
    name = re.sub(r"\bIii\b", "III", name)
    return re.sub(r"\bIi\b", "II", name)

# The website a listing gives, as its domain ("dennys.com"), leaving out the
# pages many unrelated restaurants share: social, ordering and menu sites.
PLATFORM = re.compile(r"(facebook|instagram|toasttab|square\.site|squareup|beyondmenu|chinesemenu|menufy|order\.online|"
                      r"doordash|ubereats|grubhub|yelp|google|wixsite|business\.site|menupix|allmenus|clover|chownow|"
                      r"popmenu|spoton|linktr|tripadvisor|seamless|slicelife|hungerrush|zmenu|olo\.com|weebly|wordpress|"
                      r"godaddysites|eatstreet|foodbooking|gloria|restaurantji|bit\.ly|tiktok|twitter|x\.com|youtube|"
                      r"ordering|order\.|online-?order|menu)", re.I)
def site_domain(urls):
    for u in urls or ():
        h = re.sub(r"^https?://", "", (u or "").strip().lower()).split("/")[0].split("?")[0]
        h = re.sub(r"^www\d?\.", "", h)
        d = ".".join(h.split(".")[-2:])
        if "." in d and not PLATFORM.search(d):
            return d
    return ""

def clean(r):
    if r["status"] == "permanently_closed" or r["status"] == "temporarily_closed":
        return None
    if r["status"] is None and r["conf"] < 0.85:
        return None
    if r["conf"] < 0.7:
        return None
    name = (r["name"] or "").strip()
    if not (2 <= len(name) <= 60) or BAD_NAME.search(name) or name.lower() in NOT_PLACES:
        return None
    if CATERING_ONLY.search(name) and not FOODISH.search(name):
        return None
    if HALL.search(name) and not DINING.search(name):
        return None
    if PROFESSIONAL.search(name) and not FOODISH.search(name):
        return None
    name = html.unescape(name)   # "Bellevue Restaurant &amp; Pub"
    if name.isupper() and len(name) > 4:
        name = name.title()
    name = fix_case(name)
    # "I'm donut ?", "Caribou Club , L Td", "T&Z Snack Shack .": a space before
    # punctuation, and a full stop after a word. "Dickey's Barbecue Pit
    # (Riverside, CA": a bracket the source never closed.
    name = re.sub(r"\s+([,.!?:;])", r"\1", name)
    name = re.sub(r"(?<=[A-Za-z]{4})\.$", "", re.sub(r"\s*\([^)]*$", "", name)).strip(" ,")
    if len(name) < 2:
        return None
    a = next((a for a in (r["addr"] or []) if a and a.get("freeform")), None)
    if not a or a.get("country") not in ("US", "PR"):
        return None
    if re.search(r"(?i)\b(apartment|apt)\b", a["freeform"]):
        return None  # a home address: a home business or a bad record, not somewhere to eat
    if not re.match(r"^\d", a["freeform"].strip()):
        return None  # no street number: a mall, a campus building or a bad record, not a findable door
    # "75 9th Avenue(at W 15th St": a cross-street note, cut off in the source. The door is the part before it.
    street = re.sub(r"\s*\((?:at|near|between|corner)\b[^)]*\)?", "", html.unescape(a["freeform"]).strip(), flags=re.I)
    street = re.sub(r"\s*\([^)]*$", "", street).strip(" ,")
    # "64 W Mercury St 64 W Mercury St": the same street line given twice.
    street = re.sub(r"^(.+?)\s+\1$", r"\1", street, flags=re.I)
    # "1000 Palisades Center Dr W , Fc-09" and "1199 N Washington Blvd 301)".
    street = re.sub(r"\s+([,.])", r"\1", street)
    if street.count(")") > street.count("("):
        street = street.replace(")", "")
    return {
        "n": name, "lat": round(r["y"], 5), "lng": round(r["x"], 5),
        "cat": r["cat"], "tax": r["tax"] or "", "brand": bool(r["brand"]),
        "conf": r["conf"], "st": street, "loc": (a.get("locality") or "").strip(),
        "reg": re.sub(r"^[A-Z]{2}-", "", (a.get("region") or "").strip()), "zip": (a.get("postcode") or "")[:5],
        "web": bool(r["web"]), "bk": re.sub(r"[^a-z0-9]", "", (r["brand"] or "").lower()), "dom": site_domain(r["web"]),
        "url": next((w.strip() for w in (r["web"] or []) if w and w.strip()), None),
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
def pinned_right(p):
    c = centre.get(p["zip"])
    if not c:
        return True
    return abs(c[0] - p["lat"]) * 69 < 4 and abs(c[1] - p["lng"]) * 69 * math.cos(math.radians(c[0])) < 4
# And whose town disagrees with the town most places in that ZIP give.
town = {z: Counter(q["loc"].lower() for q in ps if q["loc"]) for z, ps in by_zip.items()}
def town_agrees(p):
    t = town.get(p["zip"])
    if not t or not p["loc"] or sum(t.values()) < 5:
        return True
    return t[p["loc"].lower()] / sum(t.values()) >= 0.05
places = [p for p in places if pinned_right(p) and town_agrees(p)]
print("after ZIP check", len(places), file=sys.stderr)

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
        "northeast": "ne", "northwest": "nw", "southeast": "se", "southwest": "sw"}
ROAD = {"route": "rt", "rte": "rt", "rt": "rt"}   # "251 Route 7 S" and "251 Rte 7 S"
def street_key(addr):
    a = re.sub(r"^\s*\d+[a-z]?(?:-\d+)?\s+", "", street_line(addr))
    words = [ROAD.get(w, w) for w in re.sub(r"[^a-z0-9 ]", " ", a).split() if w not in DIRS and w not in (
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
    city_points.setdefault((int(c["lat"] * 10), int(c["lng"] * 10)), []).append((c["lat"], c["lng"]))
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
def house(addr):
    m = re.match(r"^\s*(\d+)", addr)
    return m.group(1) if m else ""
# A name without an aside in brackets: "F.A.R.M. (Feed All Regardless of
# Means) Cafe" and "F.a.r.m. Cafe" are both "farmcafe".
def bare(n):
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\([^)]*\)", " ", n.lower()))
def names_match(a, b):
    na, nb = bare(a["n"]), bare(b["n"])
    if not na or not nb:
        return False
    return na == nb or (min(len(na), len(nb)) >= 6 and (na.startswith(nb) or nb.startswith(na)))
# The same street address: one ZIP, one house number, and one street, where
# "College Street Trivette Hall" counts as "College St" with a building added.
def same_address(a, b):
    h = house(a["st"])
    if not h or h != house(b["st"]) or not a["zip"] or a["zip"] != b["zip"]:
        return False
    da, db = directions(a["st"]), directions(b["st"])
    if da and db and da != db:
        return False
    ka, kb = street_key(a["st"]), street_key(b["st"])
    return bool(ka and kb) and (ka == kb or ka.startswith(kb + " ") or kb.startswith(ka + " "))
def same_place(a, b):
    if abs(a["lat"] - b["lat"]) > 0.0015 or abs(a["lng"] - b["lng"]) > 0.002:
        return False
    if miles(a["lat"], a["lng"], b["lat"], b["lng"]) > 0.065:
        return False
    if names_match(a, b):
        return True
    if house(a["st"]) and house(a["st"]) == house(b["st"]) and street_key(a["st"]) == street_key(b["st"]):
        wa, wb = name_words(a["n"]), name_words(b["n"])
        if wa and wb and len(wa & wb) / len(wa | wb) >= 0.5:
            return True
    return False
def miles(a_lat, a_lng, b_lat, b_lng):
    r = 3958.8
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = p2 - p1, math.radians(b_lng - a_lng)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))
fine = defaultdict(list)
kept, merged = [], 0
for p in sorted(places, key=lambda q: (-q["conf"], -len(q["tax"] or ""), q["n"])):
    cell = (int(p["lat"] * 1000), int(p["lng"] * 1000))
    twin = None
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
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
    return bool(la) and la == lb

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
# Not in a big building, though: an airport, a mall or a food hall holds ten or
# more listings at one street address, and there two counters of one name
# far apart are two counters (Ethel M Chocolates has shops in more than one
# Las Vegas concourse, all at 5757 Wayne Newton Blvd).
tenants = Counter((p["zip"], house(p["st"]), street_key(p["st"])) for p in places)
by_address, kept, merged = defaultdict(list), [], 0
for p in places:   # still surest first
    key = (p["zip"], house(p["st"]))
    twin = None
    if key[0] and key[1] and tenants[(p["zip"], house(p["st"]), street_key(p["st"]))] < 10:
        for q in by_address[key]:
            if tenants[(q["zip"], house(q["st"]), street_key(q["st"]))] >= 10:
                continue
            if same_address(p, q) and same_name_here(p, q):
                d = miles(p["lat"], p["lng"], q["lat"], q["lng"])
                if d <= 0.5 or (d <= 3 and directions(p["st"]) == directions(q["st"])):
                    twin = q
                    break
    if twin:
        merged += 1
        if not twin["tax"] and p["tax"]:
            twin["tax"] = p["tax"]
        twin["brand"] = twin["brand"] or p["brand"]
        twin["bk"], twin["dom"] = twin["bk"] or p["bk"], twin["dom"] or p["dom"]
        continue
    by_address[key].append(p)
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
def norm(n):
    return re.sub(r"[^a-z0-9]", "", n.lower())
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
for p in places:
    p["chain"] = any(key_count[k] >= 15 and not shared_name(k) for k in chain_keys(p)) or p["dom"] in chain_site
print("chains", sum(1 for p in places if p["chain"]), "of", len(places), "; shared names not counted as chains:",
      sum(1 for k, c in key_count.items() if c >= 15 and shared_name(k)), file=sys.stderr)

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
    "tapas_bar": "tapas", "middle_eastern_restaurant": "mezze", "soul_food": "soul-food", "ramen_restaurant": "ramen",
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
    "Theme": None, "Comfort Food": "Comfort food", "Health Food": "Health food", "Pop Up": None,
    "Latin American": "Latin American", "Pan Asian": "Pan-Asian", "Middle Eastern": "Middle Eastern",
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
    "pancake_house": "pancake houses", "tapas_bar": "tapas bars", "soul_food": "soul food restaurants",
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
    "falafel_restaurant": "falafel shops", "poke_restaurant": "poké shops", "ramen_restaurant": "ramen shops",
    "sushi_restaurant": "sushi restaurants", "soup_restaurant": "soup restaurants",
    "vietnamese_restaurant": "pho and Vietnamese noodle-soup shops",
    "cheesesteak_restaurant": "cheesesteak shops", "vegetarian_restaurant": "vegetarian restaurants",
    "vegan_restaurant": "vegan restaurants", "gluten_free_restaurant": "gluten-free restaurants",
    "kosher_restaurant": "kosher restaurants", "halal_restaurant": "halal restaurants",
    "american_restaurant": "American restaurants", "seafood_restaurant": "seafood restaurants",
    "mexican_restaurant": "Mexican restaurants", "comfort_food_restaurant": "comfort food restaurants",
    "health_food_restaurant": "health food restaurants", "buffet_restaurant": "buffets",
}

def kind(tax):
    if tax in KIND_FIX:
        return KIND_FIX[tax]
    words = tax.replace("_restaurant", "").split("_")
    return " ".join(w.capitalize() for w in words) + " restaurants"

for p in places:
    p["g"] = guide_of(p)
    p["lab"] = scene_label(p)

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
            out.append(w if not w.isupper() or len(w) <= 3 else w.capitalize())
    st = " ".join(out)
    return st if 3 <= len(st) <= 40 and not re.search(r"\d{3,}", st.split()[0]) else None

# East and Southeast Asian kitchens, for /food/asian-food and the line on each
# campus and city page that points to it. South Asian is its own guide set.
ASIAN = {"chinese_restaurant", "japanese_restaurant", "korean_restaurant", "thai_restaurant", "vietnamese_restaurant",
         "asian_restaurant", "asian_fusion_restaurant", "pan_asian_restaurant", "sushi_restaurant", "ramen_restaurant",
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
def in_city(p, c):
    return p["loc"].lower() == c["c"].lower() and p["reg"].upper() == c["r"]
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
    ps = [p for d, p in near(c["lat"], c["lng"], 12.0) if in_city(p, c)]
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
GUIDE_SET = {"soup": ["soup_restaurant", "ramen_restaurant", "vietnamese_restaurant"],
             "asian-food": sorted(ASIAN)}
# How a guide names what it counts, where one type's label would not do.
GUIDE_KINDS = {"asian-food": ["Chinese, Japanese, Korean, Thai, Vietnamese and other East and Southeast Asian restaurants"]}
# Within those types, the places that are actually about the soup. A
# Vietnamese grill or banh mi shop is not a pho house.
SOUP_NAME = re.compile(r"(?i)\b(pho|phở|bun bo|bún|hu tieu|hủ tiếu|noodle|soup|ramen|udon|menudo|pozole|caldo)")
def soup_match(p):
    return p["tax"] in ("soup_restaurant", "ramen_restaurant") or (p["tax"] == "vietnamese_restaurant" and SOUP_NAME.search(p["n"]))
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

with open(os.path.join(REPO, "scripts", "data", "niche-config.json")) as f:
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
    with open(os.path.join(REPO, path)) as f:
        return re.findall(pattern, f.read())

focus = read_js_slugs("scripts/data/search-focus.js", r'"/campus/([a-z0-9-]+)"')

with open(os.path.join(REPO, "scripts", "make-campus-pages.js")) as f:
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
    # The closest place of all is always on the list, chain or not (Dec 25,
    # 2026). With LIST_MAX or more local places within a mile the list used to
    # be locals only, so a chain closer than every one of them was left off
    # and a page saying "the closest is ..." could be wrong. It takes the place
    # of the farthest local; the counts above are of every place either way.
    if ps and norm(ps[0][1]["n"]) not in seen:
        seen.discard(norm(shown[-1][1]["n"]))
        seen.add(norm(ps[0][1]["n"]))
        shown[-1] = ps[0]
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
    with open(CC_FILE) as f:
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
with open(os.path.join(REPO, "scripts", "data", "near-points.json")) as f:
    VENUES = json.load(f)
venue_pages = {}
for v in VENUES:
    air = v["k"] == "airport"
    # A national park or outdoor sight is measured like a theme park: from its visitor center, often far out.
    # So is a race track, from its middle: a speedway's infield and grandstands fill the first half mile.
    split_at = {"airport": 1.0, "themepark": 0.5, "natpark": 0.5, "racetrack": 0.5}.get(v["k"])
    radii, walk = {"airport": ((3.0, 5.0, 8.0), 1.0), "themepark": ((1.0, 3.0, 5.0, 8.0), 1.0),
                   "natpark": ((1.0, 3.0, 5.0, 8.0), 1.0), "racetrack": ((1.0, 3.0, 5.0, 8.0), 1.0)}.get(
        v["k"], ((1.0, 2.0, 4.0), 0.5))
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
with open(os.path.join(REPO, "scripts", "data", "revive.json")) as f:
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
# campus and per venue, every count from the same listings and the same near()
# as the pages, so a row agrees with its page. The same fixed distances for
# every row (a quarter mile, half a mile, one mile, three miles, straight line
# from the point the page measures from), so rows can be compared and ranked.
# Write it alone with: --only dataset
# ---------------------------------------------------------------------------
def dataset_row(lat, lng):
    ps = near(lat, lng, 3.0)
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


# Campus facts for the share cards (make-cards.js): within a mile of each
# campus, how many places of each food type, how many are independents, and
# the closest place. make-cards compares campuses against each other to find
# what is unusual about each one.
if want("campus-facts"):
    facts = {}
    for c in campuses:
        found = near(c["lat"], c["lng"], 1.0)
        seen, kinds, indep, total, close = set(), Counter(), 0, 0, None
        for d, pl in sorted(found, key=lambda x: x[0]):
            key = (norm(pl["n"]), norm(pl["st"]))
            if key in seen:
                continue
            seen.add(key)
            total += 1
            if pl["lab"]:
                kinds[pl["lab"]] += 1
            if not pl["chain"]:
                indep += 1
                if close is None:
                    close = [STORE_NO.sub("", pl["n"]).strip() or pl["n"], round(d, 2)]
        facts[c["s"]] = {"n": total, "ind": indep, "k": dict(kinds), "close": close}
    write("campus-facts", {"source": f"Overture Maps Foundation, places release {RELEASE}", "r": 1.0, "pages": facts})

# Restaurant websites within a mile of each campus, for the weekly deals check
# (scripts/deals/crawl.py). One entry per website, so a local chain with three
# spots near campus is fetched once. Left out: sites shared by spots near more
# than 15 campuses (national chains run national promos, not local ones), and
# social, ordering, delivery and review pages, which are not the place's own site.
if want("deal-sources"):
    from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
    NOT_OWN_SITE = re.compile(r"(^|\.)(facebook|fb|instagram|twitter|x|tiktok|youtube|yelp|google|goo\.gl|g\.page|maps\.app|"
                              r"doordash|ubereats|grubhub|postmates|seamless|slicelife|toasttab|clover|chownow|menufy|"
                              r"beyondmenu|allmenus|menupages|zmenu|tripadvisor|opentable|resy|yellowpages|foursquare|"
                              r"linktr|bit|tinyurl|order\.online|orderonline|square\.online|business\.site|"
                              r"wikipedia|apple|bing|mapquest|nextdoor|groupon|"
                              r"aidaform|jotform|typeform|wufoo|formstack|cognitoforms|surveymonkey|forms\.gle)\.", re.I)
    TRACKING = re.compile(r"(?i)^(utm_\w+|fbclid|gclid|gbraid|wbraid|msclkid|yclid|y_source|mc_cid|mc_eid|_hs\w+)$")
    PRIVATE = re.compile(r"(?i)token|key|auth|session|sid|sig|secret|passw|jwt|code|access|login")

    def public_url(u):
        """The address without ad tracking; a link carrying a token or key becomes the site's front page."""
        p = urlsplit(u)
        q = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True) if not TRACKING.match(k)]
        if any(PRIVATE.search(k) or v.startswith("eyJ") or len(v) > 40 for k, v in q):
            return urlunsplit((p.scheme.lower(), p.netloc.lower(), "/", "", ""))
        return urlunsplit((p.scheme.lower(), p.netloc.lower(), p.path or "/", urlencode(q), ""))

    sites = {}
    for c in campuses:
        for d, pl in near(c["lat"], c["lng"], 1.0):
            u = pl.get("url")
            if not u:
                continue
            if not re.match(r"(?i)^https?://", u):
                u = "http://" + u
            try:
                u = public_url(u)
                host = (urlsplit(u).hostname or "").lower()
            except ValueError:
                continue
            host = re.sub(r"^www\d?\.", "", host)
            if not re.match(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$", host) \
                    or NOT_OWN_SITE.search(host + "."):
                continue
            site = sites.setdefault(host, {"url": u, "names": Counter(), "campuses": set()})
            site["names"][pl["n"]] += 1
            site["campuses"].add(c["s"])
    slugs = sorted({c for v in sites.values() for c in v["campuses"]})
    at = {c: i for i, c in enumerate(slugs)}
    rows = sorted([host, v["url"], v["names"].most_common(1)[0][0], sorted(at[c] for c in v["campuses"])]
                  for host, v in sites.items() if len(v["campuses"]) <= 15)
    print("deal sources", len(rows), "of", len(sites), "sites", file=sys.stderr)
    # sites: [domain, url, name, [indexes into campuses]]
    write("deal-sources", {"source": f"Overture Maps Foundation, places release {RELEASE}", "r": 1.0,
                           "campuses": slugs, "sites": rows})
