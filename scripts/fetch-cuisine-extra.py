"""Per-listing facts for the campus x cuisine pages: the listing's own website
domain, and the other places to eat within 0.05 miles of it (its block), from
the same cleaned Overture places the site uses (scripts/fetch-nearby-places.py,
run up to its first output). Writes scripts/data/cuisine-extra.json.

Run after scripts/fetch-nearby-places.py has refreshed campus-cuisine.json:

    python3 scripts/fetch-cuisine-extra.py

It reads the same Overture cache that script reads (about 25 minutes). The
pages use it in scripts/lib/cuisine-formats.js: what is next door to each
place, and a website shown only when its domain is plainly the place's own."""
import json, os, re, sys, math
from collections import Counter
REPO = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(REPO, "scripts", "fetch-nearby-places.py")
src = open(SRC).read()
a = src.index("result, short = {}, 0")
b0, b1 = src.index("LABEL_FIX = {"), src.index("KIND_FIX = {")
ns = {"__file__": SRC, "__name__": "fetch_part"}
sys.argv = [SRC, "--only", "none"]
exec(compile(src[:a], SRC, "exec"), ns)
exec(compile(src[b0:b1], SRC, "exec"), ns)
near, scene_label, cuisine, norm = ns["near"], ns["scene_label"], ns["cuisine"], ns["norm"]
cc = json.load(open(os.path.join(REPO, "scripts", "data", "campus-cuisine.json")))
NB = 0.05
out, miss, tot = {}, 0, 0
def key(x):
    return f'{x["n"]}|{x["lat"]:.5f}|{x["lng"]:.5f}'
for pr in cc["pages"]:
    for x in pr["places"] + (pr.get("far") or []):
        k = key(x)
        if k in out:
            continue
        tot += 1
        here = near(x["lat"], x["lng"], NB)
        me = [p for d, p in here if d < 0.02 and norm(p["n"]) == norm(x["n"])]
        self_ = me[0] if me else None
        if not self_:
            miss += 1
        names = {norm(x["n"])}
        nbrs = []
        for d, p in sorted(here, key=lambda dp: dp[0]):
            nk = norm(p["n"])
            if nk in names:
                continue
            names.add(nk)
            lab = scene_label(p) or {"fast_food_restaurant": "Fast food", "cafe": "Café", "bar": "Bar"}.get(p["cat"]) or (cuisine(p) or None)
            nbrs.append((d, p, lab))
        labs = Counter(l for _, _, l in nbrs if l)
        e = {}
        if self_ and self_.get("dom"):
            e["w"] = self_["dom"]
        if nbrs:
            e["nb"] = len(nbrs)
            e["nk"] = [[l, c] for l, c in labs.most_common(3)]
            e["nn"] = [[p["n"], int(round(d * 5280 / 10.0) * 10), l or "", 1 if p.get("chain") else 0] for d, p, l in nbrs[:3]]
        out[k] = e
json.dump({"source": cc["source"], "radius_mi": NB, "about": __doc__.strip().split("\n")[0], "places": out},
          open(os.path.join(REPO, "scripts", "data", "cuisine-extra.json"), "w"), separators=(",", ":"), ensure_ascii=False)
print(f"listings: {tot}; matched to a cleaned place: {tot - miss}; with a website: {sum(1 for e in out.values() if 'w' in e)}; "
      f"with a neighbour within {NB} mi: {sum(1 for e in out.values() if e.get('nb'))}", file=sys.stderr)
