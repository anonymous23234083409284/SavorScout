"""Which listings to check: everything that serves food within 3.45 miles of a page, as far as the roads around it are timed,
or with one of our cities in its address.

  python select_listings.py DATA CHECK [CHECK of an earlier pass, whose listings are left out ...]

DATA holds food, coffee and drinks.parquet (extract_*.py). Writes CHECK/food.parquet, near_ids.parquet, why.parquet, and
centres.json with the point of every page, for the outline and road downloads. Bars count when their name says food, or a
chain on a brand's list does. (Until Dec 28, 2026 cities were only checked two miles out, and half of Houston was missing.)
"""
import duckdb, sys, re, json, math, os, time
import numpy as np, pyarrow as pa
from scipy.spatial import cKDTree
D, OUT = sys.argv[1:3]; MILES = 3.45; REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."); os.makedirs(OUT, exist_ok=True); t0 = time.time(); c = duckdb.connect(); c.execute("set threads=6; set memory_limit='4GB'")
FOODBAR = r"(?i)grill|kitchen|eatery|restaurant|wings?\b|pizz|burger|bbq|barbe|taco|food|bistro|smokehouse|cantina|chophouse|chop house|oyster|ale ?house|gastropub|public house|diner|deli\b|crab|fish|seafood|shrimp|steak|sushi|noodle|chicken|cafe|café|ribs|taqueria|trattoria|brasserie|roadhouse"
nm = lambda s: re.sub("[^a-z0-9]", "", s.lower().replace("&", "and"))
bk = {nm(r[0]) for f in ("atp_food", "atp_food2") for r in c.execute(f"select distinct coalesce(brand,name) from '{D}/{f}.parquet' where amenity in('restaurant','fast_food','cafe') and coalesce(brand,name) is not null").fetchall()}; bk = {b for b in bk if len(b) >= 5}
brand = lambda n: any(nm(n)[:j] in bk for j in range(5, len(nm(n)) + 1))
w = "coalesce(status,'') not like '%closed' and conf>=0.5 and name is not null"
c.execute("create table seen as select distinct id from (" + " union all ".join(["select ''::varchar id", *(f"select id from '{f}/near_ids.parquet'" for f in sys.argv[3:])]) + ")")
c.execute(f"""create table u as select * from (select *,'food' why from '{D}/food.parquet' where {w} union all by name select *,'coffee' why from '{D}/coffee.parquet' where {w}
 union all by name select *,case when cat in('bar','brewery') then 'bar' else 'drink' end why from '{D}/drinks.parquet' where {w}) where id not in (select id from seen)""")
c.execute("delete from u where rowid not in (select min(rowid) from u group by id)")
r = c.execute("select rowid rid,x,y,addr[1].locality ct,addr[1].region rg,left(coalesce(addr[1].postcode,''),5) z from u").fetchnumpy(); print("listings not checked yet", len(r["rid"]), f"{time.time()-t0:.0f}s")
J = lambda n: json.load(open(f"{REPO}/scripts/data/{n}.json", encoding="utf8"))
KIND = {"us-cities": "eat", "near-points": "near"}
centres = [(KIND.get(f, "campus") + "/" + x["s"], x["lat"], x["lng"]) for f in ("campuses", "campuses-more", "campuses-third", "us-cities", "near-points") for x in J(f)]
with open(OUT + "/centres.json", "w") as f:
    json.dump(centres, f)
pts = [(a, b) for _, a, b in centres]
xyz = lambda la, ln: np.c_[np.cos(np.radians(la)) * np.cos(np.radians(ln)), np.cos(np.radians(la)) * np.sin(np.radians(ln)), np.sin(np.radians(la))]
d, _ = cKDTree(xyz(np.array([p[0] for p in pts]), np.array([p[1] for p in pts]))).query(xyz(r["y"], r["x"]), workers=6); d = d * 3958.8; near = d <= MILES
def key(t):
    t = re.sub(r"[^a-z ]", " ", (t or "").lower().replace("'", ""))
    for a, b in (("saint", "st"), ("mount", "mt"), ("fort", "ft")): t = re.sub(rf"\b{a}\b", b, t)
    return re.sub(r"\s+", " ", t).strip()
C = J("us-cities"); by = {(key(x["c"]), x["r"]): x for x in C}; NY = next(x for x in C if x["s"] == "new-york-ny"); NYC = {"100", "101", "102", "103", "104", "111", "112", "113", "114", "116"}
own = np.zeros(len(d), bool)
for i, (x, y, ct, rg, z) in enumerate(zip(r["x"].tolist(), r["y"].tolist(), r["ct"].tolist(), r["rg"].tolist(), r["z"].tolist())):
    rg = (rg or "").upper()[-2:]; v = NY if rg == "NY" and (z or "")[:3] in NYC else by.get((key(ct if isinstance(ct, str) else ""), rg))
    own[i] = v is not None and math.hypot((y - v["lat"]) * 69, (x - v["lng"]) * 69.17 * math.cos(math.radians(v["lat"]))) <= (20 if v["p"] >= 300000 else 12)
use = near | own; print("near a page", int(near.sum()), "in one of our cities", int(own.sum()), "either", int(use.sum()), f"{time.time()-t0:.0f}s")
c.register("pick", pa.table({"rid": r["rid"][use], "dmin": d[use]})); c.execute("create table q as select u.*,pick.dmin from u join pick on u.rowid=pick.rid")
bars = [x[0] for x in c.execute("select id,name from q where why='bar'").fetchall() if not (re.search(FOODBAR, x[1]) or brand(x[1]))]
c.register("nofood", pa.table({"id": pa.array(bars, pa.string())})); c.execute("delete from q where id in (select id from nofood)")
c.execute(f"copy (select * exclude(why,dmin) from q) to '{OUT}/food.parquet' (format parquet, compression zstd)"); c.execute(f"copy (select id,why from q) to '{OUT}/why.parquet' (format parquet)")
c.execute(f"copy (select id,dmin from q) to '{OUT}/near_ids.parquet' (format parquet)")
print("to check", c.execute("select why,count(*),sum((len(coalesce(web,[]))>0)::int) from q group by 1 order by 2 desc").fetchall(), "bars without food dropped", len(bars), f"{time.time()-t0:.0f}s")
