"""For which cities is the center, the point a city page measures from, downtown?

  python downtown.py DATA REPO

DATA holds the Overture downloads (extract_*.py: divisions, food, coffee, drinks, other). Two kinds of proof: a neighborhood called
Downtown, Center City or the like is mapped within 0.7 miles of the point, or three or more businesses and public places within
0.6 miles call themselves "downtown". Names about another town's downtown do not count. Writes REPO/scripts/data/downtown.json,
which lib/longtail.js reads: only those pages say "downtown".
"""
import collections, json, math, re, sys
import duckdb

# Charlotte says Uptown; in New York the word is a direction as much as a place.
NOT = {"charlotte-nc", "new-york-ny"}


def main():
    data, repo = sys.argv[1:3]; q = duckdb.connect(); q.execute("SET threads=6"); q.execute("SET memory_limit='4GB'")
    C = json.load(open(repo + "/scripts/data/us-cities.json", encoding="utf-8"))
    q.execute("create table c(s varchar, n varchar, r varchar, lat double, lng double)"); q.executemany("insert into c values (?,?,?,?,?)", [(c["s"], c["c"], c["r"], c["lat"], c["lng"]) for c in C])
    miles = lambda la, ln: f"69.0*sqrt(pow({la}-c.lat,2)+pow(({ln}-c.lng)*cos(radians(c.lat)),2))"
    mapped = {s for s, m in q.execute(f"""select c.s, {miles('p.lat', 'p.lng')} m from c join (select n,lat,lng,region from '{data}/divisions.parquet' where subtype in ('neighborhood','macrohood')
        and regexp_matches(n,'(?i)^(?:historic |old )?downtown\\b|\\bdowntown$|^center city$|central business district')) p
        on p.lat between c.lat-0.02 and c.lat+0.02 and p.lng between c.lng-0.025 and c.lng+0.025 and p.region='US-'||c.r""").fetchall() if m <= 0.7}
    names = collections.defaultdict(dict)
    for t in ("food", "coffee", "drinks", "other"):
        for s, n, m in q.execute(f"""select c.s, p.name, {miles('p.y', 'p.x')} m from c join (select name,x,y from '{data}/{t}.parquet' where regexp_matches(name,'(?i)\\bdowntown\\b') and conf>=0.6 and coalesce(status,'') not like '%closed') p
            on p.y between c.lat-0.012 and c.lat+0.012 and p.x between c.lng-0.016 and c.lng+0.016""").fetchall():
            if m <= 0.6: names[s][re.sub(r"[^a-z0-9]", "", n.lower())] = n
    out = []
    for c in C:
        others = [o["c"] for o in C if o["s"] != c["s"] and abs(o["lat"] - c["lat"]) < 0.5 and abs(o["lng"] - c["lng"]) < 0.6 and o["c"] != c["c"] and o["c"] not in c["c"]]
        of_other = re.compile(r"(?i)" + "|".join(rf"\bdowntown\s+{re.escape(o)}\b|\b{re.escape(o)}\s+downtown\b" for o in others)) if others else None
        own = [n for n in names[c["s"]].values() if not re.search(r"(?i)downtown (?:disney|summerlin|abbey)", n) and not (of_other and of_other.search(n))]
        if c["s"] not in NOT and (c["s"] in mapped or len(own) >= 3): out.append(c["s"])
    with open(repo + "/scripts/data/downtown.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{\n "note": "Cities whose center, the point the page measures from, is downtown: made by scripts/places/downtown.py.",\n "source": "Overture Maps Foundation",\n "cities": [\n' + ",\n".join(f"  {json.dumps(s)}" for s in sorted(out)) + "\n ]\n}\n")
    print("downtown:", len(out), "of", len(C), "cities,", len(mapped), "with the area on the map")


if __name__ == "__main__":
    main()
