"""What the food guides say about each dish in numbers: where it is most common, what its places charge, when they are
open, and real places whose names carry each style.

  python dish-stats.py AROUND_RAW OUT_DIR

Reads the tables in ../data/dish-cards/*.txt and writes data/dish-stats.json. A guide counts one of three ways:

  type   places the map files under that kind of food (ramen shops, taquerias)
  name   no such kind, but 25 or more places say it in their name (birria, pho, bubble tea)
  via    neither, so it counts the kinds of restaurant that usually serve it, and the page says so

Per guide:  n  by  kinds  ind (not part of a chain)  price [$, $$, $$$, $$$$] as the places put it on their own sites
  h {n, op, cl, late, early, shut3, gap, mon, sun}: places with posted hours; the usual opening and closing (quarter
    hours); how many are open to 11 PM four nights or more, open by 8 AM, shut by 3 PM, closed for the afternoon,
    closed on Monday, and open on Sunday
  top [[city, n]]        the cities with the most
  hi  [[city, n, times]] the cities with most for their size: times the national share, four places or more. The share
                         leaves out places only an inspection file vouches for, since few cities publish one
  ex  {city: [cell]}     one or two places in each of those, local ones first
  st  [[n, [cell, ...]], ...] per row of the comparison table: how many are named for that style, and up to three of
      them from different states
  few [cell, ...]        every place, up to 30 and two to a town, when there are fewer than 60 in the country
  up  [guide, ...]       for a dish counted by the kinds of restaurant that serve it: those kinds' own guides
A cell is [name, kind, street, hours, chain, city slug, town, state].
"""
import ast, glob, importlib.util, json, math, os, pickle, re, sys, unicodedata
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
CARDS = os.path.join(HERE, "..", "data", "dish-cards")
spec = importlib.util.spec_from_file_location("tt", os.path.join(HERE, "travel-times.py"))
tt = importlib.util.module_from_spec(spec); spec.loader.exec_module(tt)
plain = lambda s: re.sub(r"[^a-z0-9&]+", " ", unicodedata.normalize("NFKD", (s or "").lower().replace("’", "'").replace("'", "")).encode("ascii", "ignore").decode()).strip()
# kinds the map uses when it does not know better: a place of these kinds can be named for any dish
LOOSE = {"", "restaurant", "fast_food_restaurant", "american_restaurant", "latin_american_restaurant", "asian_restaurant", "pan_asian_restaurant", "asian_fusion_restaurant",
         "sandwich_shop", "delicatessen", "cafe", "bar_and_grill_restaurant", "breakfast_and_brunch_restaurant", "comfort_food_restaurant", "food_truck", "bakery", "dessert_shop",
         "buffet_restaurant", "gastropub", "theme_restaurant", "halal_restaurant", "health_food_restaurant", "cafeteria", "food_court", "diner", "african_restaurant", "caribbean_restaurant",
         "middle_eastern_restaurant", "mediterranean_restaurant", "mexican_restaurant", "chinese_restaurant", "japanese_restaurant", "korean_restaurant", "bubble_tea", "tea_room", "smoothie_juice_bar"}
REGION = {r: k for k, rs in {"west": "WA OR CA NV AZ UT ID MT WY CO NM AK HI", "south": "TX OK AR LA MS AL TN KY GA FL SC NC VA WV DC MD DE", "midwest": "ND SD NE KS MN IA MO WI IL IN MI OH",
                             "northeast": "PA NY NJ CT RI MA VT NH ME"}.items() for r in rs.split()}
COMMON = 25
# Kinds of place that also carry a dish in their name, over and above LOOSE and the dish's own: the map files most
# creperies as pancake houses.
ALSO = {g: {t + "_restaurant" if t not in ("steakhouse", "pancake_house", "soul_food", "donut_shop", "ice_cream_shop") else t for t in ts.split()} for g, ts in {
    "noodles": "ramen vietnamese thai taiwanese", "hand-pulled-noodles": "noodle ramen sichuan", "rotisserie-chicken": "chicken peruvian dominican colombian", "soup-dumplings": "dim_sum taiwanese",
    "empanadas": "argentine dominican colombian venezuelan puerto_rican", "burritos": "texmex taco", "carne-asada": "taco", "crepes": "pancake_house french ice_cream_shop", "mochi": "donut_shop",
    "mariscos": "seafood", "omakase": "sushi", "izakaya": "sushi ramen", "katsu": "sushi", "neapolitan-pizza": "italian", "korean-bbq": "barbecue", "crab": "cajun_and_creole", "seafood-boil": "cajun_and_creole",
    "chicken-and-waffles": "soul_food pancake_house chicken", "italian-beef": "hot_dog", "ribs": "steakhouse", "curry": "nepalese", "laotian-food": "thai", "falafel": "syrian lebanese israeli kosher",
    "diet:vegan": "vegetarian thai ethiopian vietnamese chinese pizza indian mexican burger", "diet:vegetarian": "indian vietnamese thai chinese", "dumplings": "dim_sum noodle ramen taiwanese", "wings": "chicken pizza burger seafood", "tacos": "seafood burger", "ramen": "sushi vietnamese thai",
    "west-african-food": "nigerian senegalese", "trinidadian-food": "jamaican", "oaxacan-food": "taco", "chinese-bbq": "barbecue dim_sum"}.items()}
