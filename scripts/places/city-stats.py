"""What each city's places to eat add up to, for the city pages and the city rankings.

  python city-stats.py AROUND_RAW OUT_DIR STATIONS

STATIONS is the rail and subway stations (fetch-stations.py, OpenStreetMap, ODbL).

Counts every confirmed place with the city in its address (AROUND_RAW, from ../fetch-nearby-places.py), so a city's
numbers are for the whole city and not a circle around its centre. What is inside an airport is left out (travel-times.py
runs first and finds it). Writes data/city-stats.json:

  n      confirmed open places            ind   not part of a chain
  hrs    with posted hours                late  open to 11 PM or later on four or more nights a week
  mid    open to midnight, 3+ nights      h24   open around the clock
  early  open by 7 AM, 5+ mornings        sun   open on Sundays / sunk: with posted Sunday hours
  div    the cuisine diversity index: how many equally common kinds of food would give the same mix (the exponential of
         the Shannon entropy of the place types). A town where everything is pizza and burgers scores low however
         many places it has.
  cu     the most common kinds            hi    kinds far more common here than nationally, [kind, n, times]
  st     the busiest streets              pk    the pockets: spots with the most places within a third of a mile
  lp     the one spot with the most places open to 11 PM or later within a third of a mile: [streets, count, not chains,
         x, y, the ones open latest]
  grid   where the places are, as a small map
  lt     open latest                      el   open earliest       rd   open around the clock (independents first in each)
  sp     for each kind in `hi`, a few of the places      lo   independents people sit down in, spread over the city
  nd     each kind of food people ask for by name (data/needs.json): [how many, how many are no chain, five to name]
  gr     places that book tables or seat a hundred: [how many, eight to name, each with reservations and seats after it]
  ni     the same for a dressed-up dinner
  rl     rail and subway stops with four or more places within a quarter mile, busiest first
  ev     [n, ind, div] without the places only an inspection file vouches for. Few cities publish those files, so the
         rankings compare cities on these. Where that leaves some out, epk and erl are pk and rl counted the same way.
"""
import json, math, os, pickle, re, sys
from collections import Counter
import importlib.util
import numpy as np

spec = importlib.util.spec_from_file_location("tt", os.path.join(os.path.dirname(os.path.abspath(__file__)), "travel-times.py"))
tt = importlib.util.module_from_spec(spec); spec.loader.exec_module(tt)

R_POCKET = 0.33     # miles
MANY = 60


# Rides, sheds and airport shuttles that the map keeps with the railway stations: Hogsmeade, Tomorrowland, the gates of the Dallas airport
# train, a dinner train. A stop somebody rides to town from has a network or an operator, and the food at an airport stop is mostly past
# security (Dec 28, 2026: every stop on a city page read).
RIDE = re.compile(r"(?i)scenic|steam train|sacramento southern|railroad museum|circus|harry reid|airtrain|disney|jungle jim|las colinas apt|lynx red line|vintage|polar express")
AIR = re.compile(r"(?i)\bairport\b|^terminal\b|^jeppesen")
BY_THE_STREET = {"T. F. Green Airport", "Burbank Airport–South"}
SHUT = re.compile(r"(?i)\(closed\)|\bclosed$|\(future\)|\bproposed\b")
def public(s):
    who = s["net"] + " " + s["op"]
    return bool(who.strip() or s["st"] in ("subway", "light_rail") or s["sub"] or s["lr"]) and not RIDE.search(who) and not SHUT.search(s["n"]) and (not AIR.search(s["n"]) or s["n"] in BY_THE_STREET)
# A network by the name riders know. Where one agency runs several lines, the agency: the map's first network is not always the one that
# stops there.
NETS = {"US National Transit Database id is 90032": "Valley Metro", "Valley Metro Rail": "Valley Metro", "Link": "Sound Transit", "Link Light Rail": "Sound Transit", "Link light rail": "Sound Transit",
        "Sounder": "Sound Transit", "Westside Express Service": "TriMet", "Metro SubwayLink": "Baltimore Metro", "Baltimore Metro SubwayLink": "Baltimore Metro", "Baltimore Light RailLink": "Baltimore Light Rail",
        "Port Authority": "Pittsburgh Regional Transit", "PAT": "Pittsburgh Regional Transit", "LACMTA": "LA Metro", "Metro Rail": "LA Metro", "MDT": "Miami-Dade Transit", "SDMTS": "San Diego MTS",
        "NFTA": "NFTA Metro Rail", "HRT": "The Tide", "JTA": "JTA Skyway", "NICTD": "South Shore Line", "RTAMT": "WeGo Star", "ARR": "Alaska Railroad", "MetroRail": "CapMetro Rail", "Capital Metro": "CapMetro Rail",
        "DCTA": "A-train", "CCRTA": "Cape Cod Regional Transit"}
