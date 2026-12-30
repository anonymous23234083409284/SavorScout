"""Real walking and driving minutes from every campus, venue and city page to the places around it.

  python travel-times.py AROUND_RAW ROADS_DIR OUTLINES TERMINALS OUT_DIR [page-prefix]

AROUND_RAW is written by ../fetch-nearby-places.py. ROADS_DIR holds the road and path network (Overture transportation,
OpenStreetMap data, ODbL) as flat arrays, or several such directories joined by ";", read as one; OUTLINES the mapped boundaries of campuses, hospitals and parks; TERMINALS the
airport terminal buildings. Writes data/places.json (each place once) and data/around.json (each page's list and counts).

A walk is timed along the streets and paths someone can use on foot at 3 mph, slower on steps, never on a motorway. A
drive follows one-way streets at the speed each class of road usually moves, without traffic. A campus is timed from
the nearest point of its own boundary, not only from its middle (Cornell and SIU Carbondale have none on the map, so
data/campus-locations.json draws one around their buildings); an airport from its terminals. Where the map has no
way through, there is no time, and the page says so rather than guess.
"""
import functools, itertools, json, math, os, pickle, re, shutil, sys, tempfile, time, unicodedata
from collections import Counter, defaultdict
from multiprocessing import Pool
# numpy and scipy each set memory aside for every core they might use: 1.6 GB in every worker, on a 24-core machine
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import numpy as np

T = 0.05                         # tile size the road arrays are sorted by
M_LAT = 110_900.0
WALK = 80.0                      # metres a minute: 3 mph
MPH = np.array([0, 55, 40, 25, 22, 19, 15, 17, 8, 10]) * 26.8224   # by class, metres a minute
EDGE = {"campus", "hospital", "kids", "cancer", "zoo", "garden", "themepark", "fairground", "college", "stadium",
        "ballpark", "soccer", "minorballpark", "springtraining"}
CLS = {"campus": {"university", "college"}, "hospital": {"hospital"}, "kids": {"hospital"}, "cancer": {"hospital"},
       "zoo": {"zoo"}, "garden": {"zoo", "attraction"}, "themepark": {"theme_park", "water_park"}, "fairground": {"fairground"}}
BY_CAR = {"airport", "themepark", "natpark", "racetrack", "trail", "exit", "ev", "border", "outlet", "youth", "ski", "amph",
          "fairground", "marina"}
KEEP, KEEP_MAX = 60, 90
# Mapped as terminals, but nobody lands there with a suitcase: Louisville's biggest "terminal" is the UPS hub.
NOT_PASSENGERS = re.compile(r"cargo|general aviation|\bfbo\b|fedex|\bfdx\b|\bups\b|worldport|\bdhl\b|freight|corporate|hangar|signature|atlantic aviation|"
                            r"million air\b|wilson air\b|aviation services|jet center|cutter|swift av|jetsuite|\btac air\b|former|historic|\bold\b|parking|rental car|heli|"
                            r"atlas air\b|omni air\b|prime ?air\b|bizjet|jet charter|service center|walkway|connector", re.I)
# A page about one food near one campus (/campus/<school>/<food>) needs this many confirmed places, this many with hours.
FOOD_MIN, FOOD_HOURS, FOOD_KEEP = 8, 4, 40
ASIAN = {"Chinese", "Japanese", "Korean", "Thai", "Vietnamese", "Asian", "Asian fusion", "Pan-Asian", "Sushi", "Ramen", "Dim sum", "Filipino",
         "Taiwanese", "Cantonese", "Sichuan", "Malaysian", "Indonesian", "Burmese", "Cambodian", "Laotian", "Mongolian", "Dumpling", "Poke"}
# Kinds of food people name in a search, with the map labels that answer each: a page keeps the nearest few of every one
NEEDS = {k: set(v) for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "needs.json"), encoding="utf-8"))["food"].items()}
W = {}


def open_roads(roads):
    nets = []
    for r in roads.split(";"):
        nets.append({**{x: np.load(f"{r}/{x}.npy", mmap_mode="r") for x in ("pts", "off", "k", "fl")},
                     "tiles": {int(t): (int(a), int(b)) for t, a, b in np.load(r + "/tiles.npy")}})
    return nets


def prepare(raw, folder):
    """Every page with the places around it. The two million pairs go to `folder` as flat arrays, which the workers map
    into memory together: a copy in each of them filled the machine."""
    R = pickle.load(open(raw, "rb"))
    for x in ("own", "rest"):
        R.pop(x, None)      # for the other scripts
    P = R["places"]
    # each page's name, to match it with its outline when the page's point sits just outside it
    data = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
    names = {}
    for f in ("campuses", "campuses-more", "campuses-third"):
        names.update({"campus/" + c["s"]: c["n"] for c in json.load(open(f"{data}/{f}.json", encoding="utf-8"))})
    # with a venue's other names, since the map can still have the old one
    venues = json.load(open(data + "/near-points.json", encoding="utf-8"))
    names.update({"near/" + v["s"]: " ".join([v["n"], *v.get("aka", [])]) for v in venues})
    code = {"near/" + v["s"]: v["code"] for v in venues if v.get("code")}
    # an old or undated line in a city's inspection file, with nothing else behind it, does not show a place is open
    weak = {i for i, p in enumerate(P) if not p["ver"] & 14 and (p["vd"] or "") < "2025-07"}
    at, pages = 0, {}
    for k, v in R["pages"].items():
        c = [c for c in v.pop("c") if c[0] not in weak]
        v["i"], v["m"], v["code"] = np.array([a for a, _ in c], np.int32), np.array([b for _, b in c], np.float64), code.get(k)
        pages[k] = {"lat": v["lat"], "lng": v["lng"], "k": v["k"], "n": names.get(k, ""), "at": [at, at + len(c)]}
        at += len(c)
    np.save(folder + "/i.npy", np.concatenate([v["i"] for v in R["pages"].values()]))
    np.save(folder + "/m.npy", np.concatenate([v["m"] for v in R["pages"].values()]))
    np.save(folder + "/ll.npy", np.array([(p["lat"], p["lng"]) for p in P]))
    with open(folder + "/pages.json", "w", encoding="utf-8") as f:
        json.dump(pages, f)
    return R


def init(folder, roads, outlines, terminals):
    import pyarrow.parquet as pq
    import shapely
    with open(folder + "/pages.json", encoding="utf-8") as f:
        W["pages"] = json.load(f)
    W["i"], W["m"], W["ll"] = (np.load(f"{folder}/{x}.npy", mmap_mode="r") for x in ("i", "m", "ll"))
    W["nets"] = open_roads(roads)
    t = pq.read_table(outlines).to_pydict()
    W["cls"], W["on"], W["g"] = t["cls"], t["name"], shapely.from_wkb(t["g"])
    W["tree"] = shapely.STRtree(W["g"])
    W["term"] = [t for t in json.load(open(terminals, encoding="utf-8")) if not NOT_PASSENGERS.search(t[2] or "")]
    # campuses the map has no outline of, drawn around their mapped buildings (data/campus-locations.json)
    fix = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "campus-locations.json"), encoding="utf-8"))
    W["edge"] = {"campus/" + s: shapely.MultiPoint([(lng, lat) for lat, lng in v["edge"]]).convex_hull for s, v in fix.items() if isinstance(v, dict) and v.get("edge")}


