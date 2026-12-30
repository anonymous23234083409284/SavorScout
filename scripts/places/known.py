"""Which of the places on our lists have an encyclopedia article of their own, and the year each dates from.

  python known.py ITEMS AROUND_RAW DATA

ITEMS is what Wikidata (CC0) says about restaurants, bars, cafes, diners and the like in the United States: name, point, year of
founding, closing date, title of the English Wikipedia article. An item counts only when a listing that passed our own open
check stands within a quarter of a mile under the same name, when nothing marks it closed, and when the article is about the
restaurant and not the building it is in. Writes data/known.json: for each such place its row in places.json, or the city's
cell, the article and the year. Only the facts are used, none of the article's words.
"""
import json, math, pickle, re, sys, unicodedata
from collections import defaultdict

SMALL = {"the", "a", "an", "and", "of", "restaurant", "restaurants", "bar", "grill", "grille", "cafe", "diner", "house", "tavern", "inn", "pub", "lounge", "kitchen", "s", "at", "in", "original", "famous", "co", "company", "saloon", "room",
         "steakhouse", "steak", "pizzeria", "pizza", "deli", "delicatessen", "bakery", "coffee", "shop", "drive", "seafood", "oyster", "bbq", "barbecue", "brewery", "brewing", "eatery", "bistro", "ristorante", "italian", "mexican"}
DEAD = re.compile(r"(?i)\b(?:defunct|former(?:ly)?|closed|demolished|was an? |ghost|proposed)\b")


def words(n):
    n = unicodedata.normalize("NFKD", re.sub(r"\([^)]*\)", " ", n or "")).encode("ascii", "ignore").decode().lower().replace("'", "").replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", " ", n).split()


def alike(a, b):
    """One name for both, or one inside the other with something of its own to go by."""
    a, b = words(a), words(b)
    if not a or not b:
        return False
    if "".join(a) == "".join(b):
        return True
    x, y = set(a), set(b); own = lambda s: {w for w in s if w not in SMALL and len(w) > 1}
    if not own(x) or not own(y):
        return x - {"the"} == y - {"the"}
    return own(x) == own(y) or ((own(x) < own(y) or own(y) < own(x)) and len(own(x) & own(y)) >= 2 and len(own(x) ^ own(y)) <= 1)


def main():
    items, raw, data = sys.argv[1:4]
    J = lambda f: json.load(open(f"{data}/{f}.json", encoding="utf-8"))
    F = pickle.load(open(raw, "rb"))
    row = {(r[0], r[2], round(r[6], 5), round(r[7], 5)): i for i, r in enumerate(J("places")["rows"])}
    cell = lambda la, ln: (int(la * 200), int(ln * 200)); by = defaultdict(list)
    for p in F["places"] + F["rest"]:
        by[cell(p["lat"], p["lng"])].append(p)
    out, said = {}, defaultdict(int)
    for q, e in json.load(open(items, encoding="utf-8")).items():
        if not e["w"] or not e["g"]: said["no article or no point"] += 1; continue
        if e["shut"] or e["state"] or DEAD.search(e["d"]): said["marked closed"] += 1; continue
        names = [e["n"], *e["aka"]]
        if not any(alike(n, e["w"]) for n in names if n): said["the article is about something else"] += 1; continue
        la, ln = e["g"]; a, b = cell(la, ln); best = None
        for x in (a - 1, a, a + 1):
            for y in (b - 1, b, b + 1):
                for p in by.get((x, y), ()):
                    m = 69.0 * math.hypot(p["lat"] - la, (p["lng"] - ln) * math.cos(math.radians(la)))
                    if m <= 0.25 and any(alike(n, p["n"]) for n in [*names, e["w"]] if n) and (best is None or m < best[0]): best = (m, p)
        if not best: said["no open listing there"] += 1; continue
        p = best[1]; years = sorted({int(y) for y in e["open"] if re.fullmatch(r"(?:17|18|19|20)\d\d", y)})
        k = (p["n"], p["st"], round(p["lat"], 5), round(p["lng"], 5))
        if k in out and out[k][1]: continue
        out[k] = [e["w"], years[0] if len(years) == 1 else 0, p]; said["matched"] += 1
    at = {}
    for (n, st, la, ln), (w, year, p) in out.items():
        i = row.get((n, st, la, ln))
        if i is not None: at[i] = [w, year]
    # a city's own, by name and street, since the city lists carry no row numbers
    centre, cities = {c["s"]: c for c in J("us-cities")}, {}
    for s, own in F["own"].items():
        c, got = centre[s], []
        for o in own:
            v = out.get((o[9], o[8], round(o[6], 5), round(o[7], 5)))
            if v:
                p = v[2]; dx, dy = (p["lng"] - c["lng"]) * 69.17 * math.cos(math.radians(c["lat"])), (p["lat"] - c["lat"]) * 69.0
                got.append([p["n"], p["lab"] or "", p["st"], p["hrs"], 1 if p["chain"] else 0, round(dx, 1), round(dy, 1), 1 if (p["fl"] or 0) & 8 else 0, p["seats"], v[0], v[1]])
        if got: cities[s] = sorted(got, key=lambda g: (g[10] or 9999, math.hypot(g[5], g[6])))
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    with open(data + "/known.json", "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": "Wikidata (CC0)", "places": {\n' + ",\n".join(f'"{i}": {dump(at[i])}' for i in sorted(at)) + '\n}, "cities": {\n' + ",\n".join(json.dumps(k) + ": " + dump(cities[k]) for k in sorted(cities)) + "\n}}\n")
    print(dict(said)); print("on our pages' lists", len(at), "with a year", sum(1 for v in at.values() if v[1]), "cities", len(cities), "places in them", sum(map(len, cities.values())))


if __name__ == "__main__":
    main()