def stop_name(n):
    """"Main Street Square (northbound)" -> "Main Street Square", "Carson Station" -> "Carson"; "Union Station" stays."""
    n = re.sub(r"\s*\((?:(?:north|south|east|west)bound|[A-Z][a-z]+ Park)\)$", "", n.strip())
    b = re.sub(r"\s+(?:station|stn)$", "", n, flags=re.I).strip()
    return n if re.fullmatch(r"(?i)union|penn|pennsylvania|north|south|central|main|state|downtown|broad|city|depot", b) else b


def main():
    raw, out, stations = sys.argv[1:4]
    R = pickle.load(open(raw, "rb"))
    weak = {(p["n"], p["st"]) for p in R["places"] if not p["ver"] & 14 and (p["vd"] or "") < "2025-07"}
    data = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
    cities = {c["s"]: c for c in json.load(open(data + "/us-cities.json", encoding="utf-8"))}
    # and what is inside an airport opens first and shuts last, for people with a boarding pass
    weak |= tt.inside_airports(out)
    own = {s: [p for p in ps if (p[9], p[8]) not in weak] for s, ps in R["own"].items()}
    guide = R["lab_guide"]
    extra = {(p["n"], p["st"]): (p["fl"], p["seats"], p["price"]) for p in R["places"]}     # reservations, seats and price, where listed
    stops = [s for s in json.load(open(stations, encoding="utf-8")) if not (s["tour"] or s["use"] in ("tourism", "leisure") or s["st"] in ("miniature", "funicular")) and public(s)]
    sll = np.array([(s["lat"], s["lng"]) for s in stops])
    natl, total = Counter(), 0
    for ps in own.values():
        for p in ps:
            if p[0]:
                natl[p[0]] += 1; total += 1
    res = {}
    for s, ps in own.items():
        c = cities[s]
        n = len(ps)
        if n < 5:
            continue
        tr = [tt.traits({"hrs": p[2]}) for p in ps]
        lab = Counter(p[0] for p in ps if p[0])
        k = sum(lab.values())
        div = diversity(lab)
        hi = []
        for l, v in lab.items():
            x = (v / k) / (natl[l] / total)
            if v >= 4 and x >= 1.8:
                hi.append((l, v, x))
        hi.sort(key=lambda h: -(h[2] * math.log(1 + h[1])))
        on = [tt.street(p[8]) for p in ps]
        as_one = tt.one_name(on)
        st = Counter(as_one[a] for a in on if a)
        late_on = Counter(as_one[a] for a, t in zip(on, tr) if a and t["late"] >= 4)
        ind_on = Counter(as_one[a] for a, p in zip(on, ps) if a and not p[1])
        lat = np.array([p[6] for p in ps]); lng = np.array([p[7] for p in ps])
        cosl = math.cos(math.radians(c["lat"]))
        x, y = (lng - c["lng"]) * 69.17 * cosl, (lat - c["lat"]) * 69.0
        res[s] = {
            "n": n, "ind": sum(1 for p in ps if not p[1]), "hrs": sum(1 for p in ps if p[2]),
            "late": sum(1 for t in tr if t["late"] >= 4), "mid": sum(1 for t in tr if t.get("mid", 0) >= 3),
            "h24": sum(1 for t in tr if t["h24"]), "early": sum(1 for t in tr if t["early"] >= 5),
            "sun": sum(1 for t in tr if t["sun"] is True), "sunk": sum(1 for t in tr if t["sun"] is not None),
            "cof": sum(1 for p in ps if p[3] == "cafe" or p[0] == "Coffee"), "ff": sum(1 for p in ps if p[3] == "fast_food_restaurant"),
            "div": round(div, 1), "kinds": len(lab),
            "cu": [[l, v, guide.get(l) or ""] for l, v in lab.most_common(14)],
            "hi": [[l, v, round(t, 1), guide.get(l) or ""] for l, v, t in hi[:4]],
            "st": [[a, v, ind_on[a], late_on[a]] for a, v in st.most_common(8) if v >= 4],
            "pk": pockets(ps, tr, x, y, n),
            "lp": late_spot(ps, tr, x, y),
            "grid": grid(x, y) if n >= MANY else None,
            **examples(ps, tr, x, y, [h[0] for h in hi[:3]], [extra.get((p[9], p[8]), (0, 0, 0)) for p in ps]),
            "rl": by_stop(ps, tr, stops, sll, c, x, y),
        }
        ok = [i for i, p in enumerate(ps) if p[10] & 14]
        ep, et, ex, ey = [ps[i] for i in ok], [tr[i] for i in ok], x[ok], y[ok]
        res[s]["ev"] = [len(ep), sum(1 for p in ep if not p[1]), round(diversity(Counter(p[0] for p in ep if p[0])), 1)]
        if len(ep) != n:
            res[s]["epk"] = pockets(ep, et, ex, ey, len(ep))[:3]
            res[s]["erl"] = by_stop(ep, et, stops, sll, c, ex, ey)[:6]
    src = f"Overture Maps Foundation, places release {R['release']}"
    with open(out + "/city-stats.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(src) + ', "cities": {\n' + ",\n".join(
            json.dumps(s) + ": " + json.dumps(res[s], ensure_ascii=False, separators=(",", ":")) for s in sorted(res)) + "\n}}\n")
    print("cities", len(res), "places", sum(r["n"] for r in res.values()))