def load_roads(lat, lng, miles):
    """Every road and path segment in the tiles within `miles` of a point."""
    dla, dlo = miles / 69.0, miles / (69.17 * math.cos(math.radians(lat)))
    segs = []
    for a in range(int(math.floor((lat - dla) / T)), int(math.floor((lat + dla) / T)) + 1):
        for b in range(int(math.floor((lng - dlo) / T)), int(math.floor((lng + dlo) / T)) + 1):
            for net in W["nets"]:
                r = net["tiles"].get(a * 100000 + b)
                if r:
                    segs.append((net, *r))
    if not segs:
        return None
    k = np.concatenate([w["k"][a:b] for w, a, b in segs])
    fl = np.concatenate([w["fl"][a:b] for w, a, b in segs])
    pts = np.concatenate([np.asarray(w["pts"][w["off"][a]:w["off"][b]]) for w, a, b in segs])
    n = np.concatenate([np.diff(w["off"][a:b + 1]) for w, a, b in segs]).astype(np.int64)
    return k, fl, pts, n


def graph(net, ok, lat, drive):
    from scipy.sparse import csr_matrix
    k, fl, pts, n = net
    seg = np.repeat(np.arange(len(n)), n)
    use = ok[seg]
    p, s = pts[use], seg[use]
    key = (p[:, 0].astype(np.int64) << 32) ^ (p[:, 1].astype(np.int64) & 0xFFFFFFFF)
    u, first, inv = np.unique(key, return_index=True, return_inverse=True)
    xy = p[first] / 1e7
    same = s[1:] == s[:-1]
    a, b, ss = inv[:-1][same], inv[1:][same], s[1:][same]
    m_lng = 111_320.0 * math.cos(math.radians(lat))
    d = np.hypot((xy[a, 0] - xy[b, 0]) * m_lng, (xy[a, 1] - xy[b, 1]) * M_LAT) + 0.01
    if drive:
        v = MPH[np.minimum(k[ss], 9)]
        v = np.where((fl[ss] & 4) > 0, np.minimum(v, 28 * 26.8224), v)
        w = d / v
        fwd, back = (fl[ss] & 64) == 0, (fl[ss] & 32) == 0
        r = np.r_[a[fwd], b[back]]; c = np.r_[b[fwd], a[back]]; w = np.r_[w[fwd], w[back]]
    else:
        w = d / np.where(k[ss] == 12, WALK / 2, WALK)
        r, c, w = np.r_[a, b], np.r_[b, a], np.r_[w, w]
    o = np.lexsort((w, c, r)); r, c, w = r[o], c[o], w[o]
    keep = np.r_[True, (r[1:] != r[:-1]) | (c[1:] != c[:-1])]
    g = csr_matrix((w[keep], (r[keep], c[keep])), shape=(len(u), len(u)))
    return g, xy


def snap(xy, lat, ll, big):
    """Nearest usable point of the network to each place, and the metres to it. A path or street that dead-ends in a
    scrap of the map nobody can leave (fewer than 200 points) is not used."""
    from scipy.spatial import cKDTree
    m_lng = 111_320.0 * math.cos(math.radians(lat))
    idx = np.flatnonzero(big)
    tree = cKDTree(np.c_[xy[idx, 0] * m_lng, xy[idx, 1] * M_LAT])
    d, i = tree.query(np.c_[ll[:, 1] * m_lng, ll[:, 0] * M_LAT])
    return idx[i], d


def starts(xy, lat, ll, big, slack):
    """Where a car trip can begin: every point of the road network about as close as the closest one. One point alone
    can sit on the wrong side of a divided road, or past the ramp, and send the trip to the next exit and back."""
    from scipy.spatial import cKDTree
    m_lng = 111_320.0 * math.cos(math.radians(lat))
    idx = np.flatnonzero(big)
    tree = cKDTree(np.c_[xy[idx, 0] * m_lng, xy[idx, 1] * M_LAT])
    q = np.c_[ll[:, 1] * m_lng, ll[:, 0] * M_LAT]
    d, _ = tree.query(q)
    near = tree.query_ball_point(q, d + slack)
    return idx[sorted({i for l in near for i in l})]


def reach(g, xy, lat, src, limit):
    from scipy.sparse.csgraph import dijkstra
    return dijkstra(g, directed=True, indices=src, min_only=True, limit=limit) if len(src) else np.full(len(xy), np.inf)


def outline(kind, lat, lng, name):
    import shapely
    want = CLS.get(kind, {"stadium"})
    pt = shapely.Point(lng, lat)
    hits = [j for j in W["tree"].query(pt.buffer(0.0009), predicate="intersects") if W["cls"][j] in want]
    words = lambda s: {w for w in re.sub(r"[^a-z ]", " ", (s or "").lower()).split() if len(w) > 3} - {
        "university", "college", "community", "state", "hospital", "medical", "center", "campus", "health", "institute"}
    mine = [j for j in hits if W["g"][j].contains(pt) or words(W["on"][j]) & words(name)]
    if not mine:
        return None
    sqmi = lambda j: W["g"][j].area * 69 * 69.17 * math.cos(math.radians(lat))
    # the outline with the page's own name before a bigger one around it: Simmons stands inside Boston's medical district, Magic
    # Kingdom inside the resort. One of less than two and a half acres is a building.
    own = words(name)
    fit = lambda j: round(len(words(W["on"][j]) & own) / max(1, len(words(W["on"][j]) | own)), 3) if sqmi(j) > .004 else 0
    j = max(mine, key=lambda j: (fit(j), W["g"][j].area))
    return (W["g"][j], sqmi(j)) if sqmi(j) < 12 else None


def mainland(g):
    """The points of the largest part of the network."""
    from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(g, directed=True, connection="strong")
    return lab == np.bincount(lab).argmax()


def components(g, both_ways=False):
    """The points of the network that belong to a real part of it. For driving, a part you can both reach and leave:
    a trip that starts on a one-way stub or an exit lane with nowhere to go would find nothing."""
    from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(g, directed=both_ways, connection="strong" if both_ways else "weak")
    size = np.bincount(lab)
    return size[lab] >= (max(200, size.max() * 0.02) if both_ways else 200)


