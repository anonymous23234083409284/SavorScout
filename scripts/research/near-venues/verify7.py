"""For each hand-entered point of the Dec 13 wave (finalize.FIX entries for venues.ALL7), find a record in the extracted
Overture files within 0.2 km whose name holds the venue's name or another of its names. Prints OK or MISS per point."""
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
rows = []
for f in ("/tmp/overture-us-venues7.parquet", "/tmp/overture-us-venues7b.parquet"):
    rows += [r for r in pq.read_table(f, columns=["name", "y", "x"]).to_pylist() if r["name"]]
for r in rows:
    r["_n"] = norm(r["name"])
# A few venues' records carry a former or longer name.
ALSO = {"Avera St. Mary's Hospital": ["avera saint mary"], "St. Cloud Hospital": ["saint cloud hospital"],
        "SSM Health St. Mary's Hospital - Madison": ["saint mary s hospital"], "St. Charles Bend": ["saint charles medical center bend"],
        "Redmond Municipal Airport": ["redmond airport"], "Kalamazoo/Battle Creek International Airport": ["kalamazoo battle creek"],
        "C.M. Russell Museum": ["c m russell museum"], "Jimmy Carter Presidential Library and Museum": ["jimmy carter presidential library"],
        "The Lyric Baltimore": ["modell performing arts center"], "Shubert Theatre": ["shubert performing arts center"],
        "Fort Wayne Children's Zoo": ["fort wayne zoo"], "Harrisburg Transportation Center": ["amtrak harrisburg station"],
        "Maryland State Fairgrounds": ["maryland state fair grounds"], "Tanana Valley State Fairgrounds": ["tanana valley state fair"],
        "Kalahari Resorts Sandusky": ["kalahari resorts"], "Hollywood Casino Bangor": ["hollywood casino"],
        "Museum of Ancient Life": ["museum ancient life"], "Smithsonian American Art Museum": ["smithsonian american art museum"],
        "M Health Fairview University of Minnesota Medical Center": ["university minnesota medical center"],
        "Utah First Credit Union Amphitheatre": ["utah first credit union amphitheatre"], "Frederick Health Hospital": ["frederick memorial hospital"],
        "Fells Point": ["fells point baltimore"], "Temple Square": ["temple square"], "Park City Main Street": ["park city main street"]}
V = {v[1]: v for v in venues.HOCKEY7 + venues.GARDENS7 + venues.HOSPITALS7 + venues.AIRPORTS7 + venues.MUSEUMS7 + venues.CONCERT7
     + venues.COLLEGE7 + venues.COLLEGEARENA7 + venues.ZOOS7 + venues.MALLS7 + venues.CASINOS7 + venues.ATTRACTIONS7
     + venues.THEMEPARKS7 + venues.CONVENTION7 + venues.STATIONS7 + venues.PARKS7 + venues.SKI7 + venues.FAIRGROUNDS7}
bad = 0
for name, (lat, lng) in FIX.items():
    if name not in V:
        continue
    cores = [norm(x) for x in [name] + [a for a in V[name][5].split("|") if a]] + ALSO.get(name, [])
    hits = sorted((km(lat, lng, r["y"], r["x"]), r["name"]) for r in rows if any(c in r["_n"] for c in cores))
    hits = [h for h in hits if h[0] <= 0.2][:2]
    bad += not hits
    print(("OK  " if hits else "MISS"), name, "|", "; ".join(f"{n} {d * 1000:.0f} m" for d, n in hits))
print("misses:", bad)