def diversity(lab):
    k = sum(lab.values())
    return math.exp(-sum(v / k * math.log(v / k) for v in lab.values())) if k else 0


def pockets(ps, tr, x, y, n):
    """The densest spots, best first, none overlapping another: [streets, count, not chains, open late, kinds, x, y, examples]."""
    from scipy.spatial import cKDTree
    if n < 24:
        return []
    t = cKDTree(np.c_[x, y])
    near = t.query_ball_point(np.c_[x, y], R_POCKET)
    free = np.ones(n, bool)
    out = []
    order = sorted(range(n), key=lambda i: -len(near[i]))
    least = max(6, min(20, n * 0.02))
    taken, blocks = [], []
    for i in order:
        if len(out) == 6 or len(near[i]) < least:
            break
        if any(math.hypot(x[i] - a, y[i] - b) < R_POCKET * 2 for a, b in taken):
            continue
        m = near[i]
        taken.append((x[i], y[i]))
        st = tt.pair(tt.tally(tt.street(ps[j][8]) for j in m))
        kinds = [l for l, v in Counter(ps[j][0] for j in m if ps[j][0] and ps[j][0] not in ("Coffee", "American")).most_common(3) if v >= 2]
        # three to name: independents people sit down in, with hours posted, nearest the middle of the pocket
        good = sorted((j for j in m if not ps[j][1] and ps[j][2] and ps[j][3] == "restaurant" and ps[j][0]),
                      key=lambda j: math.hypot(x[j] - x[i], y[j] - y[i]))
        ex, seen = [], set()
        def take(js, most):
            for j in js:
                if len(ex) < most and ps[j][0] not in seen:
                    seen.add(ps[j][0]); ex.append(cell(ps, x, y, j))
        take(good, 3)
        # then its own restaurants that post no hours, and where a spot is nearly all chains, two of those
        rest = sorted((j for j in m if ps[j][0] and ps[j][0] != "Coffee" and not BAD.search(ps[j][9])), key=lambda j: (ps[j][3] != "restaurant", math.hypot(x[j] - x[i], y[j] - y[i])))
        take([j for j in rest if not ps[j][1]], 3)
        take([j for j in rest if ps[j][1] and ps[j][2]], 2)
        if st:
            out.append([st, len(m), sum(1 for j in m if not ps[j][1]), sum(1 for j in m if tr[j]["late"] >= 4), kinds, round(float(x[i]), 2), round(float(y[i]), 2), ex])
            blocks.append(block(ps, m, st[0]))
    # two spots along one road: "Irlo Bronson Memorial Hwy (5800 block)"
    twice = Counter(" and ".join(o[0]) for o in out)
    for o, b in zip(out, blocks):
        if twice[" and ".join(o[0])] > 1 and b:
            o[0] = [f"{o[0][0]} ({b} block)"] + o[0][1:]
    return out