def work(key):
    import shapely
    pg = W["pages"][key]
    lat, lng, kind = pg["lat"], pg["lng"], pg["k"]
    ids, mi = (np.array(W[x][slice(*pg["at"])]) for x in ("i", "m"))
    n = len(ids)
    wk, ed, dr = (np.full(n, np.inf) for _ in range(3))
    info = {}
    if n:
        ll = W["ll"][ids]
        near = mi <= 1.7
        net = load_roads(lat, lng, 1.6)
        if net is not None and near.any():
            k, fl = net[0], net[1]
            g, xy = graph(net, (k > 1) & (k < 16) & ((fl & 1) == 0), lat, False)
            big = components(g)
            if big.any():
                at, gap = snap(xy, lat, ll[near], big)
                s0, d0 = snap(xy, lat, np.array([[lat, lng]]), big)
                t = reach(g, xy, lat, s0, 45)[at] + (gap + d0[0]) / WALK
                wk[near] = np.where(gap < 250, t, np.inf)
                drawn = W["edge"].get(key)
                poly = (drawn, 0) if drawn is not None else outline(kind, lat, lng, pg.get("n")) if kind in EDGE else None
                if poly:
                    shapely.prepare(poly[0])
                    m = 0.00012
                    x0, y0, x1, y1 = poly[0].bounds
                    box = np.flatnonzero((xy[:, 0] >= x0 - m) & (xy[:, 0] <= x1 + m) & (xy[:, 1] >= y0 - m) & (xy[:, 1] <= y1 + m) & big)
                    inside = box[shapely.contains_xy(poly[0].buffer(m), xy[box, 0], xy[box, 1])]
                    if len(inside):
                        t = reach(g, xy, lat, inside, 45)[at] + gap / WALK
                        t = np.where(shapely.contains_xy(poly[0], ll[near][:, 1], ll[near][:, 0]), 0, t)
                        ed[near] = np.where(gap < 250, t, np.inf)
                        if poly[1]:
                            info["acres"] = round(poly[1] * 640)
        # as far as the list reaches: 3.4 miles, or up to 12 where little is close
        net = load_roads(lat, lng, max(3.3, min(float(mi.max()) + 0.5, 12.5)))
        if net is not None:
            k, fl = net[0], net[1]
            g, xy = graph(net, (k <= 9) & ((fl & 2) == 0), lat, True)
            big = components(g, True)
            if big.any():
                src = np.array([[lat, lng]])
                if kind == "airport":
                    tm = [o for o in W["term"] if math.hypot((o[0] - lat) * 69, (o[1] - lng) * 69 * math.cos(math.radians(lat))) < 3.4]
                    if tm:
                        top = max(o[3] for o in tm)
                        src = np.array([[o[0], o[1]] for o in tm if o[3] >= top * 0.12]); info["term"] = len(src)
                s0 = starts(xy, lat, src, big, 300 if kind == "exit" else 90)
                at, gap = snap(xy, lat, ll, big)
                t = reach(g, xy, lat, s0, 40)[at]
                # the middle of a theme park is served by one-way service roads: leave from the public road instead
                if kind == "themepark" and (t <= 10).sum() < 0.5 * (mi <= 1).sum():
                    t = reach(g, xy, lat, starts(xy, lat, src, big, 450), 40)[at]
                # a campus whose own roads join no public road on the map (Embry-Riddle in Prescott): leave from the nearest one that does
                close = mi <= 3.4
                if kind == "campus" and np.isfinite(t[close]).sum() < 0.5 * close.sum():
                    main = mainland(g)
                    if snap(xy, lat, src, main)[1].min() < 1000:
                        t2 = reach(g, xy, lat, starts(xy, lat, src, main, 90), 40)[at]
                        if np.isfinite(t2).sum() > np.isfinite(t).sum():
                            t = t2
                dr = np.where(gap < 300, t, np.inf)
    return key, wk, ed, dr, info


# ---- hours ----------------------------------------------------------------
def spans(enc):
    """[[(open, close), ...] or None if not stated, ...] Monday first, in quarter hours."""
    if not enc:
        return None
    days = enc.split(",")
    if len(days) == 1:
        days = days * 7
    out = []
    for d in days:
        if d == "?":
            out.append(None)
        elif d in ("x", ""):
            out.append([])
        else:
            v = [tuple(int(x) for x in s.split("-")) for s in d.split("+")]
            # "11 AM to 10 AM the next day" is a slip for 10 PM: unknown, not late (lib/around.js does the same)
            # and so is the same slip cut in two at midnight ("midnight to 7 AM and 10 AM to midnight")
            out.append(None if any(b > 120 and b - a < 95 for a, b in v) or len(v) > 1 and v[0][0] == 0 and v[0][1] > 24 and v[-1][1] >= 96 else v)
    return out if len(out) == 7 else None


def traits(p):
    h = spans(p["hrs"])
    t = {"h24": False, "late": 0, "early": 0, "sun": None}
    if h:
        known = [d for d in h if d is not None]
        t["h24"] = len(known) >= 5 and all(any(b - a >= 95 for a, b in d) for d in known)
        t["late"] = sum(1 for d in known if d and max(b for a, b in d) >= 92)      # nights open to 11 PM or later
        t["mid"] = sum(1 for d in known if d and max(b for a, b in d) >= 96)       # nights open to midnight or later
        t["early"] = sum(1 for d in known if d and min(a for a, b in d) <= 28)     # mornings open by 7
        t["sun"] = None if h[6] is None else bool(h[6])
    return t


def row_of(p):
    return [p["n"], p["lab"] or "", p["st"], p["loc"], p["reg"], p["zip"], p["lat"], p["lng"], p["g"] or "",
            1 if p["chain"] else 0, p["ver"], p["vd"], p["hrs"], p["price"], p["fl"], p["seats"], p["ph"],
            {"restaurant": 0, "casual_eatery": 1, "fast_food_restaurant": 2, "cafe": 3}.get(p["cat"], 0)]


def area_row(p, mi, walk, drive):
    num = lambda x: -1 if not np.isfinite(x) else int(max(1, round(x)))
    return row_of(p) + [round(mi * 100), num(walk), num(drive)]


