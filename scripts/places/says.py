"""What restaurants say on their own websites that people ask for and no listing tells: brunch, outdoor seating, halal food, vegan or
vegetarian dishes, a buffet, a happy hour.

  python says.py DATA REPO WEB_DIR [WEB_DIR ...]

WEB_DIR are the folders gather/web_check.py wrote: for each site the lines about hours, meals and reservations, and the facts it
publishes for machines. A site counts only when it carries this place's own phone number or address and stands for three places at
most, so that a chain's front page says nothing about one branch. A line that says no, no longer, coming soon, a holiday or catering
does not count, nor does the patio in the name of "El Patio". Writes REPO/scripts/data/says.json, by row of places.json: b brunch ("w" weekends, "s" Sundays, "d" daily, 1 no day
given), p outdoor seating, h halal, v vegan or vegetarian dishes, u buffet, y happy hour. Run it after build.sh.
"""
import collections, concurrent.futures, glob, json, os, re, sys, time
import duckdb

SAY = {
    "b": r"\bbrunch\b",
    "p": r"\b(?:covered |heated |dog[- ]friendly )?patio\b|\boutdoor (?:seating|dining|patio|tables)\b|\b(?:dine|sit|eat) outside\b|\bal ?fresco\b|\bsidewalk seating\b|\broof ?top (?:bar|patio|seating|dining|deck|terrace)\b",
    "h": r"\bhalal\b",
    "v": r"\b(?:vegan|vegetarian)\b",
    "u": r"\bbuffet\b",
    "y": r"\bhappy hours?\b",
}
SAY = {k: re.compile(v) for k, v in SAY.items()}
ANY = re.compile("|".join(v.pattern for v in SAY.values()))
NO = {
    "b": r"\bno (?:longer|brunch)|not (?:be )?(?:serv|offer|hav|do)|closed|coming soon|christmas|new year|easter|mother|father|thanksgiving|valentine|holiday|santa|cater|suspend|paus|\?$",
    "p": r"\bno (?:longer|outdoor|patio)|not (?:have|offer)|closed|coming soon|furniture|\?$",
    "h": r"\bno(?:t|n)?[- ]halal|\bno longer|\?$",
    "v": r"\b(?:not|no|non)[- ](?:vegan|vegetarian)|\bno longer|\?$",
    "u": r"\bno (?:longer|buffet)|not (?:serv|offer)|closed|coming soon|christmas|new year|easter|mother|father|thanksgiving|holiday|cater|warren|\?$",
    "y": r"\bno (?:longer|happy)|not (?:valid|available)|exclud|except|coming soon|\?$",
}
NO = {k: re.compile(v) for k, v in NO.items()}
# "Vegetarian" on the site of an ice cream or coffee shop says nothing about a meal.
SWEET = re.compile(r"(?i)^(?:ice cream|dessert|coffee|tea|bubble tea|donuts|bakery|smoothies.*|juice.*|candy|cookies|frozen yogurt|yogurt|chocolate|bagels|cupcakes|shaved ice|acai.*)$")
WEEKEND = re.compile(r"\bweekends?\b|\bsat(?:urday)?s?\.? ?(?:&|and|-|–|to|\+|/|,) ?sun(?:day)?s?\b")
DAILY = re.compile(r"\b(?:daily|every ?day|7 days|seven days)\b")
SUNDAY = re.compile(r"\bsun(?:day)?s?\b")
OTHER = re.compile(r"\b(?:sat(?:urday)?|fri(?:day)?)s?\b")


def days(lines):
    """The days named beside the word itself, 45 letters either way: "weekend brunch, dinner daily" is a weekend brunch."""
    by = [l[max(0, m.start() - 45):m.end() + 45] for l in lines for m in SAY["b"].finditer(l)]
    if any(WEEKEND.search(l) for l in by): return "w"
    if any(SUNDAY.search(l) and not OTHER.search(l) for l in by): return "s"
    if any(re.search(r"\b(?:brunch (?:served )?(?:daily|every ?day|7 days|seven days)|(?:daily|every ?day) brunch|brunch,? (?:and|&) lunch (?:served )?(?:daily|every ?day))\b", l) for l in by): return "d"
    return 1


def read(f):
    out = {}
    for l in open(f, encoding="utf-8"):
        if '"st": 200' not in l or not ANY.search(l.lower()): continue
        o = json.loads(l)
        if o.get("parked") or o.get("spam") or o.get("closed") or len(o.get("ids") or []) > 3: continue
        ids = [i for i, ph, ad, zp, nm in o.get("ok") or [] if ph or ad]
        if not ids: continue
        lines = (o.get("tx") or "").lower().split("\n")
        cuisine = " ".join(json.dumps(x.get("servesCuisine") or "").lower() for x in (o.get("ld") or []) if isinstance(x, dict))
        got = {}
        for k, w in SAY.items():
            good = [x for x in lines if w.search(x) and not NO[k].search(x)]
            if good: got[k] = days(good) if k == "b" else 1
            elif k in "bhvu" and w.search(cuisine): got[k] = 1
        if got:
            for i in ids: out[i] = got
    return out


def main():
    data, repo, dirs = sys.argv[1], sys.argv[2], sys.argv[3:]
    t0 = time.time()
    files = [f for d in dirs for f in glob.glob(d + "/r*.jsonl")]
    says = {}
    with concurrent.futures.ProcessPoolExecutor(6) as pool:
        for got in pool.map(read, files): says.update(got)
    P = json.load(open(repo + "/scripts/data/places.json", encoding="utf-8"))["rows"]
    at = collections.defaultdict(list)
    for j, r in enumerate(P): at[(round(r[6], 3), round(r[7], 3))].append(j)
    flat = lambda t: re.sub(r"[^a-z0-9]", "", t.lower())
    con = duckdb.connect(); con.execute("create table ids(id varchar)"); con.executemany("insert into ids values (?)", [(i,) for i in says])
    out = {}
    for i, name, x, y, phone in con.execute(f"select v.id, v.name, v.x, v.y, v.phone from read_parquet('{data}/verified_ok.parquet') v join ids using (id)").fetchall():
        near = [j for a in (-1, 0, 1) for b in (-1, 0, 1) for j in at.get((round(round(y, 3) + a / 1000, 3), round(round(x, 3) + b / 1000, 3)), []) if abs(P[j][6] - y) < 0.0004 and abs(P[j][7] - x) < 0.0005]
        ph = re.sub(r"\D", "", phone or "")[-10:]
        hit = [j for j in near if (ph and P[j][16] == ph) or flat(P[j][0])[:8] == flat(name)[:8]]
        if not hit: continue
        got = {k: v for k, v in says[i].items() if not (k == "v" and SWEET.match(P[hit[0]][1] or "")) and not (k == "p" and "patio" in P[hit[0]][0].lower())}
        if got: out[hit[0]] = {**out.get(hit[0], {}), **got}
    n = collections.Counter(k for v in out.values() for k in v)
    note = "What places say on their own websites, by row of places.json, read in December 2026: b brunch (w weekends, s Sundays, d daily), p outdoor seating, h halal, v vegan or vegetarian dishes, u buffet, y happy hour. Made by scripts/places/says.py."
    with open(repo + "/scripts/data/says.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"note": ' + json.dumps(note) + ', "places": {\n' + ",\n".join(f'"{j}": {json.dumps(out[j])}' for j in sorted(out)) + "\n}}\n")
    print(len(out), "places", dict(n), "| brunch by day", dict(collections.Counter(v["b"] for v in out.values() if "b" in v)), round(time.time() - t0), "s")


if __name__ == "__main__":
    main()
