"""Puts the center of each city in data/us-cities.json where the middle of town is.

  python center-cities.py CENTERS.parquet AROUND_RAW

The list came with one point per city, and for many that is the middle of the city limits: Omaha's was three miles from
downtown Omaha. A page that says "nothing is a walk from the center" has to mean the center people know. So each city
takes the better of two points, the one it came with and OpenStreetMap's label (fetch-centers.py): the one with more of
the city's own independent restaurants within half a mile. Where neither has many and a cluster with ten or more, and
over twice as many, is close by (Miracle Mile in Coral Gables, Palafox Street in Pensacola), the center is that cluster.

Writes lat and lng, and keeps the point the list came with as lat0 and lng0, so it can run again. `at` names the two
streets with the most places around the new point, for the page to say where it measures from; `by` is "label" or
"cluster" where the point moved.

Run it after ../fetch-nearby-places.py, then run that again: the lists are made from these points.
"""
import importlib.util, json, math, os, pickle, re, sys
from collections import Counter
import duckdb
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("tt", os.path.join(HERE, "travel-times.py"))
tt = importlib.util.module_from_spec(spec); spec.loader.exec_module(tt)
FILE = os.path.join(HERE, "..", "data", "us-cities.json")
key = lambda s: re.sub(r"[^a-z0-9]", "", re.sub(r"^saint ", "st ", s.lower().replace(".", "")))
RANK = {"city": 0, "town": 1, "village": 2}


def main():
    centers, raw = sys.argv[1:3]
    own = pickle.load(open(raw, "rb"))["own"]
    label = {}
    for n, r, c, p, lng, lat in duckdb.connect().execute(f"SELECT n, r, class, pop, lng, lat FROM '{centers}'").fetchall():
        label.setdefault((key(n), r), []).append((RANK.get(c, 3), -p, lat, lng))
    text = open(FILE, encoding="utf-8").read()
    cities = json.loads(text)
    by = Counter()
    for c in cities:
        lat0, lng0 = c.get("lat0", c["lat"]), c.get("lng0", c["lng"])
        for k in ("lat0", "lng0", "at", "by"):
            c.pop(k, None)
        kx = 69.17 * math.cos(math.radians(lat0))
        ps = own.get(c["s"], [])
        x = np.array([(p[7] - lng0) * kx for p in ps]); y = np.array([(p[6] - lat0) * 69.0 for p in ps])
        ind = np.array([not p[1] for p in ps], bool)

        def worth(a, b, r=.5):
            m = np.hypot(x - a, y - b) <= r
            return int((m & ind).sum()), int(m.sum())
        here, how = (0.0, 0.0), ""
        near = [q for q in label.get((key(c["c"]), c["r"]), []) if math.hypot((q[3] - lng0) * kx, (q[2] - lat0) * 69.0) < 25]
        if near:
            q = min(near)
            there = ((q[3] - lng0) * kx, (q[2] - lat0) * 69.0)
            if len(ps) >= 10 and worth(*there) > worth(0, 0) and math.hypot(*there) > .1:
                here, how = there, "label"
        if len(ps) >= 30:
            have = worth(*here)[0]
            reach = 2.1 if have <= 2 else 1.5
            best = None
            for i in np.flatnonzero(ind & (np.hypot(x - here[0], y - here[1]) <= reach)):
                m = ind & (np.hypot(x - x[i], y - y[i]) <= .33)
                if best is None or m.sum() > best[0]:
                    best = (int(m.sum()), float(x[m].mean()), float(y[m].mean()))
            if best:
                n = worth(best[1], best[2])[0]
                if n >= 10 and n >= 2.2 * max(have, 1) and math.hypot(best[1] - here[0], best[2] - here[1]) > .3:
                    here, how = best[1:], "cluster"
        if how:
            c["lat0"], c["lng0"] = lat0, lng0
            c["lat"], c["lng"], c["by"] = round(lat0 + here[1] / 69.0, 4), round(lng0 + here[0] / kx, 4), how
        else:
            c["lat"], c["lng"] = lat0, lng0
        by[how or "kept"] += 1
        if len(ps):
            m = np.hypot(x - here[0], y - here[1])
            for r in (.2, .33):
                st = Counter(filter(None, (tt.street(ps[j][8]) for j in np.flatnonzero(m <= r))))
                top = [s for s, n in st.most_common(2) if n >= 2]
                if len(top) == 2 and sum(st.values()) >= 5:
                    c["at"] = top
                    break
    with open(FILE, "w", encoding="utf-8", newline="\n") as f:
        f.write("[\n" + ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in cities) + "\n]\n")
    print(dict(by), "named:", sum(1 for c in cities if c.get("at")))


if __name__ == "__main__":
    main()