def main():
    raw, roads, outlines, terminals, out = sys.argv[1:6]
    prefix = sys.argv[6] if len(sys.argv) > 6 else ""
    t0 = time.time()
    folder = tempfile.mkdtemp(prefix="travel-", dir=os.path.dirname(os.path.abspath(raw)))
    R = prepare(raw, folder)
    P = R["places"]
    tr = [traits(p) for p in P]
    keys = [k for k in R["pages"] if k.startswith(prefix)]
    pages, used, foods, ten, areas = {}, {}, {}, {}, {}
    pairs = defaultdict(list)
    # the campus-by-food pages the site has had; one that no longer has enough places folds into its campus page
    for x in json.load(open(out + "/campus-food-pairs.json", encoding="utf-8"))["pairs"]:
        campus, food = x.split("/")
        pairs["campus/" + campus].append(food)
    # neighbouring pages one after another, so the workers' road tiles stay in memory
    keys.sort(key=lambda k: (int(R["pages"][k]["lat"] / T), R["pages"][k]["lng"]))
    procs = int(os.environ.get("PROCS", "10"))
    # airports first: a counter in the terminal is no place to go to from anywhere else either
    first = [k for k in keys if R["pages"][k]["k"] == "airport"]
    then, gates = [k for k in keys if R["pages"][k]["k"] != "airport"], np.array([], np.int32)
    with Pool(procs, init, (folder, roads, outlines, terminals)) as pool:
        for i, (key, wk, ed, dr, info) in enumerate(itertools.chain(pool.imap_unordered(work, first, chunksize=4), pool.imap_unordered(work, then, chunksize=8))):
            pg = R["pages"][key]
            if pg["k"] == "airport":
                gates = np.union1d(gates, pg["i"][at_airport(pg, wk, dr, P)])
            elif np.isin(pg["i"], gates).any():
                out_there = ~np.isin(pg["i"], gates)
                pg.update(i=pg["i"][out_there], m=pg["m"][out_there])
                wk, ed, dr = wk[out_there], ed[out_there], dr[out_there]
            if key.startswith("area/"):
                areas[key[5:]] = [area_row(P[j], mi, wk[i], dr[i]) for i, (j, mi) in enumerate(zip(R["pages"][key]["i"].tolist(), R["pages"][key]["m"].tolist()))]
                continue
            pages[key] = finish(R["pages"][key], wk, ed, dr, info, P, tr, used)
            if key.startswith("campus/"):
                ten[key[7:]] = [j for j in R["pages"][key]["i"][np.round(np.minimum(wk, ed)) <= 10].tolist() if P[j]["ver"] & 14]
            for food in pairs.get(key, []):
                fits = (lambda p: p["lab"] in ASIAN or p["tax"] == "noodle_restaurant") if food == "asian-food" else (lambda p: p["g"] == food)
                c = R["pages"][key]["i"].tolist()
                mine = [i for i in range(len(c)) if fits(P[c[i]])]
                if len(mine) >= FOOD_MIN:
                    got = finish({**R["pages"][key], "i": R["pages"][key]["i"][mine], "m": R["pages"][key]["m"][mine]}, wk[mine], ed[mine], dr[mine], info, P, tr, None, pages[key]["how"])
                    if got["n"] >= FOOD_MIN and got["hrs"] >= FOOD_HOURS:
                        ids = [c[i] for i in mine]
                        for r in got["p"]:
                            r[0] = used.setdefault(ids[r[0]], len(used))
                        foods[key + "/" + food] = got
            if i % 800 == 799:
                print(i + 1, f"{time.time() - t0:.0f}s", flush=True)
    shutil.rmtree(folder, ignore_errors=True)
    # a place keeps the number it had in the last run, so a small change in the data is a small change in the files
    name = lambda r: (r[0], r[1], r[2], r[6], r[7])
    was = defaultdict(list)
    if os.path.exists(out + "/places.json"):
        for i, r in enumerate(json.load(open(out + "/places.json", encoding="utf-8"))["rows"]):
            was[name(r)].append(i)
    old = lambda k: k.pop(0) if k else 1 << 40
    order = sorted(used, key=lambda j: (old(was[name(row_of(P[j]))]), used[j]))
    num = {used[j]: k for k, j in enumerate(order)}
    for pg in itertools.chain(pages.values(), foods.values()):
        for r in itertools.chain(pg["p"], pg.get("x", [])):
            r[0] = num[r[0]]
    rows = [row_of(P[j]) for j in order]
    src = f"Overture Maps Foundation, places release {R['release']}"
    with open(out + "/places.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(src) + ', "rows": [\n' + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]}\n")
    with open(out + "/around.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(src) + ', "pages": {\n' + ",\n".join(
            json.dumps(k) + ": " + json.dumps(pages[k], ensure_ascii=False, separators=(",", ":")) for k in sorted(pages)) + "\n}}\n")
    with open(out + "/campus-food.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(src) + ', "pages": {\n' + ",\n".join(
            json.dumps(k) + ": " + json.dumps(foods[k], ensure_ascii=False, separators=(",", ":")) for k in sorted(foods)) + "\n}}\n")
    # Every place of a region's towns (data/regions.json): the same fields as places.json, then hundredths of a mile and
    # minutes on foot and by car from the town's own point.
    if areas:
        with open(out + "/region-places.json", "w", encoding="utf-8", newline="\n") as f:
            f.write('{"source": ' + json.dumps(src) + ', "areas": {\n' + ",\n".join(
                json.dumps(k) + ": [\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in areas[k]) + "\n]" for k in sorted(areas)) + "\n}}\n")
    if not prefix:
        college_cities(ten, P, tr, out, src)
    print("pages", len(pages), "places", len(rows), "campus foods", len(foods), "of", sum(map(len, pairs.values())), f"{time.time() - t0:.0f}s", flush=True)


BOROUGH = {"brooklyn", "bronx", "the bronx", "queens", "staten island", "flushing", "jamaica", "bayside", "long island city", "forest hills", "far rockaway", "riverdale", "throggs neck", "new york city"}
def inside_airports(out):
    """(name, street) of everything around.json has inside an airport, for the figures about whole cities."""
    A, W = (json.load(open(f"{out}/{f}.json", encoding="utf-8")) for f in ("around", "places"))
    return {(W["rows"][r[0]][0], W["rows"][r[0]][2]) for a in A["pages"].values() for r in a["p"] if len(r) > 5}


def college_cities(ten, P, tr, out, src):
    """The places within a 10-minute walk of at least one campus, city by city, each counted once however many campuses it
    is near, without those only an inspection file vouches for (see `even`). For the ranking of college cities; written to
    data/college-cities.json."""
    data = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
    J = lambda f: json.load(open(f"{data}/{f}.json", encoding="utf-8"))
    gone = set(J("merged")["pages"]) | set(J("parked")["pages"])
    def town(t):
        t = re.sub(r"[^a-z ]", " ", t.lower().replace("'", ""))
        for a, b in (("saint", "st"), ("mount", "mt"), ("fort", "ft")):
            t = re.sub(rf"\b{a}\b", b, t)
        return " ".join(t.split())
    slug = {(town(c["c"]), c["r"]): c["s"] for c in J("us-cities")}
    by = defaultdict(list)
    for f in ("campuses", "campuses-more", "campuses-third"):
        for c in J(f):
            if "/campus/" + c["s"] in gone or not ten.get(c["s"]):
                continue
            s = slug.get(("new york" if c["r"] == "NY" and c["c"].lower() in BOROUGH else town(c["c"]), c["r"]))
            if s and c["s"] not in by[s]:
                by[s].append(c["s"])
    res = {}
    for s, cs in by.items():
        ids = set().union(*(ten[c] for c in cs))
        if len(ids) >= 20:
            res[s] = {"n": len(ids), "ind": sum(1 for i in ids if not P[i]["chain"]), "late": sum(1 for i in ids if tr[i]["late"] >= 4),
                      "hrs": sum(1 for i in ids if P[i]["hrs"]), "c": sorted(([c, len(ten[c])] for c in cs), key=lambda x: -x[1])}
    with open(out + "/college-cities.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(src) + ', "cities": {\n' + ",\n".join(
            json.dumps(s) + ": " + json.dumps(res[s], separators=(",", ":")) for s in sorted(res)) + "\n}}\n")
    print("college cities", len(res))


# ---- an airport's own food ------------------------------------------------
# A counter in the terminal is not somewhere to drive to, and a diner on the street outside is not "at the airport" (Dec 29, 2026). A place belongs
# to the airport when its address names a terminal, a gate or one of the airport's own roads, when it is a short walk from the terminals' curb, or when
# it shares its door with one of those.
AT_GATE = re.compile(r"^1 (?:airport|terminal) |\b(?:terminal|concourse|gate|satellite)s?(?:[ -]{1,3}[a-z]\d{0,3}|[ -]{0,3}\d{1,3}[a-z]?)\b|\b[a-z] (?:concourse|gates|terminal)\b|"
                     r"\b(?:main|international|domestic|north|south|east|west|central) (?:terminal|concourse)\b(?! (?:dr|drive|rd|road|way|wy|cir|circle|pkwy|access|blvd|ave|st|ln|loop|pl|plaza|market)\b)|"
                     r"\b(?:departures|arrivals|airside|pre-? ?security|post-? ?security|baggage claim)\b", re.I)
