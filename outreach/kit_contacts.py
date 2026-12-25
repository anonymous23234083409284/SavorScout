"""Published contact emails for the restaurants the site lists, for the
restaurant kit emails (outreach/PIPELINE.md, "Restaurant kits").

Matches every independent place listed on a campus page or a campus x cuisine
page to the Overture place it came from (same release, same name, same spot)
and keeps the email address the business itself published there, if any. An
address is never guessed or built from a website.

    python3 outreach/kit_contacts.py

Reads /tmp/overture-us-food.parquet (made by scripts/fetch-nearby-places.py)
and /tmp/overture-us-food-contacts.parquet (the same places' emails and social
links; fetched here when missing, about two minutes, anonymous S3 read).

Writes outreach/kit-contacts.local.jsonl, one line per place:
    {"k": "<name>|<lat>|<lng>", "e": "<address>", "fb": 1}
    {"k": "<name>|<lat>|<lng>", "d": 1}        (campus dining: never a kit)

Overture's published emails are not all the restaurant's own (Dec 25 check of
the first 2,257 kits: a TV station's address on two restaurants 1,700 miles
apart, a namesake's in another state, a campus dining contractor's). So an
address is kept only with evidence that it is this restaurant's:
  - no place over 25 miles away also publishes it, unless every such place has
    the same name (one business with several locations), and no nearby place
    with another name does, unless its domain is this one's own website's;
  - a domain of its own shares at least five characters in a row with the
    restaurant's name (a hotel's, a club's or a landlord's does not);
  - and its domain is the restaurant's own website's (or the same name under
    another ending, or a longer, more specific one: see site_like), or it is a
    personal mailbox (Gmail and the like), or the restaurant has no website of
    its own and the domain closely matches its name (3giovani / Tre Giovani:
    yes; genesysgroup / Gene's: no).
A place whose website or address belongs to a college (.edu) or a campus
dining contractor is campus dining: it gets no kit, and no kit claims to be
closer than it. A place whose address is shared with a same-name place over
25 miles away ("m": 1) has more than one location, or a namesake whose
address it may be: it gets no kit either. Nor does an address at a hotel
chain's domain (a chain hotel's restaurant).
That file is gitignored (outreach/*.local.jsonl) and never committed. What is
committed (scripts/data/kits.json) holds no addresses.
"""
import json
import math
import os
import re
import sys
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(REPO, "scripts", "data")
BASE = "/tmp/overture-us-food.parquet"
CONTACTS = "/tmp/overture-us-food-contacts.parquet"
OUT = os.path.join(REPO, "outreach", "kit-contacts.local.jsonl")
RELEASE = os.environ.get("OVERTURE_RELEASE", "2026-11-18.0")

# Addresses that belong to an ordering, website or listing platform, or that no
# one reads, rather than to the restaurant.
NOT_THEIRS = re.compile(
    r"(^|\.)(example\.(com|org)|domain\.com|email\.com|sentry\.io|wixpress\.com|wix\.com|squarespace\.com|"
    r"godaddy\.com|toasttab\.com|doordash\.com|ubereats\.com|uber\.com|grubhub\.com|seamless\.com|chownow\.com|"
    r"square\.site|squareup\.com|clover\.com|yelp\.com|facebook\.com|fb\.com|google\.com|menufy\.com|olo\.com|"
    r"spoton\.com|popmenu\.com|slicelife\.com|beyondmenu\.com|ezcater\.com|bentobox\.com|getbento\.com|"
    r"owner\.com|menupages\.com|allmenus\.com|postmates\.com|hungerrush\.com|revelsystems\.com|lightspeedhq\.com|"
    r"opentable\.com|resy\.com|tock\.com|sevenrooms\.com|gloriafood\.com|orderonline\.com|weebly\.com|"
    r"wordpress\.com|mailchimp\.com|constantcontact\.com|chamberofcommerce\.com|hub\.biz|"
    r"radisson\.com|hilton\.com|marriott\.com|hyatt\.com|ihg\.com|wyndham\.com|wyndhamhotels\.com|choicehotels\.com|"
    r"bestwestern\.com|accor\.com|sonesta\.com|omnihotels\.com|loewshotels\.com|fairmont\.com|kimptonhotels\.com)$", re.I)
