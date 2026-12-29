"""Street maps of a few blocks, for the rankings of the densest and the latest-open neighborhoods.

  python block-maps.py AROUND_RAW ROADS_DIR DATA_DIR

Reads the spots from data/city-stats.json (`pk`, the most places within a third of a mile; `lp`, the most open late),
takes the best of the country, and draws each one: the streets (Overture transportation, OpenStreetMap data, ODbL) and
every confirmed place on them, leaving out those only an inspection file vouches for, as the rankings do (`ev` in
city-stats.py). Writes data/block-maps.json, a list for each ranking:

  s      the city's slug          st     the streets that name the spot
  n, ind, late  places within a third of a mile, how many are not chains, how many are open to 11 PM or later
  big, small    the streets as SVG path data, main roads and the rest, on a 400 by 400 square
  dots          "x.y.f" for each place: f is 1 for not a chain, plus 2 for open late
  names         [street, x, y] where to write each street's name
"""
import importlib.util, json, math, os, pickle, sys
from collections import defaultdict
import numpy as np

spec = importlib.util.spec_from_file_location("tt", os.path.join(os.path.dirname(os.path.abspath(__file__)), "travel-times.py"))
tt = importlib.util.module_from_spec(spec); spec.loader.exec_module(tt)

HALF = 0.42          # miles from the middle of a map to its edge
KEEP = 12            # maps in each list
PER_CITY = {"pk": 2, "lp": 1}
R = 0.33


def main():
    raw, roads, data = sys.argv[1:4]
    tt.W["nets"] = tt.open_roads(roads)
    J = lambda f: json.load(open(f"{data}/{f}.json", encoding="utf-8"))
    stats, city = J("city-stats"), {c["s"]: c for c in J("us-cities")}
    parked = set(J("parked")["pages"])
    own = pickle.load(open(raw, "rb"))["own"]
    out = {}
    for key in ("pk", "lp"):
        spots = []
        for s, c in stats["cities"].items():
            if "/eat/" + s in parked or s not in city:
                continue
            for q in (c.get("epk", c["pk"]) if key == "pk" else [c["lp"]] if c.get("lp") else []):
                x, y = (q[5], q[6]) if key == "pk" else (q[3], q[4])
                spots.append((q[1], s, q[0], x, y))
        spots.sort(key=lambda q: (-q[0], q[1]))
        got, per = [], defaultdict(int)
        for n, s, st, x, y in spots:
            if per[s] >= PER_CITY[key]:
                continue
            per[s] += 1
            got.append(draw(city[s], st, x, y, [p for p in own[s] if p[10] & 14]))
            if len(got) == KEEP:
                break
        out["dense" if key == "pk" else "late"] = got
    with open(data + "/block-maps.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(stats["source"]) + ',\n' + ",\n".join(
            f'"{k}": [\n' + ",\n".join(json.dumps(m, ensure_ascii=False, separators=(",", ":")) for m in v) + "\n]" for k, v in out.items()) + "}\n")
    print({k: [(m["s"], m["n"], len(m["big"]) + len(m["small"])) for m in v] for k, v in out.items()})


def draw(c, st, x, y, ps):
    lat = c["lat"] + y / 69.0
    cosl = math.cos(math.radians(c["lat"]))
    lng = c["lng"] + x / (69.17 * cosl)
    to = lambda la, ln: ((ln - lng) * 69.17 * cosl / HALF * 200 + 200, 200 - (la - lat) * 69.0 / HALF * 200)
    k, fl, pts, n = tt.load_roads(lat, lng, HALF * 1.5)
    X, Y = to(pts[:, 1] / 1e7, pts[:, 0] / 1e7)
    end = np.cumsum(n); big, small = [], []
    for i, e in enumerate(end):
        if not (1 <= k[i] <= 9) or (fl[i] & 2 and k[i] > 6):
            continue
        a, b = X[e - n[i]:e], Y[e - n[i]:e]
        if a.max() < 0 or a.min() > 400 or b.max() < 0 or b.min() > 400:
            continue
        q = simplify([(int(round(u)), int(round(v))) for u, v in zip(a, b)])
        if len(q) >= 2 and sum(abs(q[j][0] - q[j - 1][0]) + abs(q[j][1] - q[j - 1][1]) for j in range(1, len(q))) >= 6:
            (big if k[i] <= 4 else small).append(q)
    dots, on = [], defaultdict(list)
    cnt = [0, 0, 0]
    for p in ps:
        u, v = to(p[6], p[7])
        if not (0 <= u <= 400 and 0 <= v <= 400):
            continue
        late = tt.traits({"hrs": p[2]})["late"] >= 4
        dots.append(f"{round(u)}.{round(v)}.{(0 if p[1] else 1) + (2 if late else 0)}")
        s = tt.street(p[8])
        if s in st:
            on[s].append((u, v))
        if math.hypot(u - 200, v - 200) * HALF / 200 <= R:
            cnt[0] += 1; cnt[1] += 0 if p[1] else 1; cnt[2] += 1 if late else 0
    names = [[s, round(float(np.median([q[0] for q in on[s]]))), round(float(np.median([q[1] for q in on[s]])))] for s in st if on[s]]
    return {"s": c["s"], "st": st, "n": cnt[0], "ind": cnt[1], "late": cnt[2], "big": path(join(big)), "small": path(join(small)),
            "dots": " ".join(sorted(set(dots))), "names": names}


def simplify(q):
    """Drop repeated points and points on a straight line."""
    out = []
    for p in q:
        if out and p == out[-1]:
            continue
        if len(out) >= 2:
            (x0, y0), (x1, y1) = out[-2], out[-1]
            if abs((x1 - x0) * (p[1] - y0) - (y1 - y0) * (p[0] - x0)) <= 1.2 * math.hypot(p[0] - x0, p[1] - y0) and (x1 - x0) * (p[0] - x1) + (y1 - y0) * (p[1] - y1) >= 0:
                out[-1] = p
                continue
        out.append(p)
    return out


def join(ls):
    """Segments that meet end to end become one line, so the file stays small."""
    at = defaultdict(list)
    left = {i: l for i, l in enumerate(ls)}
    for i, l in left.items():
        at[l[0]].append(i); at[l[-1]].append(i)
    out = []
    while left:
        i, l = left.popitem()
        for _ in range(2):
            while True:
                j = next((j for j in at[l[-1]] if j in left), None)
                if j is None:
                    break
                m = left.pop(j)
                l = l + (m[1:] if m[0] == l[-1] else m[::-1][1:])
            l = l[::-1]
        out.append(simplify(l))
    return out


def path(ls):
    s = ""
    for l in ls:
        (x, y), r = l[0], ""
        for a, b in l[1:]:
            dx, dy = a - x, b - y
            r += f"h{dx}" if dy == 0 else f"v{dy}" if dx == 0 else f"l{dx} {dy}"
            x, y = a, b
        s += f"M{l[0][0]} {l[0][1]}{r}"
    return s


if __name__ == "__main__":
    main()