IN_NAME = re.compile(r"\b(?:terminal|concourse|gate)(?:[ -]{1,3}[a-z]\d{0,3}|[ -]{0,3}\d{1,3}[a-z]?)$|\binternational airport$", re.I)
OWN_ROADS = {
    "ATL": r"terminal p|spine r|cargo service",
    "DFW": r"aviation (?:dr|way)|international p|airfield",
    "DEN": r"pe[nñ]a",
    "ORD": r"o'?hare|bessie coleman",
    "LAX": r"world w",
    "LAS": r"wayne newton",
    "MCO": r"jeff fuqua|^9\d{3} airport b",
    "MCI": r"kansas city b|international sq",
    "CVG": r"terminal d",
    "BHM": r"messer airport",
    "GEG": r"airport d",
    "GSP": r"gsp d",
    "MSY": r"terminal d|^1 airline d",
    "JFK": r"terminal d",
    "CLT": r"birmingham p",
    "PHX": r"sky harbor",
    "EWR": r"newark int|brewster|earhart",
    "SFO": r"international loop|domestic term|mcdonnell",
    "IAH": r"terminal r",
    "BOS": r"harborside|terminal d|transportation w",
    "FLL": r"terminal d",
    "MSP": r"glumack",
    "DTW": r"gateway p|rogell",
    "PHL": r"essington",
    "SLC": r"terminal d",
    "BWI": r"friendship r",
    "DCA": r"smith b|aviation c",
    "IAD": r"saarinen|autopilot",
    "TPA": r"george j",
    "BNA": r"terminal d",
    "AUS": r"presidential b",
    "DAL": r"kelleher|braniff",
    "HNL": r"rodgers",
    "STL": r"lambert int",
}
def at_airport(pg, wk, dr, P):
    """Which of an airport page's candidates are inside the airport itself."""
    own = OWN_ROADS.get(pg.get("code"))
    own = own and re.compile(own, re.I)
    ps, mi = [P[i] for i in pg["i"].tolist()], pg["m"]
    door = [(lambda n, s: (n[0], s) if n and s else None)(re.match(r"\d+", p["st"]), street(p["st"])) for p in ps]
    here = np.array([bool(mi[i] <= 2.5 and (AT_GATE.search(p["st"]) or IN_NAME.search(p["n"]))
                          or mi[i] <= 1.6 and (own and own.search(p["st"]) or dr[i] == 0 or wk[i] <= 4 and dr[i] <= 1)) for i, p in enumerate(ps)], bool)
    doors = {door[i] for i in np.flatnonzero(here) if door[i]}
    return here | np.array([bool(mi[i] <= 3 and door[i] in doors) for i in range(len(ps))], bool)


def finish(pg, wk, ed, dr, info, P, tr, used, how=None):
    """The list a page shows and the counts it quotes, from every candidate. `how` fixes the group for a page about one
    food, which counts within the same reach as its campus page; its rows come back numbered within the candidates.
    An airport's own food is in no count: its rows come last, with a 1 at the end."""
    if pg["k"] == "airport" and how is None and "out" not in pg and len(pg["i"]):
        here = at_airport(pg, wk, dr, P)
        if here.any():
            got = finish({**pg, "out": 1, "i": pg["i"][~here], "m": pg["m"][~here]}, wk[~here], ed[~here], dr[~here], info, P, tr, used)
            num = lambda x: -1 if not np.isfinite(x) else int(max(1, round(x))) if x > 0 else 0
            for j in sorted(np.flatnonzero(here).tolist(), key=lambda j: (dr[j], pg["m"][j])):
                got["p"].append([used.setdefault(int(pg["i"][j]), len(used)), round(float(pg["m"][j]) * 100), num(wk[j]), num(ed[j]), num(dr[j]), 1])
            return got
    ids, mi = pg["i"].tolist(), pg["m"].tolist(); n = len(ids)
    # in whole minutes, as the pages print them: what is listed as a 5-minute drive is counted within a 5-minute drive
    wk, ed, dr = (np.where(np.isfinite(x) & (x > 0), np.maximum(1, np.round(x)), x) for x in (wk, ed, dr))
    by_car = pg["k"] in BY_CAR
    foot = np.minimum(wk, ed) if by_car is False else wk
    drive = dr.tolist()
    walkable = [i for i in range(n) if foot[i] <= 20]
    # the group a page's facts describe: a 20-minute walk, or a 10-, 15- or 20-minute drive where few walk
    one = how is not None
    if one:
        base = walkable if how == "w20" else [i for i in range(n) if drive[i] <= int(how[1:])]
    elif not by_car and len(walkable) >= 25:
        base, how = walkable, "w20"
    else:
        base, how = [i for i in range(n) if drive[i] <= 10], "d10"
        if len(base) < 25:
            base, how = [i for i in range(n) if drive[i] <= 15], "d15"
        if len(base) < 15 and sum(1 for x in drive if x <= 20) >= 15:
            base, how = [i for i in range(n) if drive[i] <= 20], "d20"
    rank = (lambda i: (drive[i], mi[i])) if how != "w20" else (lambda i: (foot[i], mi[i]))
    order = sorted(range(n), key=rank)
    lim = (lambda i: drive[i] <= 20) if how != "w20" else (lambda i: foot[i] <= 30)
    pick = [i for i in order if lim(i)][:FOOD_KEEP if one else KEEP]
    if len(pick) < 25 and not one:
        pick = order[:25]
    have = set(pick)
    t = lambda i: tr[ids[i]]
    p = lambda i: P[ids[i]]
    for test, m in ((lambda i: t(i)["h24"], 5), (lambda i: t(i)["late"] >= 4, 8), (lambda i: t(i).get("mid", 0) >= 3, 6),
                    (lambda i: t(i)["early"] >= 5, 8), (lambda i: p(i)["fl"] & 1, 6), (lambda i: p(i)["g"] == "coffee", 6),
                    (lambda i: p(i)["fl"] & 8, 6), (lambda i: p(i)["seats"] >= 100, 4),
                    (lambda i: p(i)["cat"] == "restaurant" and not p(i)["chain"] and p(i)["hrs"], 10)):
        got = sum(1 for i in pick if test(i))
        for i in order:
            if one or got >= m or len(pick) >= KEEP_MAX:
                break
            if i not in have and lim(i) and test(i):
                pick.append(i); have.add(i); got += 1
    pick.sort(key=rank)
    num = lambda x: -1 if not np.isfinite(x) else int(max(1, round(x))) if x > 0 else 0
    rows = []
    for i in pick:
        rows.append([i if one else used.setdefault(ids[i], len(used)), round(mi[i] * 100), num(wk[i]), num(ed[i]), num(dr[i])])
    # how many of each kind of food people ask for by name are in the group the page describes, how many of them are not chains and
    # how many are open to 11 PM most nights; and, beyond the page's list, the nearest three of each and the nearest three with waiters that are nobody's chain
    nd, more, group = {}, [], set(base)
    for need, labels in ({} if one else NEEDS).items():
        js = [i for i in order if lim(i) and p(i)["lab"] in labels]
        if js:
            js_in = [i for i in js if i in group]
            nd[need] = [len(js_in), sum(1 for i in js_in if not p(i)["chain"]), sum(1 for i in js_in if traits(p(i))["late"] >= 4)]
            for i in js[:3] + [i for i in js if not p(i)["chain"] and p(i)["cat"] == "restaurant"][:3]:
                if i not in have:
                    more.append(i); have.add(i)
    more = [[used.setdefault(ids[i], len(used)), round(mi[i] * 100), num(wk[i]), num(ed[i]), num(dr[i])] for i in sorted(more, key=rank)]
    hrs = [i for i in base if p(i)["hrs"]]
    labs, streets, guide = Counter(), tally(street(p(i)["st"]) for i in base), {}
    for i in base:
        if p(i)["lab"]:
            labs[p(i)["lab"]] += 1; guide.setdefault(p(i)["lab"], p(i)["g"] or "")
    c = lambda f: sum(1 for i in base if f(i))
    # the street with the most of what is within 5 and within 10 minutes on foot: a ranking of ten-minute walks named Syracuse's Salina St,
    # twenty minutes off and downtown, for Marshall St (Dec 29, 2026)
    top = lambda m: next((a for a, k in tally(street(p(i)["st"]) for i in range(n) if foot[i] <= m and p(i)["ver"] & 14).most_common(1) if k >= 3), "")
    return {"how": how, "n": len(base), "p": rows, **info, **({"top": [top(5), top(10)]} if pg["k"] == "campus" and not one else {}),
            "w": [int(sum(foot <= m)) for m in (5, 10, 15, 20)] if n else [0] * 4,
            "wc": [int(sum(wk <= m)) for m in (5, 10, 15, 20)] if n else [0] * 4,
            "d": [sum(1 for x in drive if x <= m) for m in (5, 10, 15)],
            **({} if one else {"ev": even(foot, drive, base, ids, P)}),
            "m": [sum(1 for x in mi if x <= m) for m in (0.5, 1, 3)], "edge": int(np.isfinite(ed).any()) if n else 0,
            "hrs": len(hrs), "ins": c(lambda i: p(i)["ver"] & 1), "own": c(lambda i: p(i)["ver"] & 4),
            "brd": c(lambda i: p(i)["ver"] & 2 and not p(i)["ver"] & 5),
            "kept": c(lambda i: not p(i)["ver"] & 7),
            "ind": c(lambda i: not p(i)["chain"]), "ff": c(lambda i: p(i)["cat"] == "fast_food_restaurant"),
            "cof": c(lambda i: p(i)["g"] == "coffee"), "h24": c(lambda i: t(i)["h24"]), "late": c(lambda i: t(i)["late"] >= 4),
            "mid": c(lambda i: t(i).get("mid", 0) >= 3), "early": c(lambda i: t(i)["early"] >= 5),
            "sun": c(lambda i: t(i)["sun"] is True), "dt": c(lambda i: p(i)["fl"] & 1), "res": c(lambda i: p(i)["fl"] & 8),
            "cu": [[l, k, guide[l]] for l, k in labs.most_common(12)], "kinds": len(labs),
            **({} if one else {"nd": nd, "x": more}),
            "st": [[s, k] for s, k in streets.most_common(4) if k >= 3]}