NOBODY = re.compile(r"^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|abuse|privacy|legal|test|admin@admin)", re.I)
SHAPE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
# Personal mailboxes: the domain says nothing about whose they are.
WEBMAIL = re.compile(
    r"^(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|aol|icloud|me|mac|comcast|att|sbcglobal|"
    r"verizon|bellsouth|cox|charter|earthlink|protonmail|proton|gmx|mail|zoho|yandex|optonline|frontier|windstream|"
    r"centurylink|juno|netzero|embarqmail|suddenlink|mediacombb|twc|roadrunner|tds|aim|inbox|fastmail|hey|pm)\.", re.I)
# Website hosts that are a platform's, not the restaurant's own domain.
PLATFORM = re.compile(
    r"(^|\.)(toast\.site|toasttab\.com|square\.site|squareup\.com|wixsite\.com|wix\.com|business\.site|godaddysites\.com|"
    r"squarespace\.com|weebly\.com|wordpress\.com|facebook\.com|instagram\.com|linktr\.ee|yelp\.com|order\.online|"
    r"chownow\.com|menufy\.com|clover\.com|google\.com|doordash\.com|ubereats\.com|grubhub\.com|slicelife\.com|"
    r"beyondmenu\.com|popmenu\.com|spoton\.com|olo\.com|bentobox\.com|getbento\.com|owner\.com|tripadvisor\.com|"
    r"opentable\.com|resy\.com|tock\.com|foursquare\.com|mapquest\.com|restaurantji\.com|allmenus\.com|menupages\.com|"
    r"singleplatform\.com|ueni\.com|ueniweb\.com|carrd\.co|myshopify\.com|blogspot\.com|tumblr\.com|twitter\.com|x\.com|"
    r"tiktok\.com|youtube\.com|hub\.biz|mystrikingly\.com|strikingly\.com|jimdosite\.com|site123\.me|webs\.com|"
    r"yolasite\.com|gloriafood\.com|hungerrush\.com|menusifu\.com|chinesemenuonline\.com|orderspoon\.com|"
    r"ordersave\.com|craverapp\.com|thanx\.com|appfront\.app|bit\.ly|goo\.gl|linkin\.bio)$", re.I)
# Colleges and campus dining contractors, and campus-run operators found in review
# (flyerenterprises: the University of Dayton's student-run businesses).
DINING = re.compile(
    r"(^|\.)(aramark\.com|aramarkcafe\.com|campusdish\.com|sodexo\.com|sodexousa\.com|sodexomyway\.com|compass-usa\.com|"
    r"compassgroupusa\.com|chartwells\.com|dineoncampus\.com|cafebonappetit\.com|bamco\.com|avifoodsystems\.com|"
    r"avifresh\.com|thompsonhospitality\.com|metzculinary\.com|parkhurstdining\.com|lancerhospitality\.com|taher\.com|"
    r"whitsons\.com|creativedining\.com|pioneercollegecaterers\.com|nutrislice\.com|flyerenterprises\.com|sistersofihm\.org|"
    r"saintlouishawaii\.org|[a-z0-9-]+\.edu|[a-z0-9-]+\.k12\.[a-z]{2}\.us)$", re.I)
# Words in many restaurant names, too common to show a domain is this one's.
GENERIC = set("""the and of at on in by co inc llc restaurant restaurants cafe caffe coffee tea pizza pizzeria pasta grill
grille bar pub tavern kitchen house express deli bakery bistro eatery food foods mexican chinese thai japanese korean
indian italian sushi ramen burger burgers bbq barbecue taqueria tacos taco cantina subs sub sandwich sandwiches shop
diner cuisine fresh new original famous best place spot street ave avenue truck one two three noodle noodles wings
chicken steak steakhouse seafood fish""".split())
FAR_MI = 25


