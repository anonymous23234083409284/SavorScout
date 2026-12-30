"""The bars around every campus, venue and city page, by kind, with minutes on foot and by car.

  python bars-near.py BARS_RAW AROUND_RAW DRINKS ROADS OUTLINES TERMINALS DATA

The restaurant lists hold a bar only when its name or its chain says it serves food. "Bars near X" is the search most often
made after "restaurants near X", and "sports bars near X" is one of its own, so data/bars.json holds all of them, those with
food and those without: sports bars, breweries, pubs, cocktail and wine bars. In the environment, LEAVE names the list bars-sure.py
makes and TIMES a file to keep the minutes in, so that a change to the rules needs no second run over the roads. BARS_RAW is what fetch-nearby-places.py makes
from the bars that passed the open check (gather/check.sh on them alone), AROUND_RAW what it makes from the restaurants, and
DRINKS is drinks.parquet, which says what kind of bar each is. The roads and the timing are those of travel-times.py. Run it
after build.sh, since it points at rows of places.json.

A bar is only given a kind that the map gives it or that its name says, and is only said to have food when it is on the
restaurant lists too. Nothing here says a bar has music, a view or a television.
"""
import contextlib, importlib.util, itertools, json, math, os, pickle, re, shutil, sys, tempfile, time
from collections import Counter, defaultdict
from multiprocessing import Pool
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location("travel_times", HERE + "/travel-times.py"); TT = sys.modules["travel_times"] = importlib.util.module_from_spec(_s); _s.loader.exec_module(TT)      # by that name for the workers

KIND = {"sports_bar": "sports", "brewery": "brew", "beer_bar": "brew", "pub": "pub", "irish_pub": "pub", "cocktail_bar": "cocktail", "speakeasy": "cocktail", "tiki_bar": "cocktail", "whiskey_bar": "cocktail",
        "champagne_bar": "cocktail", "wine_bar": "wine"}
# What a name says goes before what the map files it under. A chain of wing shops with screens is a sports bar to everyone who looks for one.
SPORTS = r"(?i)\bsports? ?(?:bar|grille?|pub|lounge|cantina|tavern|bistreaux)\b|^buffalo wild wings(?!.*\bgo\b)|^twin peaks$|^hooters\b|^walk-?on.?s\b|^duffy.?s sports|^glory days grill|^beef .?o.? ?brady|^tom.?s watch bar|^miller.?s ale house|^champps\b"
BREW = r"(?i)\bbrew(?:ing|ery|eries|pub|house|works|hall)?\b|\bbeer (?:garden|hall|co)\b|\btap ?(?:room|house)\b|\bbiergarten\b"
SAID = [(re.compile(SPORTS), "sports"), (re.compile(BREW), "brew"), (re.compile(r"(?i)\bwine (?:bar|room|lounge|cellar)\b|\bwinery\b|\bvino\b|\benoteca\b"), "wine"),
        (re.compile(r"(?i)\bspeakeasy\b|\bcocktails?\b|\btiki\b"), "cocktail"), (re.compile(r"(?i)\birish\b|\bpub\b|\bpublic house\b|\bale ?house\b"), "pub")]
# The same for a restaurant, more strictly: "Pane e Vino" is a trattoria, and "Kitchen & Cocktails" a kitchen.
SAID_FOOD = [SAID[0], SAID[1], (re.compile(r"(?i)\bwine bar\b"), "wine"), (re.compile(r"(?i)\bspeakeasy\b|\bcocktail (?:bar|lounge|club|room)\b"), "cocktail"), (re.compile(r"(?i)\birish (?:pub|bar|tavern)\b|\bpub\b|\bpublic house\b|\bale ?house\b"), "pub")]
NOT_BAR = {"Coffee", "Donuts", "Bakery", "Bagels", "Tea", "Bubble tea", "Smoothies", "Juice", "Juice bar", "Ice cream", "Dessert", "Deli"}
ROOF = re.compile(r"(?i)\broof ?-?top\b")
ORDER = ["sports", "brew", "pub", "cocktail", "wine", "grill", "bar"]
WORD = {"sports": "Sports bar", "brew": "Brewery", "pub": "Pub", "cocktail": "Cocktail bar", "wine": "Wine bar", "grill": "Bar & grill", "bar": "Bar"}
# Bars with nothing for someone looking for a drink in the evening, or not open to everyone.
OUT = re.compile(r"(?i)\bhookah|\bcigar|\bvape|\bgentlem|\bstrip|\bcabaret|\bnight ?club|\bcasino\b|\bbingo\b|\blodge\b|\bvfw\b|\blegion\b|\belks\b|\bmoose\b|\beagles\b|\bclub ?house\b|\bcountry club\b|\bgolf\b|\bswingers?\b|\btopless\b|"
                 r"\bkaraoke rental|\bcatering\b|\bbartend|\bdistribut|\bwholesale|\bliquors?\b|\bpool hall\b|\bbilliard|\badult\b|\bbikini\b|\bexotic\b|\bveterans\b|\bknights of\b|\bsocial club\b|\bmembers\b|\bconcessions?\b|\bconcourse\b|\bsuite level\b")