def even(foot, drive, base, ids, P):
    """The same counts without the places only an inspection file vouches for. A few cities and states publish those files
    and most do not, so a ranking that used them would favour the places that do: rankings read these instead."""
    ok = [bool(P[i]["ver"] & 14) for i in ids]
    return {"w": [sum(1 for i, t in enumerate(foot) if t <= m and ok[i]) for m in (5, 10, 15, 20)],
            "d": [sum(1 for i, t in enumerate(drive) if t <= m and ok[i]) for m in (5, 10, 15)],
            "n": sum(1 for i in base if ok[i]), "ind": sum(1 for i in base if ok[i] and not P[ids[i]]["chain"])}


SUF = {"street": "St", "st": "St", "avenue": "Ave", "ave": "Ave", "av": "Ave", "boulevard": "Blvd", "blvd": "Blvd", "road": "Rd", "rd": "Rd", "drive": "Dr", "dr": "Dr", "lane": "Ln", "ln": "Ln",
       "parkway": "Pkwy", "pkwy": "Pkwy", "highway": "Hwy", "hwy": "Hwy", "place": "Pl", "pl": "Pl", "court": "Ct", "ct": "Ct", "square": "Sq", "sq": "Sq", "plaza": "Plaza", "plz": "Plaza", "circle": "Cir", "cir": "Cir",
       "terrace": "Ter", "ter": "Ter", "trail": "Trail", "trl": "Trail", "pike": "Pike", "loop": "Loop", "expressway": "Expy", "expy": "Expy", "freeway": "Fwy", "fwy": "Fwy", "way": "Way", "wy": "Way", "pky": "Pkwy", "row": "Row", "walk": "Walk",
       "mall": "Mall", "crossing": "Crossing", "xing": "Crossing", "turnpike": "Tpke", "tpke": "Tpke", "causeway": "Causeway", "cswy": "Causeway", "route": "Route", "rte": "Route"}
ORD = {"first": "1st", "second": "2nd", "third": "3rd", "fourth": "4th", "fifth": "5th", "sixth": "6th", "seventh": "7th", "eighth": "8th", "ninth": "9th", "tenth": "10th"}
CMP = {"n": "North", "s": "South", "e": "East", "w": "West", "ne": "", "nw": "", "se": "", "sw": "", "north": "North", "south": "South", "east": "East", "west": "West"}
FULL = {"N": "North", "S": "South", "E": "East", "W": "West", "NE": "Northeast", "NW": "Northwest", "SE": "Southeast", "SW": "Southwest"}
NUM = re.compile(r"\d+[A-Za-z]?$")
KINDS = set(SUF.values())
SMALL = {"of", "the", "to", "and", "de", "del", "la", "las", "los", "el", "y"}


# A road with a number is written a dozen ways ("Us Highway 41 S", "US-41 Frontage Rd", "State Rt 17", "Illinois Route 59", "IH 35 N", "24 Hwy"), with a
# unit, a town or a center after it ("US 9 C107", "Highway 51 Madison"). The kind of road and its number say it all. A bypass is a road of its own,
# and so is a business route.
EAST = "Connecticut|Delaware|Illinois|Indiana|Maine|Maryland|Massachusetts|New Hampshire|New Jersey|New York|Ohio|Pennsylvania|Rhode Island|Vermont|Virginia|West Virginia"
WEST = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Florida|Georgia|Hawaii|Idaho|Iowa|Kansas|Kentucky|Louisiana|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Mexico|North Carolina|North Dakota|Oklahoma|Oregon|South Carolina|South Dakota|Tennessee|Texas|Utah|Washington|Wisconsin|Wyoming"
KIND = [(re.compile(r"^(?:(?:[NSEW]|[NS][EW]|North|South|East|West) )?" + a.replace("@ANY@", f"(?:{EAST}|{WEST}|[A-Z]{{2}})").replace("@EAST@", EAST).replace("@WEST@", WEST)
                    + r"[ -]{0,3}(\d{1,4}(?!\d)(?:[A-Z](?![A-Z\d]))?)(?![A-Z]|-\d)(?: [NSEW](?= b))?(?: ?-?(?:(byp|bypass|by-pass|by pass)|(bus|business))\b)?(?! ?-?(?:bus|business|byp|bypass|alt|alternate|truck|spur|connector|conn|ext|extension|toll|st|street|ave|avenue|dr|drive|blvd|boulevard|ln|lane|way|cir|circle|pl|pkwy)\b)", re.I), b) for a, b in (
    (r"u ?s(?:[ -](?:hwy|highway|route|rte|rt))?", "US "),
    (r"(?:i|i ?h|interstate(?: (?:hwy|highway))?)", "I-"),
    (r"(?:farm to market(?: rd| road)?|f ?m(?: rd| road)?)", "FM "),
    (r"(?:ranch(?: to market)?(?: rd| road)?|r ?m(?: rd| road)?)", "RM "),
    (r"(?:(?:co|county|cnty) (?:rd|road)|cr)", "County Rd "),
    (r"(?:state|st) (?:rd|road)", "State Rd "),
    (r"(?:historic )?(?:@ANY@ )?(?:state |st )?(?:route|rte|rt)", "Route "),
    (r"(?:@ANY@ )?(?:state |st |trunk )?(?:hwy|highway)", "Highway "),
    (r"(?:@EAST@)", "Route "),
    (r"(?:@WEST@)", "Highway "),
    (r"s ?r", "SR "),
)]
TWO = {"9W", "11E", "11W", "19E", "19W", "25E", "25W", "31E", "31W", "35E", "35W", "45E", "45W", "49E", "49W", "70N", "70S", "99E", "99W"}      # split roads: any other N, S, E or W is a direction
ONE = {"one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9", "ten": "10"}
def numbered(r):
    r = " ".join(re.sub(r"\b(hwy|highway) (one|two|three|four|five|six|seven|eight|nine|ten)\b", lambda m: f"{m[1]} {ONE[m[2].lower()]}", r.replace(".", ""), count=1, flags=re.I).split())
    r = re.sub(r"\b(\d{2,3})bl\b", r"\1 Business", re.sub(r"\b(89|25|90) A$", r"\1A", r), flags=re.I)      # AZ-89A in Sedona, I-70BL in Grand Junction
    m = re.match(r"(\d{1,3}) (?:hwy|highway)\b", r, re.I)      # 24 Highway, around Kansas City
    if m:
        return f"Highway {m[1]}"
    for rx, kind in KIND:
        m = rx.match(r)
        if m:
            n = m[1].upper()
            if n[-1] in "NSEW" and (n not in TWO or kind == "I-" and n[:2] != "35"):
                n = n[:-1]
            return kind + n + (" Bypass" if m[2] else "" if not m[3] else " Business Loop" if kind == "I-" else " Business")
    return None


