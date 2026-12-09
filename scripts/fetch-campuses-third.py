"""ONE-TIME DATA FETCH. Not part of the build.

Run with:  python3 scripts/fetch-campuses-third.py
Writes scripts/data/campuses-third.json, which is committed and read by
lib/campuses.js and fetch-nearby-places.py alongside campuses.json and
campuses-more.json.

WHY A THIRD FILE
campuses.json (637 four-year schools of 5,000+, IPEDS 2022) and
campuses-more.json (400 more, IPEDS 2024) stay untouched so their records, and
their pages' lastmod dates, do not move. This batch is the rest of the
four-year schools of 1,000 to 4,999 students that a student would actually
walk out of to eat: the liberal arts colleges, regional and branch campuses,
HBCUs, art and music schools, maritime and military colleges.

WHAT IT SELECTS
  Every institution in the IPEDS 2024 directory that is four-year, public or
  private not-for-profit, degree-granting, currently active, offers
  undergraduate degrees and has 1,000-4,999 students, and also:
    - at least 500 undergraduates in its fall 2023 headcount, and at least a
      fifth of its students, which leaves out the graduate and professional
      schools (Adler 9, LECOM 10, Palmer 93, The Chicago School LA 599 of
      4,787) and keeps small undergraduate schools with large graduate
      programmes (Caltech 1,044 of 2,548, Juilliard 661)
    - not a medical or health-science centre: its address is a hospital, and
      the hospital already has, or can have, a venue page of its own
    - it is not already on the site: not the same IPEDS unitid, not the same
      slug, and not within 300 metres of a campus already listed (a renamed
      school or a second record for the same campus)
    - it has enough food around it for a page that is not empty: 12 open
      places within a mile or 25 within three, counted in the same Overture
      data the pages use (/tmp/overture-us-food.parquet, from
      fetch-nearby-places.py)
    - it is not on the hand-checked list below, or named like a seminary or a
      rabbinical college
Every figure written is from IPEDS via the Urban Institute's Education Data
API (public domain). Nothing is estimated.
"""
import json, math, os, re, sys, time, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, "scripts", "data", "campuses-third.json")
API = "https://educationdata.urban.org/api/v1/college-university/ipeds"
# The API refuses default library user-agents with a 403.
UA = {"User-Agent": "savorscout-data-fetch/1.0 (+https://www.savorscout.net/about/data)"}
CACHE_DIR = os.environ.get("IPEDS_CACHE", "/tmp/ipeds-cache")
PLACES = "/tmp/overture-us-food.parquet"

NO_CAMPUS = re.compile(r"digital immersion|\bonline\b|global campus|world campus|\bdistrict\b|system office|\bvirtual\b", re.I)
RELIGIOUS = re.compile(r"theological|seminary|mesivta|yeshiva|rabbinical|talmud", re.I)
MEDICAL = re.compile(r"health sciences? (center|university)|health & science|medical|medicine|osteopathic|chiropractic|"
                     r"health professions", re.I)
ACADEMY = re.compile(r"united states (naval|military|coast guard|merchant marine|air force) academy", re.I)
STATES = set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC "
             "ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR".split())

# Checked by hand: mostly or entirely online or adult evening programmes (a
# restaurant near the address would be near an office), a seminary under a new
# name, a chiropractic school, and a consolidated college whose IPEDS address is
# its head office; plus every name fetch-campuses-more.js left out, for the
# same reasons. Service academies stay out too (ACADEMY): cadets and
# midshipmen do not go out to eat on a whim, and the public cannot walk in.
EXCLUDE = {
    "Baker College", "Cambridge College", "Capitol Technology University", "Charter Oak State College",
    "City University of Seattle", "Cleary University", "Empire State University", "Everglades University",
    "Excelsior University", "Granite State College", "Indiana Institute of Technology-College of Professional Studies",
    "Kairos University", "Los Angeles Pacific University", "NationsUniversity", "Pacific Oaks College",
    "Parker University", "Reach University", "Southern California University of Health Sciences",
    "Thomas Edison State University", "Touro University Worldwide",
    # on the AdventHealth Orlando hospital campus, which has its own venue page
    "AdventHealth University",
    # fetch-campuses-more.js
    "American College of Financial Services", "Rio Salado College", "Trine University-Regional/Non-Traditional Campuses",
    "Herzing University-Madison", "Georgia State University-Perimeter College", "Ivy Tech Community College",
    "Community College of Vermont", "Harrisburg University of Science and Technology", "Golden Gate University",
    "The Southern Baptist Theological Seminary", "Midwestern Baptist Theological Seminary",
    "Teachers College at Columbia University", "University of Maine at Augusta", "Upper Iowa University",
    "United States Air Force Academy", "Central Methodist University-College of Graduate and Extended Studies",
    "Belhaven University",
}


def get(url):
    os.makedirs(CACHE_DIR, exist_ok=True)
    fp = os.path.join(CACHE_DIR, re.sub(r"[^a-z0-9]+", "_", url.lower())[-150:] + ".json")
    if os.path.exists(fp):
        with open(fp) as f:
            return json.load(f)
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                j = json.load(r)
            break
        except Exception:  # noqa: BLE001 - retried, then raised
            if i == 5:
                raise
            time.sleep(5 * (i + 1))
    time.sleep(1.5)  # sequential, with a pause: the API answers parallel requests with 403
    with open(fp, "w") as f:
        json.dump(j, f)
    return j