def fetch_contacts():
    import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
    d = ds.dataset(f"overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/", filesystem=s3, format="parquet")
    F = pc.field
    flt = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72)
           & F("basic_category").isin(["restaurant", "casual_eatery", "fast_food_restaurant", "cafe"])
           & (F("confidence") >= 0.5))
    w, t = None, time.time()
    for b in d.to_batches(columns={"id": F("id"), "emails": F("emails"), "socials": F("socials")}, filter=flt,
                          batch_size=200000, fragment_readahead=2, batch_readahead=4):
        if b.num_rows:
            w = w or pq.ParquetWriter(CONTACTS + ".part", b.schema)
            w.write_batch(b)
    w.close()
    os.replace(CONTACTS + ".part", CONTACTS)
    print(f"contacts fetched in {time.time() - t:.0f}s", file=sys.stderr)


def norm(n):
    return re.sub(r"\W+", "", (n or "").lower())


def host(u):
    h = re.sub(r"^[a-z]+://", "", (u or "").strip().lower()).split("/")[0].split(":")[0]
    return re.sub(r"^www\.", "", h)


def reg(h):
    return ".".join(h.split(".")[-2:])


def miles(y1, x1, y2, x2):
    p = math.pi / 180
    h = math.sin((y2 - y1) * p / 2) ** 2 + math.cos(y1 * p) * math.cos(y2 * p) * math.sin((x2 - x1) * p / 2) ** 2
    return 7917.5 * math.asin(math.sqrt(h))


def letters(s):
    return re.sub(r"[^a-z]", "", (s or "").lower())


def lcs(a, b):
    """Length of the longest common substring."""
    best, run = 0, [0] * (len(b) + 1)
    for x in a:
        prev = 0
        for j, y in enumerate(b, 1):
            cur = run[j]
            run[j] = prev + 1 if x == y else 0
            best = max(best, run[j])
            prev = cur
    return best


def name_like(label, name):
    """Does a domain's label closely match the restaurant's name?
    bellabluny / Bella Blu, 3giovani / Tre Giovani, ricekitchenmsu / Rice Kitchen: yes.
    genesysgroup / Gene's Restaurant, dragondoodz / Dragon Hero DC, wsls / El Rodeo: no."""
    lab, full = letters(label), letters(name)
    words = re.findall(r"[a-z]+", (name or "").lower().replace("'", "").replace("\u2019", ""))
    core = "".join(w for w in words if w not in GENERIC)
    if len(lab) < 4 or len(full) < 4:
        return False
    if full in lab or (len(lab) >= 6 and lab in full):
        return True
    return len(core) >= 4 and lcs(lab, core) >= max(6, 0.6 * len(core))


def site_like(dom, own):
    """The address's domain is the restaurant's own website's: the same domain, the
    same name under another ending (sakispizza.net / sakispizza.com), or a longer,
    more specific one (ricekitchenmsu.com / ricekitchen.com). A shorter, more
    generic one is not (houseofpizza.com / houseofpizzamn.com, acapulco.com /
    acapulcos.net, bloomington.com / lenniesbloomington.com)."""
    if reg(dom) in own:
        return True
    a = alnum(dom.split(".")[-2])
    return any(len(b) >= 4 and (a == b or (a.startswith(b) and len(a) > len(b)))
               for b in (alnum(w.split(".")[0]) for w in own))


