"""For each hand-entered point of the Dec 15 wave (finalize.FIX entries for venues.ALL9), find a record in the extracted
Overture files (extract_venues9.py and the looser extract_venues9b.py among them) within 0.2 km whose name holds the
venue's name or another of its names. Prints OK or MISS per point."""
import math, os, re, sys
import pyarrow.parquet as pq
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import venues
src = open(os.path.join(HERE, "finalize.py")).read()
FIX = {m.group(1).replace('\\"', '"'): (float(m.group(2)), float(m.group(3)))
       for m in re.finditer(r'^ "((?:[^"\\]|\\.)+)": \(([-\d.]+), ([-\d.]+)\)', src, re.M)}
def norm(s):   # as in match.py
    s = (s or "").lower().replace("&", " and ").replace("’", "'").replace("é", "e")
    s = re.sub(r"\bst\.?\b", "saint", s); s = re.sub(r"[^a-z0-9 ]", " ", s); s = re.sub(r"\b(the|of|at|and)\b", " ", s)
    return " ".join(s.split())
def km(a, b, c, d):
    p = math.pi / 180
    return 6371 * math.hypot((d - b) * p * math.cos((a + c) / 2 * p), (c - a) * p)
import glob
rows = [r for f in sorted(glob.glob("/tmp/overture-us-venues*.parquet"))
        for r in pq.read_table(f, columns=["name", "y", "x"]).to_pylist() if r["name"]]
for r in rows:
    r["_n"] = norm(r["name"])
V = {v[1]: v for v in venues.ALL9}
# How the Overture record at the point names the venue, where that is not a name people use for it (so it is not one
# of the venue's other names in venues.py, which the page shows): Tupelo's arena under its old sponsor at the arena's
# street address (375 E Main St), and two spellings.
RECORD_NAMES = {"Cadence Bank Arena": ["BancorpSouth Center"], "Tanger Outlets Southaven": ["Tanger Outlet Southaven"],
                "Queens' MarketPlace": ["Queens Market Place"]}
bad = n = 0
for name, (lat, lng) in FIX.items():
    if name not in V:
        continue
    n += 1
    cores = [norm(x) for x in [name] + [a for a in V[name][5].split("|") if a] + RECORD_NAMES.get(name, [])]
    hits = sorted((km(lat, lng, r["y"], r["x"]), r["name"]) for r in rows if any(c in r["_n"] for c in cores))
    hits = [h for h in hits if h[0] <= 0.2][:2]
    bad += not hits
    print(("OK  " if hits else "MISS"), name, "|", "; ".join(f"{n} {d * 1000:.0f} m" for d, n in hits))
print("points:", n, "misses:", bad)