# A cuisine that is a state's own: every Mexican restaurant in New Mexico.
STATE = {"new-mexican-food": ("NM", {"mexican_restaurant"})}


def tables():
    """TAX_GUIDE, DISH_VIA and ASIAN as ../fetch-nearby-places.py has them."""
    tree = ast.parse(open(os.path.join(HERE, "..", "fetch-nearby-places.py"), encoding="utf-8").read())
    want = {"TAX_GUIDE", "DISH_VIA", "ASIAN"}
    return {n.targets[0].id: ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") in want}


def cards():
    out, cur = {}, None
    for f in sorted(glob.glob(os.path.join(CARDS, "*.txt"))):
        for line in open(f, encoding="utf-8"):
            line = line.rstrip("\n")
            if line.startswith("@"):
                slug, _, names = line[1:].partition(" ")
                cur = out[("diet:" if os.path.basename(f) == "diet.txt" and slug not in ("salad", "grain-bowls", "halal-food") else "") + slug] = {"names": [x.strip() for x in names.lstrip("~").split(",") if x.strip()], "rows": []}
            elif line.startswith("="):
                f4 = [x.strip() for x in line[1:].split("|")]
                cur["rows"].append(([x.strip() for x in f4[3].split(",") if x.strip()] if len(f4) > 3 else [], (re.search(r">([a-z0-9-]+)$", f4[0]) or [None, None])[1]))
    return out


def main():
    raw, out = sys.argv[1:3]
    T = tables()
    R = pickle.load(open(raw, "rb"))
    P = R["places"] + R["rest"]
    tr = [clock(p["hrs"]) for p in P]
    names = [plain(p["n"]) for p in P]
    towns = [plain(p["loc"]) for p in P]
    words = defaultdict(list)
    for i, n in enumerate(names):
        for w in set(n.split()):
            words[w].append(i)
    city_of = {}
    gates = tt.inside_airports(out)
    for c, ps in R["own"].items():
        for p in ps:
            if (p[9], p[8]) not in gates:
                city_of[(p[9], p[8], p[6], p[7])] = c
    where = [city_of.get((p["n"], p["st"], p["lat"], p["lng"]), "") for p in P]
    total = Counter(w for w in where if w)
    even = [p["ver"] & 14 for p in P]
    level = Counter(w for w, ok in zip(where, even) if w and ok)
    N = sum(level.values())
    by_tax = defaultdict(list)
    for i, p in enumerate(P):
        by_tax[p["tax"] or ""].append(i)

    def named(terms, ok=None):
        """Places with one of these in the name, unless it is only the name of their own town."""
        got, bar = set(), [plain(t[1:]) for t in terms if t.startswith("-")]
        for t in terms:
            if t.startswith("-"):
                continue
            t = plain(t)
            if not t:
                continue
            for i in words.get(t.split()[0], ()):
                if (ok is None or (P[i]["tax"] or "") in ok) and f" {t} " in f" {names[i]} " and t not in towns[i] and not any(b in names[i] for b in bar):
                    got.add(i)
        return got

    def said_words(terms, ids):
        """The words those names really carry, commonest first, one spelling of each, and whether some carry another."""
        groups, ids = [], sorted(ids)
        for t in (t for t in terms if not t.startswith("-")):
            has = {i for i in ids if f" {plain(t)} " in f" {names[i]} "}
            if not has:
                continue
            key = plain(t).replace(" ", "").rstrip("s")
            g = next((g for g in groups if g["key"].startswith(key) or key.startswith(g["key"])), None)
            if not g:
                g = {"key": key, "terms": [], "has": set()}; groups.append(g)
            g["has"] |= has
            g["terms"].append((len(has), t, key))
        groups.sort(key=lambda g: -len(g["has"]))
        every, got, pick = set().union(*(g["has"] for g in groups)) if groups else set(), set(), []
        for g in groups:
            # the shortest form, so that it is there in the longer ones too: “smash” for Smashburger, “tamale” for tamales
            low = min(len(k) for _, _, k in g["terms"]); short = [(n, t) for n, t, k in g["terms"] if len(k) == low]
            g["best"] = max((x for x in short if not any(y[1] != x[1] and y[1] in x[1] for y in short)), key=lambda x: x[0])
            if len(pick) == 3 or pick and (len(g["has"] - got) < 0.03 * len(every) or len(got) >= 0.97 * len(every)):
                continue
            pick.append(g["best"][1]); got |= g["has"]
        return pick, len(got) < len(every)

    sure = [bin(p["ver"]).count("1") + bool(p["hrs"]) for p in P]
    cell = lambda i: [P[i]["n"], P[i]["lab"] or "", P[i]["st"], P[i]["hrs"], int(P[i]["chain"]), where[i], P[i]["loc"], P[i]["reg"]]
    via = defaultdict(list)
    for tax, gs in T["DISH_VIA"].items():
        for g in gs.split():
            via[g].append(tax)
    kinds_of = defaultdict(list)
    for tax, g in T["TAX_GUIDE"].items():
        kinds_of[g].append(tax)
    guides, C, bases = {}, cards(), {}
    for g, card in C.items():
        types = [i for t in kinds_of.get(g, []) for i in by_tax.get(t, [])]
        if g == "asian-food":
            types = [i for t in T["ASIAN"] for i in by_tax.get(t, [])]
        if g == "donuts":   # filed as a coffee shop at most of its addresses, and the country's biggest donut counter all the same
            types += [i for i, p in enumerate(P) if p["n"] == "Dunkin'" and p["tax"] == "cafe"]
        pool = set(T["ASIAN"]) if g == "asian-food" else set(kinds_of.get(g, [])) | set(via.get(g, [])) | ALSO.get(g, set())
        called = named(card["names"], pool | LOOSE if pool else None) if card["names"] else set()
        if g in STATE:
            types = [i for t in STATE[g][1] for i in by_tax.get(t, []) if P[i]["reg"] == STATE[g][0]]
        # A kind the map hardly uses (vegan, dumplings) says less than the names do.
        if len(types) >= 20 and len(called - set(types)) <= 0.8 * len(types):
            by, base = "type", set(types)
        elif len(called) + len(types) >= COMMON:
            by, base = "name", called | set(types)
        elif via.get(g):
            by, base = "via", {i for t in via[g] for i in by_tax.get(t, [])}
        elif called or types:
            by, base = "name", called | set(types)
        else:
            continue
        bar = [plain(t[1:]) for t in card["names"] if t.startswith("-")]
        if bar:
            base = {i for i in base if not any(b in names[i] for b in bar)}
        bases[g] = base | called
        s = facts(P, tr, base)
        s["by"] = by
        if by == "name":
            s["w"], s["etc"] = said_words(card["names"], called)
        if by == "via":
            s["up"] = list(dict.fromkeys(T["TAX_GUIDE"][t] for t in sorted(via[g], key=lambda t: -len(by_tax.get(t, []))) if t in T["TAX_GUIDE"]))[:2]
        if len(base) < 60 and by != "via":
            seen, few = Counter(), []
            for i in sorted(base, key=lambda i: (P[i]["chain"], -sure[i], P[i]["n"])):
                k = (P[i]["loc"], P[i]["reg"])
                if seen[k] < 2 and len(few) < 30:
                    seen[k] += 1; few.append(i)
            s["few"] = [cell(i) for i in sorted(few, key=lambda i: (P[i]["reg"], P[i]["loc"], P[i]["n"]))]
        s["kinds"] = sorted(via.get(g, []) if by == "via" else kinds_of.get(g, []), key=lambda t: -len(by_tax.get(t, [])))[:3]
        n_city = Counter(where[i] for i in base if where[i])
        s["top"] = [[c, n] for c, n in n_city.most_common(24) if n >= 3][:12]
        n_even = Counter(where[i] for i in base if where[i] and even[i])
        e_all = sum(n_even.values()) or 1
        times = {c: (n / level[c]) / (e_all / N) for c, n in n_even.items() if n >= 4 and level[c] >= 45}
        s["hi"] = [[c, n_city[c], round(times[c], 1)] for c in sorted(times, key=lambda c: -times[c] * math.sqrt(min(n_city[c], 12)))[:14] if times[c] >= 1.6]
        want, at = {c for c, _ in s["top"]} | {c for c, _, _ in s["hi"]}, defaultdict(list)
        for i in base:
            if where[i] in want:
                at[where[i]].append(i)
        said = called
        s["ex"] = {c: [cell(i) for i in sorted(ids, key=lambda i: (P[i]["chain"], i not in said, -sure[i], P[i]["n"]))[:2]] for c, ids in at.items()}
        guides[g] = s
    # A style's examples come from the guide's own places, or from those of the guide the style links to: a pizza place named
    # for Detroit, not any restaurant with Detroit in its name.
    for g, s in guides.items():
        rows = []
        for terms, to in C[g]["rows"]:
            got = named(terms) & (bases[g] | bases.get(to, set())) if terms and not g.startswith("diet:") else set()
            pick, states, regions, brands = [], set(), Counter(), set()
            own = named(terms[:1]) if got else set()      # "Biang Biang Noodles" before a "Xian Noodle Place", for biang biang
            for i in sorted(got, key=lambda i: (P[i]["chain"], i not in own, not where[i], -sure[i], -total.get(where[i], 0), P[i]["n"])):
                p = P[i]
                if p["reg"] in states or names[i] in brands or regions[REGION.get(p["reg"])] >= 1 and len(regions) < 3 and len(got) > 12:
                    continue
                pick.append(cell(i)); states.add(p["reg"]); regions[REGION.get(p["reg"])] += 1; brands.add(names[i])
                if len(pick) == 3:
                    break
            rows.append([len(got), pick])
        s["st"] = rows
    a = facts(P, tr, range(len(P)))
    with open(os.path.join(out, "dish-stats.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write('{"source": ' + json.dumps(f"Overture Maps Foundation, places release {R['release']}") + ', "all": ' + json.dumps(a, separators=(",", ":")) + ', "guides": {\n' +
                ",\n".join(json.dumps(k) + ": " + json.dumps(guides[k], ensure_ascii=False, separators=(",", ":")) for k in sorted(guides)) + "\n}}\n")
    print("guides", len(guides), dict(Counter(s["by"] for s in guides.values())), "without numbers:", " ".join(k for k in C if k not in guides))


def clock(enc):
    """What a posted week says, or None with fewer than five days known."""
    h = tt.spans(enc)
    if not h:
        return None
    days = [d for d in h if d is not None]
    if len(days) < 5:
        return None
    on = [d for d in days if d]
    if not on:
        return None
    op, cl = sorted(min(a for a, b in d) for d in on), sorted(max(b for a, b in d) for d in on)
    split = sum(1 for d in on if len(d) > 1 and any(52 <= x[1] <= 64 and y[0] - x[1] >= 4 and y[0] <= 76 for x, y in zip(sorted(d), sorted(d)[1:])))
    round_clock = all(any(b - a >= 95 for a, b in d) for d in on)
    return {"op": op[len(op) // 2], "cl": cl[len(cl) // 2], "late": sum(1 for x in cl if x >= 92) >= 4, "early": sum(1 for x in op if x <= 32) >= 4, "shut3": sum(1 for x in cl if x <= 60) >= 4,
            "gap": split >= 3, "mon": None if h[0] is None else not h[0], "sun": None if h[6] is None else bool(h[6]), "all": round_clock}


def facts(P, tr, ids):
    ids = list(ids)
    price = Counter(P[i]["price"] for i in ids)
    k = [tr[i] for i in ids if tr[i]]
    o, c = sorted(t["op"] for t in k if not t["all"]), sorted(t["cl"] for t in k if not t["all"])
    mon, sun = [t["mon"] for t in k if t["mon"] is not None], [t["sun"] for t in k if t["sun"] is not None]
    h = {"n": len(k), "op": o[len(o) // 2] if o else 0, "cl": c[len(c) // 2] if c else 0, **{f: sum(1 for t in k if t[f]) for f in ("late", "early", "shut3", "gap", "all")},
         "mon": sum(mon), "monk": len(mon), "sun": sum(sun), "sunk": len(sun)}
    return {"n": len(ids), "ind": sum(1 for i in ids if not P[i]["chain"]), "price": [price.get(q, 0) for q in (1, 2, 3, 4)], "h": h}


if __name__ == "__main__":
    main()