STATE2 = "A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]"
@functools.lru_cache(maxsize=None)
def street(a):
    """The street of an address, spelled one way: "14316 W MICHIGAN AVE Dearborn" and "200 Michigan Avenue" are both
    Michigan Ave. lib/modules.js (streetOf) follows the same rules."""
    a = re.sub(r"^(\d+[A-Z]?(?: [NSEW])?) (?:RM|RR)[ -](\d{3,4})\b", r"\1 Ranch Rd \2", a or "")      # RM 620 is a road, not a room
    a = re.split(r",|\s(?:ste|suite|unit|#|apt|bldg|building|fl(?!-\d|\s\d{3})|floor|rm|room|space|spc)\b\.?", a, flags=re.I)[0].strip()
    m = re.match(r"^\d+[A-Za-z]?(?:\s*-\s*(?:\d+[A-Za-z]?|[A-Za-z](?=\s)))?(?:\s+(?:[-–]\s+)?|-(?=[A-Z][a-z]{2}))(.+)$", a)      # "4100 - Newport Rd", "3510-A Main St"
    if not m:
        return None
    st = re.match(rf"^(?:[NSEW]\.?\s+)?({STATE2})[\s-](\d+[A-Z]?)\b", m[1])
    if st:
        return f"{st[1]}-{st[2]}"      # NJ-36
    no = numbered(m[1])
    if no:
        return no
    # US-98, U.S. Hwy 98 and Us Highway 98 are one road
    raw = re.sub(r"\bU ?S[\s-]*(?:hwy|highway|route|rte)?[\s-]*(\d+[A-Z]?)\b", r"US \1", m[1].replace(".", ""), count=1, flags=re.I)
    raw = re.sub(r"\b(\d+) (st|nd|rd|th)(?= (?:st|street|ave|avenue|av|rd|road|pl|place|dr|drive|ln|lane|ct|court|blvd|way)\b)", r"\1\2", raw, flags=re.I).split()      # 25 Th Ave
    w = []
    for i, x in enumerate(raw):
        nxt = raw[i + 1].lower() if i + 1 < len(raw) else ""
        after = raw[i + 2].lower() if i + 2 < len(raw) else ""
        if len(w) == 1 and w[0].lower() in ("ave", "avenue") and len(x) == 1:      # Avenue W
            w.append(x); break
        # "W 57th St" is 57th St, but West End Ave, South St and S St are streets of their own, and "E St Mary Blvd" is St Mary Blvd
        if x.lower() in CMP and not (nxt in ("end", "shore", "side") or (not w and nxt in SUF and (not after or after in CMP and not (nxt == "avenue" and len(after) == 1))) or (not w and nxt == "peachtree" and after in ("st", "street"))):
            continue
        w.append(x)
    if not w:
        return None
    if w[0].isdigit():      # a numbered grid: 12300 South, also "12300 S Draper"
        k = raw.index(w[0]) + 1
        d = CMP.get(raw[k].lower()) if k < len(raw) and not any(x.lower() in SUF for x in raw[k + 1:]) else None      # not "1000 1002 W Diversey Pkwy"
        if d or len(w) == 1:
            return f"{w[0]} {d}" if d else None
    if w[0].lower() in ("ave", "avenue", "loop") and len(w) > 1 and (len(w[1]) == 1 or NUM.match(w[1])):
        w = w[:2]
    else:
        # nothing after the word that says what kind of road it is: a town, a suite, a county
        j = next((k for k in range(1, len(w)) if w[k].lower() in SUF), None)
        if j is not None:
            if w[j].lower() == "st" and w[j - 1].lower() in ("port", "old", "mt", "fort", "ft", "new", "grand", "sault"):      # Port St Lucie Blvd
                j = next((k for k in range(j + 1, min(len(w), j + 4)) if w[k].lower() in SUF), j)
            while j + 1 < len(w) and w[j + 1].lower() in SUF:
                j += 1
            w[j] = SUF[w[j].lower()]
            if j + 2 == len(w) and NUM.match(w[j + 1]) and w[j] in ("Hwy", "Route", "Rd", "Loop"):
                j += 1
            w = w[:j + 1]
    if w[0].lower() in ("ave", "avenue") and len(w) > 1:
        w[0] = "Avenue"      # Avenue U, Avenue of the Americas
    if w[0].lower() == "pk" and len(w) > 1:
        w[0] = "Park"
    if len(w) > 1:
        w[0] = ORD.get(w[0].lower(), w[0])
    w = [x.lower() if re.match(r"\d+(st|nd|rd|th)$", x, re.I) or (i and x.lower() in SMALL) else x.capitalize() if x.lower() in SMALL or (x.isupper() and len(x) > 3) else x[0].upper() + x[1:]
         for i, x in enumerate(w)]
    s = " ".join(w)
    s = re.sub(r"^(?:US|U S) (?:Hwy|Highway|Route) (\d+\w?)$", r"US \1", s, flags=re.I)
    s = re.sub(r"^(?:[A-Z]{2} |State |St )?(?:Route|Rte) (\d+\w?)$", r"Route \1", s)
    s = re.sub(r"^(?:[A-Z]{2} |State |St )?(?:Hwy|Highway) (\d+(?:-\d+)?\w?)$", r"Highway \1", s)
    s = re.sub(r"^West Peachtree St$", "W Peachtree St", s)
    s = re.sub(r"^Pennsylvania Plaza$", "Penn Plaza", s)
    s = re.sub(r"^Rd (\d+)$", r"Road \1", s)      # Road 68 in Pasco
    m = re.match(r"([NSEW]|[NS][EW]) (Blvd|Rd|Hwy|Pkwy|Dr|Way|Ln|Cir|Ter|Fwy|Expy|Loop)$", s, re.I)      # South Blvd in Charlotte, Northwest Hwy in Dallas
    if m:
        s = f"{FULL[m[1].upper()]} {m[2]}"
    s = re.sub(r"^(?:Farm to Market(?: Rd| Road)?|Fm|F M) ?(\d+)(?: Rd| Road)?$", r"FM \1", s, flags=re.I)
    s = re.sub(r"^(?:Ranch(?: to Market)?(?: Rd| Road)?|Rm|R M) ?(\d+)(?: Rd| Road)?$", r"RM \1", s, flags=re.I)
    # every address on an interstate is on the road beside it: "I 35 Frontage Rd", "I-35 Service Rd" and "I-35" are one
    s = re.sub(r"^(?:Ih|I H|I|Interstate)[ -]{0,2}(\d+)(?: (?:Frontage|Service|Access|Feeder) Rd)?$", r"I-\1", s, flags=re.I)
    s = re.sub(r"^(US \d+\w?) (?:Frontage|Service|Access|Feeder) Rd$", r"\1", s)
    if re.match(r"(?:(?:State|County|US|Interstate|Frontage|Service|Access) )?(?:Rd|Hwy|Highway|Route)$", s):      # a kind of road, not a name
        return None
    return s if 3 <= len(s) <= 34 else None