NEAR = 4                # of each kind, on a page


def kind(name, tax):
    return next((k for rx, k in SAID if rx.search(name)), None) or KIND.get(tax, "bar")


def kind_food(p, tax):
    """The kind of a place on the restaurant lists that is a bar as well, or None."""
    if p["g"] == "coffee" or p["cat"] == "cafe" or (p["lab"] or "") in NOT_BAR:
        return None
    k = next((k for rx, k in SAID_FOOD if rx.search(p["n"])), None)
    if k:
        return k
    if tax.get(p["id"]):
        return KIND.get(tax[p["id"]], "grill")
    return "grill" if p["lab"] == "Bar & grill" else "pub" if p["lab"] == "Gastropub" else None


def key(n):
    return re.sub(r"[^a-z0-9]", "", re.sub(r"(?i)^the |\b(?:bar|grille?|pub|tavern|lounge|restaurant|and|sports|brewing|brewery|company|co)\b|&", "", n).lower())


def main():
    bars, food, drinks, roads, outlines, terminals, data = sys.argv[1:8]
    t0 = time.time(); tell = lambda *a: print(*a, f"[{time.time() - t0:.0f}s]", flush=True)
    import duckdb
    tax = dict(duckdb.connect().execute(f"select id, tax from '{drinks}' where cat in ('bar','brewery')").fetchall())
    B, F = pickle.load(open(bars, "rb")), pickle.load(open(food, "rb"))
    J = lambda f: json.load(open(f"{data}/{f}.json", encoding="utf-8"))
    placed, around = J("places")["rows"], J("around")["pages"]
    row = {(r[0], r[2], round(r[6], 5), round(r[7], 5)): i for i, r in enumerate(placed)}
    tell("read: bars", len(B["places"]), "restaurants", len(F["places"]))
    # the restaurants that are bars too, by where they stand
    cell = lambda la, ln: (int(la * 500), int(ln * 500))
    by, P, at_food = defaultdict(list), [], {}
    for i, p in enumerate(F["places"] + F["rest"]):
        by[cell(p["lat"], p["lng"])].append(p)
        k = kind_food(p, tax)
        if k and not OUT.search(p["n"]):
            p["kind"], p["eats"] = k, 1
            if i < len(F["places"]):
                at_food[i] = len(P); P.append(p)
    # a bar that is on the restaurant lists under its own or nearly its own name is one place, not two
    def twin(b):
        a, d = cell(b["lat"], b["lng"]); kb = key(b["n"]); num = re.match(r"\d+", b["st"] or "")
        for x in (a - 1, a, a + 1):
            for y in (d - 1, d, d + 1):
                for p in by.get((x, y), ()):
                    m = 69.0 * math.hypot(p["lat"] - b["lat"], (p["lng"] - b["lng"]) * math.cos(math.radians(p["lat"])))
                    kp = key(p["n"]); alike = kb and kp and (kb == kp or (len(kb) >= 5 and kb in kp) or (len(kp) >= 5 and kp in kb))
                    if (m <= 0.12 and alike) or (m <= 0.05 and b["ph"] and p["ph"] == b["ph"]): return p
                    if m <= 0.03 and num and p["st"].startswith(num[0] + " ") and "eats" in p and not re.search(r"(?i)#|\bste|\bsuite|\bunit", p["st"] + b["st"]): return p
        return None
    dropped, at_bar, both = Counter(), {}, []
    for i, b in enumerate(B["places"]):
        b["kind"] = kind(b["n"], tax.get(b["id"], "bar"))
        if OUT.search(b["n"]): dropped["not that kind of place"] += 1; continue
        p = twin(b)
        if p:
            dropped["on the restaurant lists already"] += 1
            # the map keeps it twice, as a kitchen and as a bar: then it is one with food
            if "eats" not in p and p["cat"] != "cafe" and (p["lab"] or "") not in NOT_BAR and not p["chain"] and re.search(r"(?i)\bbar\b|tavern|\bpub\b|brew|tap ?(?:room|house)|saloon|lounge", p["n"] + " " + b["n"]):
                p["kind"], p["eats"] = b["kind"] if b["kind"] != "bar" else "grill", 1; both.append(p)
            continue
        at_bar[i] = len(P); P.append(b)
    if both:
        new = {id(p) for p in both}
        for i, p in enumerate(F["places"]):
            if id(p) in new: at_food[i] = len(P); P.append(p)
    tell("bars with food", len(at_food), "others", len(at_bar), dict(dropped))
    pages = {}
    for k in around:
        c = [(at_food[i], m) for i, m in F["pages"].get(k, {"c": []})["c"] if i in at_food] + [(at_bar[i], m) for i, m in B["pages"].get(k, {"c": []})["c"] if i in at_bar]
        if c and k in F["pages"]:
            pages[k] = {**{x: F["pages"][k][x] for x in ("lat", "lng", "k")}, "c": sorted(c, key=lambda x: x[1])}
    folder = tempfile.mkdtemp(prefix="bars-", dir=os.path.dirname(os.path.abspath(bars)))
    raw = folder + "/raw.pkl"; pickle.dump({"release": B["release"], "places": P, "pages": pages}, open(raw, "wb"))
    R = TT.prepare(raw, folder); keys = sorted((k for k in R["pages"] if len(R["pages"][k]["i"])), key=lambda k: (R["pages"][k]["k"] != "airport", int(R["pages"][k]["lat"] / TT.T), R["pages"][k]["lng"]))
    used, out, tr, gates = {}, {}, [TT.traits(p) for p in P], np.zeros(0, np.int32)
    num = lambda x: -1 if not np.isfinite(x) else int(max(1, round(x))) if x > 0 else 0
    tell("pages to time", len(keys), "pairs", sum(len(R["pages"][k]["i"]) for k in keys))
    # airports first: a bar past security is on no page's list, the airport's or its neighbours'
    air, kept, got = [k for k in keys if R["pages"][k]["k"] == "airport"], os.environ.get("TIMES", ""), []
    if kept and os.path.exists(kept):       # the minutes of an earlier run over the same places
        got = pickle.load(open(kept, "rb")); assert [g[0] for g in got[:len(air)]] and {g[0] for g in got} == set(keys) and all(len(g[1]) == len(R["pages"][g[0]]["i"]) for g in got)
    leave = set(json.load(open(os.environ["LEAVE"], encoding="utf-8"))) if os.environ.get("LEAVE") else set()       # bars-sure.py
    out_of_it = np.array([p.get("id") in leave and not p.get("eats") for p in P], bool); tell("left out as no bar", int(out_of_it.sum()))
    with (contextlib.nullcontext() if got else Pool(int(os.environ.get("PROCS", "8")), TT.init, (folder, roads, outlines, terminals))) as pool:
        run = got or itertools.chain(pool.imap_unordered(TT.work, air, chunksize=2), pool.imap_unordered(TT.work, keys[len(air):], chunksize=8)); save = []
        for n, (k, wk, ed, dr, *_) in enumerate(run):
            if not got: save.append((k, wk, ed, dr))
            pg, how = R["pages"][k], around[k]["how"]; no = out_of_it[pg["i"]]
            if no.any(): wk, ed, dr = (np.where(no, np.inf, x) for x in (wk, ed, dr))
            if pg["k"] == "airport": gates = np.union1d(gates, pg["i"][TT.at_airport(pg, wk, dr, P)])
            past = np.isin(pg["i"], gates)
            if past.any(): wk, ed, dr = (np.where(past, np.inf, x) for x in (wk, ed, dr))
            wk, ed, dr = (np.where(np.isfinite(x) & (x > 0), np.maximum(1, np.round(x)), x) for x in (wk, ed, dr))
            foot = np.minimum(wk, ed); on_foot = how == "w20"; t = foot if on_foot else dr
            lim, far = t <= (20 if on_foot else int(how[1:])), t <= (30 if on_foot else 20)
            ids, mi = pg["i"].tolist(), pg["m"].tolist(); rank = sorted((i for i in range(len(ids)) if far[i]), key=lambda i: (t[i], mi[i]))
            if not rank: continue
            of = lambda i: P[ids[i]]
            cnt = {q: [len(js), sum(1 for i in js if tr[ids[i]]["late"] >= 4), sum(1 for i in js if of(i).get("eats")), sum(1 for i in js if not of(i)["chain"])] for q in ORDER for js in [[i for i in rank if lim[i] and of(i)["kind"] == q]] if js}
            pick = []
            for q in ORDER:
                # posted hours are worth a few more minutes, and so is a place that is not one of a chain
                pick += sorted((i for i in rank if of(i)["kind"] == q), key=lambda i: (t[i] + (0 if of(i)["hrs"] else 3) + (2 if of(i)["chain"] else 0), mi[i]))[:NEAR]
            pick += [i for i in rank if ROOF.search(of(i)["n"]) and i not in pick][:1]
            pick.sort(key=rank.index)
            out[k] = {"n": cnt, "p": [[used.setdefault(ids[i], len(used)), round(mi[i] * 100), num(wk[i]), num(ed[i]), num(dr[i])] for i in pick]}
            if n % 1500 == 1499: tell(n + 1)
    shutil.rmtree(folder, ignore_errors=True)
    if kept and not got: pickle.dump(save, open(kept, "wb"), protocol=4)
    # the same for a whole city: how many of each kind, and a few that are nobody's chain, nearest the center first
    centre, cities = {c["s"]: c for c in J("us-cities")}, {}
    where = lambda p: (p["n"], p["st"], p["lat"], p["lng"])
    known = {}
    for i, p in enumerate(F["places"] + F["rest"]):
        if "eats" in p: known[where(p)] = p
    mine = {where(P[j]): P[j] for j in at_bar.values() if P[j]["id"] not in leave}
    for p in B["rest"]:
        if p["id"] in leave: continue
        p["kind"] = kind(p["n"], tax.get(p["id"], "bar"))
        if not OUT.search(p["n"]) and not twin(p): mine[where(p)] = p
    for s, c in centre.items():
        g = defaultdict(list)
        for own, which in ((F["own"].get(s, []), known), (B["own"].get(s, []), mine)):
            for o in own:
                p = which.get((o[9], o[8], o[6], o[7]))
                if p: g[p["kind"]].append((69.0 * math.hypot(p["lat"] - c["lat"], (p["lng"] - c["lng"]) * math.cos(math.radians(c["lat"]))), p))
        if not g: continue
        cities[s] = {}
        for q in ORDER:
            ps = sorted(g.get(q, []), key=lambda x: (x[1]["chain"], x[0] + (0 if x[1]["hrs"] else 0.6)))
            if ps: cities[s][q] = [len(ps), sum(1 for _, p in ps if not p["chain"]), [[p["n"], WORD[q], p["st"], p["hrs"], 1 if p["chain"] else 0, round((p["lng"] - c["lng"]) * 69.17 * math.cos(math.radians(c["lat"])), 2), round((p["lat"] - c["lat"]) * 69.0, 2)] for _, p in ps[:4]]]
    rows = []
    for j in sorted(used, key=used.get):
        p = P[j]; i = row.get((p["n"], p["st"], round(p["lat"], 5), round(p["lng"], 5)))
        rows.append([i, p["kind"]] if i is not None else TT.row_of(p) + [p["kind"], p.get("eats", 0)])
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    with open(data + "/bars.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(f"Overture Maps Foundation, places release {B['release']}") + ', "rows": [\n' + ",\n".join(map(dump, rows)) + '\n], "pages": {\n'
                + ",\n".join(json.dumps(k) + ": " + dump(out[k]) for k in sorted(out)) + '\n}, "cities": {\n' + ",\n".join(json.dumps(k) + ": " + dump(cities[k]) for k in sorted(cities)) + "\n}}\n")
    tell("bars past an airport's security, left out", len(gates))
    tell("pages with bars", len(out), "of", len(around), "bars shown", len(rows), "of them in places.json", sum(1 for r in rows if len(r) == 2), "cities", len(cities))
    print("kinds shown", Counter(P[j]["kind"] for j in used)); print("in reach of the typical page", sorted(sum(v[0] for v in p["n"].values()) for p in out.values())[len(out) // 2])


if __name__ == "__main__":
    main()