def alnum(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def affinity(label, name):
    """A custom domain shares at least five characters in a row with the name
    (or all of a shorter name): thetallystrip / Public House, congressplazahotel /
    Rafael's Restaurant: no."""
    a, n = alnum(label), alnum(name)
    return len(n) >= 3 and lcs(a, n) >= min(5, len(n))


def base_name(n):
    """The name without a location suffix: "Goodfellas Pizzeria - Gulch" -> goodfellaspizzeria."""
    return norm(re.split(r"\s+[-|\u2022@]\s+", n or "")[0])


def listed():
    """Every independent place a campus or campus x cuisine page lists."""
    cc = json.load(open(os.path.join(DATA, "campus-cuisine.json")))
    for p in cc["pages"]:
        for q in p["places"] + p.get("far", []):
            if not q["chain"]:
                yield q["n"], q["lat"], q["lng"]
    cp = json.load(open(os.path.join(DATA, "campus-places.json")))
    for pg in cp["pages"].values():
        for r in pg["rows"]:
            if not r[10]:
                yield r[0], r[6], r[7]


def main():
    import pyarrow.parquet as pq
    if not os.path.exists(BASE):
        sys.exit(f"{BASE} is missing: run scripts/fetch-nearby-places.py first (it makes it)")
    if not os.path.exists(CONTACTS):
        fetch_contacts()
    base = pq.read_table(BASE, columns=["id", "name", "x", "y", "web"]).to_pydict()
    idx, pos = {}, {}
    for j, (i, n, x, y) in enumerate(zip(base["id"], base["name"], base["x"], base["y"])):
        pos[i] = j
        if n:
            idx.setdefault((norm(n), round(y, 4), round(x, 4)), i)
    con = pq.read_table(CONTACTS).to_pydict()
    contact = {i: (e, s) for i, e, s in zip(con["id"], con["emails"], con["socials"])}
    carriers = {}                          # address -> every place that publishes it
    for i, es in zip(con["id"], con["emails"]):
        for e in es or []:
            e = (e or "").strip().strip(".").lower()
            if e:
                carriers.setdefault(e, []).append(i)
    seen, rows, places, matched = set(), [], 0, 0
    why = {"dining": 0, "shared with another place": 0, "domain not theirs": 0, "more than one location": 0}
    for n, lat, lng in listed():
        k = f"{n}|{lat:.5f}|{lng:.5f}"
        if k in seen:
            continue
        seen.add(k)
        places += 1
        i = idx.get((norm(n), round(lat, 4), round(lng, 4)))
        if not i:
            continue
        matched += 1
        emails, socials = contact.get(i, (None, None))
        webs = [host(w) for w in base["web"][pos[i]] or []]
        good = []
        for e in emails or []:
            e = (e or "").strip().strip(".").lower()
            if not SHAPE.fullmatch(e) or NOBODY.match(e) or NOT_THEIRS.search(e.split("@")[1]):
                continue
            good.append(e)
        if any(DINING.search(w) for w in webs) or any(DINING.search(e.split("@")[1]) for e in good):
            rows.append({"k": k, "d": 1})
            why["dining"] += 1
            continue
        own = {reg(w) for w in webs if w and not PLATFORM.search(w)}
        pick, multi = None, False
        for e in good:
            dom = e.split("@")[1]
            others = [pos[o] for o in carriers.get(e, []) if o != i]
            far = [j for j in others if miles(lat, lng, base["y"][j], base["x"][j]) > FAR_MI]
            near_other = [j for j in others if j not in far and base_name(base["name"][j]) != base_name(n)]
            multi = bool(far) and all(base_name(base["name"][j]) == base_name(n) for j in far)
            if (far and not multi) or (near_other and reg(dom) not in own):
                why["shared with another place"] += 1
                continue
            if not WEBMAIL.match(dom) and not affinity(dom.split(".")[-2], n):
                why["domain not theirs"] += 1
                continue
            if site_like(dom, own) or WEBMAIL.match(dom) or (not own and name_like(dom.split(".")[-2], n)):
                pick = e
                break
            why["domain not theirs"] += 1
        if pick:
            if multi:
                why["more than one location"] += 1
            rows.append({"k": k, "e": pick, **({"m": 1} if multi else {}),
                         **({"fb": 1} if any("facebook.com" in (s or "") for s in socials or []) else {})})
    with open(OUT, "w") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    emails = sum(1 for r in rows if "e" in r)
    print(f"independent places listed: {places}; matched to Overture: {matched}; with a published email that is"
          f" theirs: {emails}; campus dining: {why['dining']} -> {os.path.relpath(OUT, REPO)} (gitignored)")
    print("  addresses set aside: " + ", ".join(f"{v} {k}" for k, v in why.items() if k != "dining")
          + " (the last are marked \"m\": no kit)")


if __name__ == "__main__":
    main()