# "Route 36", "Highway 36" and "NJ-36" on one list are one road. A county's numbers are its own.
ROAD_NO = re.compile(r"^(?:us|route|highway|hwy|loop|state (?:rd|road|route|hwy|highway)|(?!cr|rd|dr|st|ct|pl|co)[a-z]{2})[ -](\d+[a-z]?)$")
def plain(n):
    """A street's name without capitals, accents, apostrophes and hyphens: Kalākaua Ave is also written Kalakaua Ave."""
    n = re.sub(r"^(\d+) byp(?:ass)?$", r"highway \1", _plain(re.sub("[–—]", "-", n)))      # Phenix City's 280 Bypass is Highway 280
    m = ROAD_NO.match(n)
    if m:
        return "#" + m[1]
    n = re.sub(r"^(?:us|route|highway|hwy|sr|[a-z]{2})[ -](\d+[a-z]?) (bypass|business)$", r"#\1 \2", n)
    n = re.sub(r"[\s-]+", " ", n)
    n = re.sub(r"^(?:(?:dr|doctor|rev|reverend) )?(?:martin l(?:uther)? king|m l king|mlk|m l k)\b(?: (?:jr|junior))?", "mlk", n)      # Dr MLK Jr Blvd
    m = re.match(r"^([nsew]) (?=(?:end|shore|side)\b)", n)
    return CMP[m[1]].lower() + n[1:] if m else n


def _plain(n):
    return re.sub(r"[ʻ‘’'`]", "", unicodedata.normalize("NFKD", n).encode("ascii", "ignore").decode() if not n.isascii() else n).lower()


def one_off(a, b):
    """One letter more, less or different."""
    if len(a) > len(b):
        a, b = b, a
    if len(b) - len(a) > 1:
        return False
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i + (len(a) == len(b)):] == b[i + 1:]


@functools.lru_cache(maxsize=None)
def also():
    return json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "road-names.json"), encoding="utf-8"))["also"]


def one_name(names):
    """Each spelling in a list of streets, and the one to print for it. Capitals, accents and apostrophes apart they are one street, and an
    address that says only "Euclid" is on Euclid St where the list has one. lib/modules.js (oneName) follows the same rules."""
    by, ends = {}, {}
    for n, v in Counter(n for n in names if n).items():
        by.setdefault(plain(n), Counter())[n] += v
    size = {k: sum(b.values()) for k, b in by.items()}
    best = {k: b.most_common(1)[0][0] for k, b in by.items()}
    for k in by:
        if best[k].split()[-1] in KINDS and " " in k:
            ends.setdefault(k.rsplit(" ", 1)[0], []).append(k)
    to = {}
    flat = {}         # Range Line Rd and Rangeline Rd, Oakbrook Ctr and Oakbrook Center
    for k in by:
        flat.setdefault(re.sub(r"[^a-z0-9#]", "", re.sub(r"\bcent(?:er|re)\b", "ctr", k)), []).append(k)
    for ks in flat.values():
        f = max(ks, key=lambda k: (size[k], k))
        to.update((k, f) for k in ks if k != f)
    for k in by:
        if k in ends and k not in to and (best[k].split()[-1] not in KINDS or best[k].endswith(" Mall")):      # "5256 Mid Rivers Mall" is on Mid Rivers Mall Dr
            f = max(ends[k], key=size.get)
            if size[k] > 2 * size[f]:
                to[f] = k
            else:
                to[k] = f
    for k in by:      # Denver's 16th St Mall is 16th St
        if k.endswith(" mall") and k[:-5] in by and k not in to and k[:-5] not in to:
            a, b = sorted((k, k[:-5]), key=lambda x: (size[x], x))
            to[a] = b
    for k in by:      # Veterans Memorial Blvd is Veterans Blvd to half of those on it
        o = k.replace(" memorial ", " ")
        if o != k and " " in o and o in by and k not in to and o not in to:
            a, b = sorted((k, o), key=lambda x: (size[x], x))
            to[a] = b
    for k, names in also().items():      # US 183 is Research Blvd in Austin
        for o in names:
            if k in by and o in by and k not in to and o not in to:
                a, b = sorted((k, o), key=lambda x: (size[x], x))
                to[a] = b
    long = {}         # a street misspelt on one listing is still that street: "Cattleman Rd" next to fifteen on Cattlemen Rd
    for k in by:
        if k not in to and re.fullmatch(r"[a-z' ]+", k) and k.rfind(" ") >= 6:
            long.setdefault((k[:3], k[k.rfind(" "):]), []).append(k)
    for ks in long.values():
        for k in ks:
            real = next((o for o in ks if size[o] >= 3 * size[k] and one_off(k[:k.rfind(" ")], o[:o.rfind(" ")])), None)
            if real:
                to[k] = real
    def end(k):
        for _ in range(4):
            k = to.get(k, k)
        return best[k]
    return {n: end(k) for k, b in by.items() for n in b}


def tally(names):
    """How many of a list's addresses are on each street, one spelling a street."""
    names = [n for n in names if n]
    m = one_name(names)
    return Counter(m[n] for n in names)


def pair(count):
    """The busiest street and the next one that is another street: not "Irlo Bronson Memorial Hwy and Irlo Bronson Hwy"."""
    root = lambda s: " ".join(w for i, w in enumerate(s.lower().split()) if w != "memorial" and not (i and w.capitalize() in KINDS)) + " "
    flat = lambda s: root(s).replace(" ", "").replace("-", "")      # "Mac Arthur" on one listing, MacArthur Dr on the rest
    L = [a for i, (a, v) in enumerate(count.most_common(12)) if not i or v > 1]      # one address does not name a corner
    number = lambda s: (re.match(r"^(?:US|Route|Highway|Hwy|[A-Z]{2})[ -](\d+)", s) or [0, s])[1]      # Highway 280 and Hwy 280 Byp
    b = next((a for a in L[1:] if not root(a).startswith(root(L[0])) and not root(L[0]).startswith(root(a)) and flat(a) != flat(L[0]) and number(a) != number(L[0])), None)
    return L[:1] + ([b] if b else [])


if __name__ == "__main__":
    main()
