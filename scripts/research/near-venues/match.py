"""Locate each curated venue by the densest cluster of Overture records naming it (gates, clubs, terminals and
departments all sit at the real place; a mis-pinned duplicate is a lone point), then take the exact-name record
nearest that cluster. Prints a review line per venue and writes matched.json."""
import json, re, sys, math
from collections import Counter
from difflib import SequenceMatcher
import pyarrow.parquet as pq
import os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from venues import ALL, ALL4, ALL5, ALL6, ALL7, ALL8, ALL9
ONLY = set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None   # e.g. convention,themepark
# `match.py wave4` matches only the Dec 4 additions (venues.ALL4) and writes matched-wave4.json; `wave5` the Dec 8 ones.
if ONLY == {"wave4"}:
    ALL, ONLY = ALL4, None
    WAVE = "-wave4"
elif ONLY == {"wave5"}:
    ALL, ONLY = ALL5, None
    WAVE = "-wave5"
elif ONLY == {"wave6"}:
    ALL, ONLY = ALL6, None
    WAVE = "-wave6"
elif ONLY == {"wave7"}:
    ALL, ONLY = ALL7, None
    WAVE = "-wave7"
elif ONLY == {"wave8"}:
    ALL, ONLY = ALL8, None
    WAVE = "-wave8"
elif ONLY == {"wave9"}:
    ALL, ONLY = ALL9, None
    WAVE = "-wave9"
else:
    WAVE = ""
# Only where the place is certain and Overture has no usable record under the current or former name.
MANUAL = {"Mortgage Matchup Center": (33.44573, -112.07121)}

def norm(s):
    s = (s or "").lower().replace("&", " and ").replace("’", "'").replace("é", "e")
    s = re.sub(r"\bst\.?\b", "saint", s)
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    s = re.sub(r"\b(the|of|at|and)\b", " ", s)
    return " ".join(s.split())

def km(a, b, c, d):
    p = math.pi / 180
    x = (d - b) * p * math.cos((a + c) / 2 * p); y = (c - a) * p
    return 6371 * math.hypot(x, y)

# Stadiums, arenas, airports and hospitals by category (extract_venues.py); theme parks and convention centers
# by category or name (extract_venues2.py, which repeats some rows: the same id is read once).
rows, ids = [], set()
for f in ("/tmp/overture-us-venues.parquet", "/tmp/overture-us-venues2.parquet", "/tmp/overture-us-venues3.parquet", "/tmp/overture-us-venues4.parquet",
          "/tmp/overture-us-venues5.parquet", "/tmp/overture-us-venues6.parquet",
          "/tmp/overture-us-venues7.parquet", "/tmp/overture-us-venues8.parquet",
          "/tmp/overture-us-venues9.parquet"):
    if not os.path.exists(f):
        continue
    for r in pq.read_table(f, columns=["id", "name", "cat", "conf", "x", "y", "addr"]).to_pylist():
        if r["name"] and r["id"] not in ids:
            ids.add(r["id"]); rows.append(r)
by_state = {}
for r in rows:
    a = (r["addr"] or [{}])[0] or {}
    r["_st"] = (a.get("region") or "").replace("US-", "")
    r["_loc"], r["_street"], r["_n"] = a.get("locality") or "", a.get("freeform") or "", norm(r["name"])
    by_state.setdefault(r["_st"], []).append(r)

out, report = [], []
for kind, name, loc, st, extra, aka in ALL:
    if ONLY and kind not in ONLY:
        continue
    names = [name] + [x for x in aka.split("|") if x]
    cores = [norm(x) for x in names]
    if kind == "hospital":   # hospital names are long; the distinctive core is enough
        cores += [norm(re.sub(r"(?i)\b(hospital|medical center|center)\b", "", x)) for x in names]
    cores = [c for c in dict.fromkeys(cores) if len(c) >= 5]
    if name in MANUAL:
        lat, lng = MANUAL[name]
        out.append({"kind": kind, "n": name, "c": loc, "r": st, "extra": extra, "aka": names[1:], "lat": lat, "lng": lng,
                    "ov": "(manual)", "street": "", "cluster": 0})
        report.append(f"MANUAL {kind:9} {name}: {lat},{lng}")
        continue
    cand = [r for r in by_state.get(st, []) if any(c in r["_n"] for c in cores)]
    if not cand:
        report.append(f"NONE   {kind:9} {name} ({loc}, {st})")
        continue
    cell = 0.01 if kind in ("airport", "themepark", "natpark") else 0.005
    reach = 3.0 if kind == "airport" else 1.5 if kind in ("themepark", "natpark") else 1.0
    cnt = Counter((round(r["y"] / cell), round(r["x"] / cell)) for r in cand)
    def dens(k):
        return sum(cnt.get((k[0] + i, k[1] + j), 0) for i in (-1, 0, 1) for j in (-1, 0, 1))
    top = max(cnt, key=dens)
    cy, cx = top[0] * cell, top[1] * cell
    members = [r for r in cand if km(r["y"], r["x"], cy, cx) <= reach]
    my = sorted(r["y"] for r in members)[len(members) // 2]; mx = sorted(r["x"] for r in members)[len(members) // 2]
    exact = [r for r in members if r["_n"] in cores]
    pick = min(exact, key=lambda r: km(r["y"], r["x"], my, mx)) if exact else None
    if pick and km(pick["y"], pick["x"], my, mx) <= reach:
        lat, lng, ov, street = pick["y"], pick["x"], pick["name"], pick["_street"]
    else:
        lat, lng, ov, street = my, mx, f"(cluster of {len(members)})", ""
    towns = Counter(r["_loc"] for r in members if r["_loc"]).most_common(2)
    flag = "CHECK" if len(members) < 2 else "ok   "
    report.append(f"{flag} {kind:9} {name} -> {ov} | {street} | {lat:.5f},{lng:.5f} | cluster {len(members)}/{len(cand)} | towns {towns}")
    out.append({"kind": kind, "n": name, "c": loc, "r": st, "extra": extra, "aka": names[1:], "lat": round(lat, 6),
                "lng": round(lng, 6), "ov": ov, "street": street, "cluster": len(members)})
print("\n".join(report))
json.dump(out, open(f"{HERE}/matched{WAVE or ('-' + '-'.join(sorted(ONLY)) if ONLY else '')}.json", "w"), indent=1)
print(len(out), "located of", len(ALL), file=sys.stderr)