def all_pages(url):
    out = []
    while url:
        j = get(url)
        out += j["results"]
        url = j.get("next")
    return out


def slugify(n):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", n.lower().replace("&", " and "))).strip("-")


def miles(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 2 * 3958.8 * math.asin(math.sqrt(h))


def load(name):
    p = os.path.join(REPO, "scripts", "data", name)
    return json.load(open(p)) if os.path.exists(p) else []


existing = load("campuses.json") + load("campuses-more.json")
have_ids = {c["id"] for c in existing if c.get("id")}
have_slugs = {c["s"] for c in existing}
have_pts = [(c["lat"], c["lng"]) for c in existing]

print("IPEDS directory 2024 (1,000-4,999)", file=sys.stderr)
directory = all_pages(f"{API}/directory/2024/?inst_size=2")
head, under = {}, {}
print("IPEDS fall 2023 headcount, all students and undergraduates", file=sys.stderr)
for level, into in ((99, head), (1, under)):
    for x in all_pages(f"{API}/enrollment-headcount/2023/{level}/?race=99&sex=99"):
        if x.get("ftpt") == 99 and x.get("degree_seeking") == 99 and x.get("class_level") == 99:
            into[x["unitid"]] = x["headcount"] or 0

cands, why = [], {}
def skip(reason):
    why[reason] = why.get(reason, 0) + 1

for x in directory:
    name = re.sub(r"\s+", " ", x["inst_name"]).strip()
    if not (x.get("institution_level") == 4 and x.get("sector") in (1, 2) and x.get("degree_granting") == 1
            and x.get("currently_active_ipeds") == 1 and x.get("offering_undergrad") == 1):
        skip("not a four-year undergraduate nonprofit")
        continue
    if x.get("state_abbr") not in STATES or not isinstance(x.get("latitude"), (int, float)):
        skip("no state or coordinates we cover")
        continue
    if NO_CAMPUS.search(name) or RELIGIOUS.search(name) or MEDICAL.search(name) or ACADEMY.search(name) or name in EXCLUDE:
        skip("excluded by name")
        continue
    u = under.get(x["unitid"], 0)
    if u < 500 or u * 5 < head.get(x["unitid"], 0):
        skip("fewer than 500 undergraduates, or under a fifth of its students")
        continue
    if x["unitid"] in have_ids or slugify(name) in have_slugs or any(
            abs(x["latitude"] - a) < 0.01 and abs(x["longitude"] - b) < 0.01
            and miles(x["latitude"], x["longitude"], a, b) < 0.19 for a, b in have_pts):
        skip("already on the site")
        continue
    cands.append((x, name))

print("counting food places around", len(cands), "candidates", file=sys.stderr)
import pyarrow.parquet as pq
t = pq.read_table(PLACES, columns=["x", "y", "status"])
grid = {}
for lx, ly, st in zip(t.column("x").to_pylist(), t.column("y").to_pylist(), t.column("status").to_pylist()):
    if st in (None, "open"):
        grid.setdefault((int(ly * 20), int(lx * 20)), []).append((ly, lx))

picked = []
for x, name in cands:
    lat, lng = x["latitude"], x["longitude"]
    n1 = n3 = 0
    for dy in range(-3, 4):
        for dx in range(-4, 5):
            for ly, lx in grid.get((int(lat * 20) + dy, int(lng * 20) + dx), ()):
                d = miles(lat, lng, ly, lx)
                if d <= 3:
                    n3 += 1
                    n1 += d <= 1
    if n1 < 12 and n3 < 25:
        skip("too few places to eat around it")
        continue
    picked.append((x, name))

# Slugs must not collide with each other or with the earlier files; on a
# collision every school sharing the name gets its state appended.
count = {}
for x, name in picked:
    count[slugify(name)] = count.get(slugify(name), 0) + 1
out = []
for x, name in picked:
    s = slugify(name)
    if count[s] > 1 or s in have_slugs:
        s = f"{s}-{x['state_abbr'].lower()}"
    if s in have_slugs:
        raise SystemExit(f"slug collision: {s}")
    have_slugs.add(s)
    al = [a.strip() for a in (x.get("inst_alias") or "").split("|") if a.strip() and a.strip() != name]
    out.append({"s": s, "n": name, "a": al[0] if al else "", "c": x["city"], "r": x["state_abbr"],
                "sz": x["inst_size"], "lc": x.get("urban_centric_locale"), "pub": 1 if x["inst_control"] == 1 else 0,
                "lv": 4, "lat": round(x["latitude"], 5), "lng": round(x["longitude"], 5), "al": al,
                "id": x["unitid"]})
out.sort(key=lambda c: c["s"])
with open(OUT, "w") as f:
    json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
print(f"fetch-campuses-third: {len(out)} campuses; left out: " +
      ", ".join(f"{n} {r}" for r, n in sorted(why.items(), key=lambda kv: -kv[1])), file=sys.stderr)
