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
That file is gitignored (outreach/*.local.jsonl) and never committed. What is
committed (scripts/data/kits.json) holds no addresses.
"""
import json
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
    r"wordpress\.com|mailchimp\.com|constantcontact\.com|chamberofcommerce\.com|hub\.biz)$", re.I)
NOBODY = re.compile(r"^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|abuse|privacy|legal|test|admin@admin)", re.I)
SHAPE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")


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
    base = pq.read_table(BASE, columns=["id", "name", "x", "y"]).to_pydict()
    idx = {}
    for i, n, x, y in zip(base["id"], base["name"], base["x"], base["y"]):
        if n:
            idx.setdefault((norm(n), round(y, 4), round(x, 4)), i)
    con = pq.read_table(CONTACTS).to_pydict()
    contact = {i: (e, s) for i, e, s in zip(con["id"], con["emails"], con["socials"])}
    seen, rows, places, matched = set(), [], 0, 0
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
        good = []
        for e in emails or []:
            e = (e or "").strip().strip(".").lower()
            if not SHAPE.fullmatch(e) or NOBODY.match(e) or NOT_THEIRS.search(e.split("@")[1]):
                continue
            good.append(e)
        if good:
            rows.append({"k": k, "e": good[0], **({"fb": 1} if any("facebook.com" in (s or "") for s in socials or []) else {})})
    with open(OUT, "w") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"independent places listed: {places}; matched to Overture: {matched}; with a usable published email: {len(rows)}"
          f" -> {os.path.relpath(OUT, REPO)} (gitignored)")


if __name__ == "__main__":
    main()