def block(ps, m, road):
    """The hundred block of a road most of a spot's addresses on it are around, or None."""
    n = sorted(int(re.match(r"\d+", ps[j][8])[0]) for j in m if (tt.street(ps[j][8]) or "").lower() == road.lower())
    return n[len(n) // 2] // 100 * 100 if n else None


def late_spot(ps, tr, x, y):
    """Where a city stays up: the third of a mile with the most places open to 11 PM or later on four or more nights."""
    from scipy.spatial import cKDTree
    js = np.array([j for j in range(len(ps)) if tr[j]["late"] >= 4], int)
    if len(js) < 3:
        return None
    t = cKDTree(np.c_[x[js], y[js]])
    near = t.query_ball_point(np.c_[x[js], y[js]], R_POCKET)
    i = max(range(len(js)), key=lambda i: (len(near[i]), -math.hypot(x[js[i]], y[js[i]])))
    m = [int(js[k]) for k in near[i]]
    if len(m) < 3:
        return None
    till = lambda j: max((b for d in (tt.spans(ps[j][2]) or []) if d for a, b in d), default=0)
    st = tt.pair(tt.tally(tt.street(ps[j][8]) for j in m))
    good = sorted((j for j in m if ps[j][0] and not BAD.search(ps[j][9])), key=lambda j: (ps[j][1], -min(till(j), 120), ps[j][9]))
    return [st, len(m), sum(1 for j in m if not ps[j][1]), round(float(x[js[i]]), 2), round(float(y[js[i]]), 2),
            [cell(ps, x, y, j) for j in spread(good, ps, 4, 2)]] if st else None


def cell(ps, x, y, j):
    """[name, kind, street address, hours, chain, miles east of the centre, miles north]"""
    p = ps[j]
    return [p[9], p[0], p[8], p[2], 1 if p[1] else 0, round(float(x[j]), 1), round(float(y[j]), 1)]


def spread(js, ps, k, per_kind=2):
    """The first `k` of an ordered list, one branch per name and no more than `per_kind` of any one kind of food."""
    out, seen, kinds = [], set(), Counter()
    for j in js:
        name = re.sub(r"[^a-z0-9]", "", ps[j][9].lower())
        if name in seen or kinds[ps[j][0]] >= per_kind:
            continue
        seen.add(name); kinds[ps[j][0]] += 1; out.append(j)
        if len(out) == k:
            break
    return out


BAD = re.compile(r"hookah|smoke ?shop|cabaret|gentlem|strip club|nightclub|concession|casino|cafeteria|terminal|employee", re.I)
DRESS = {"Steakhouse", "French", "Seafood", "Italian", "Tapas", "Spanish", "Japanese", "Gastropub", "Peruvian", "Greek"}
def examples(ps, tr, x, y, hi, flags):
    n = range(len(ps))
    ok = [j for j in n if ps[j][0] and not BAD.search(ps[j][9])]
    mid = lambda j: math.hypot(x[j], y[j])
    till = lambda j: max((b for d in (tt.spans(ps[j][2]) or []) if d for a, b in d), default=0)
    first = lambda j: min((a for d in (tt.spans(ps[j][2]) or []) if d for a, b in d), default=99)
    # by the hour it shuts, where a chain has to be open an hour and a half longer to go ahead of a local place, and a
    # drive-thru two and a half; the same the other way round for who opens first
    fast = lambda j: 6 * bool(ps[j][1]) + 4 * (ps[j][3] == "fast_food_restaurant")
    late = sorted((j for j in ok if ps[j][2] and not tr[j]["h24"] and (tr[j].get("mid", 0) >= 2 or tr[j]["late"] >= 4)),
                  key=lambda j: (fast(j) - min(till(j), 112) - 4 * (tr[j].get("mid", 0) >= 4), mid(j)))
    early = sorted((j for j in ok if tr[j]["early"] >= 5 and not tr[j]["h24"]), key=lambda j: (fast(j) + max(first(j), 16), mid(j)))
    clock = sorted((j for j in ok if tr[j]["h24"]), key=lambda j: (bool(ps[j][1]), ps[j][3] == "fast_food_restaurant", mid(j)))
    local = sorted((j for j in ok if not ps[j][1] and ps[j][2] and ps[j][3] == "restaurant"), key=lambda j: mid(j))
    sp = []
    for l in hi:
        js = sorted((j for j in ok if ps[j][0] == l), key=lambda j: (ps[j][1], not ps[j][2], mid(j)))
        sp.append([l, [cell(ps, x, y, j) for j in spread(js, ps, 6, 9)]])
    # every kind of food people ask for by name: how many, how many of them no chain, and five to name, the ones with
    # waiters and posted hours first
    nd = {}
    for need, labels in tt.NEEDS.items():
        js = sorted((j for j in ok if ps[j][0] in labels), key=lambda j: (ps[j][1], ps[j][3] != "restaurant", not ps[j][2], mid(j)))
        if len(js) >= 2:
            nd[need] = [len(js), sum(1 for j in js if not ps[j][1]), [cell(ps, x, y, j) for j in spread(js, ps, 5, 9)]]
    # where a big party fits (books tables, or a hundred seats), and where to dress up for (a kind of kitchen people do, not a chain,
    # open into the evening), those that take reservations first. The page checks the names again (lib/around.js).
    room = sorted((j for j in ok if ps[j][3] == "restaurant" and (flags[j][0] & 8 or flags[j][1] >= 100)), key=lambda j: (ps[j][1], not flags[j][0] & 8, not ps[j][2], mid(j)))
    dress = sorted((j for j in ok if ps[j][3] == "restaurant" and not ps[j][1] and ps[j][0] in DRESS and flags[j][2] != 1 and till(j) >= 81),
                   key=lambda j: (-bool(flags[j][0] & 8) - bool(flags[j][2] >= 3), mid(j)))
    more = lambda js, k, per: [cell(ps, x, y, j) + [1 if flags[j][0] & 8 else 0, flags[j][1]] for j in spread(js, ps, k, per)]
    return {"nd": nd, "gr": [len(room), more(room, 8, 2)], "ni": [len(dress), more(dress, 10, 3)], "lt": [cell(ps, x, y, j) for j in spread(late, ps, 10, 3)], "el": [cell(ps, x, y, j) for j in spread(early, ps, 6, 3)],
            "rd": [cell(ps, x, y, j) for j in spread(clock, ps, 5, 3)], "lo": [cell(ps, x, y, j) for j in spread(local, ps, 12, 1)], "sp": sp}


R_STOP = 0.25       # miles, about a five-minute walk
def by_stop(ps, tr, stops, sll, c, x, y):
    """[stop, network, places within a quarter mile, not chains, open late, kinds, three to try]."""
    if len(ps) < 8:
        return []
    from scipy.spatial import cKDTree
    cosl = math.cos(math.radians(c["lat"]))
    near = np.flatnonzero((np.abs(sll[:, 0] - c["lat"]) < .45) & (np.abs(sll[:, 1] - c["lng"]) < .6))
    if not len(near):
        return []
    P = np.array([(p[7] * 69.17 * cosl, p[6] * 69.0) for p in ps])
    t = cKDTree(P)
    out = []
    for k in near:
        q = (sll[k, 1] * 69.17 * cosl, sll[k, 0] * 69.0)
        m = t.query_ball_point(q, R_STOP)
        if len(m) >= 4:
            out.append((k, q, m))
    out.sort(key=lambda o: -len(o[2]))
    got, taken, names = [], [], set()
    for k, q, m in out:
        n = stop_name(stops[k]["n"])
        # one stop per name and per corner: two lines crossing are often two stations on the map
        if n.lower() in names or any(math.hypot(q[0] - a, q[1] - b) < .16 for a, b in taken):
            continue
        names.add(n.lower()); taken.append(q)
        kinds = [l for l, v in Counter(ps[j][0] for j in m if ps[j][0] and ps[j][0] not in ("Coffee", "American")).most_common(3) if v >= 2]
        good = sorted((j for j in m if not ps[j][1] and ps[j][0] and ps[j][3] == "restaurant" and not BAD.search(ps[j][9])), key=lambda j: (not ps[j][2], math.hypot(P[j, 0] - q[0], P[j, 1] - q[1])))
        if len(good) < 2:      # nearly all chains: two of those
            good += sorted((j for j in m if ps[j][1] and ps[j][2] and ps[j][0] not in ("", None, "Coffee") and not BAD.search(ps[j][9])), key=lambda j: (ps[j][3] != "restaurant", math.hypot(P[j, 0] - q[0], P[j, 1] - q[1])))[:4]
        net = (stops[k]["net"] or stops[k]["op"]).split(";")[0].strip()
        got.append([n, NETS.get(net, net), len(m), sum(1 for j in m if not ps[j][1]), sum(1 for j in m if tr[j]["late"] >= 4), kinds, [cell(ps, x, y, j) for j in spread(good, ps, 3, 1)]])
        if len(got) == 12:
            break
    return got


CELLS = 40
def grid(x, y):
    """Places per square of a 40-by-40 map around the middle nine tenths of them, packed as "col.row.count"."""
    lo, hi = np.percentile(x, [3, 97]), np.percentile(y, [3, 97])
    half = max(lo[1] - lo[0], hi[1] - hi[0], 1.2) / 2 * 1.06
    cx, cy = (lo[0] + lo[1]) / 2, (hi[0] + hi[1]) / 2
    a = np.floor((x - cx + half) / (2 * half) * CELLS).astype(int); b = np.floor((cy + half - y) / (2 * half) * CELLS).astype(int)
    ok = (a >= 0) & (a < CELLS) & (b >= 0) & (b < CELLS)
    c = Counter(zip(a[ok].tolist(), b[ok].tolist()))
    return {"half": round(float(half), 2), "cx": round(float(cx), 2), "cy": round(float(cy), 2), "c": " ".join(f"{i}.{j}.{v}" for (i, j), v in sorted(c.items()))}


if __name__ == "__main__":
    main()
