#!/usr/bin/env python3
"""The numbers for a college page email, straight from Savor Scout's data.

    python outreach/campus_numbers.py "<school name>" ["<school name>" ...]
    python outreach/campus_numbers.py --ranks "<school name>"     also its rank in every grouping we rank

For each school: its campus slug, short name, places to eat within a 10-minute walk (w), within a
mile (n) and within three miles (n3), the busiest food streets, whether the campus page exists in
the build, a suggested number line for the email, and the campus page URL. Use only these numbers."""
import os, re, sys, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "social", "pipeline"))
import lab  # noqa: E402


def page_live(slug):
    """Whether the campus page exists: in the local build when there is one, else on the live site. Nov 30: the
    build is git-ignored and a container restart deleted it, so every school read "page=NO" though all were live.
    Unknown addresses get a real 404 since Nov 29, so a 200 means the page is there."""
    if os.path.isdir(os.path.join(ROOT, "build", "campus")):
        return os.path.exists(os.path.join(ROOT, "build", "campus", f"{slug}.html"))
    try:
        req = urllib.request.Request(f"https://www.savorscout.net/campus/{slug}", method="HEAD",
                                     headers={"User-Agent": "savorscout-outreach/1.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status == 200
    except Exception:
        return False

def norm(s):
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", s.lower()).split())

IDX = [(s, [c["n"]] + c.get("al", []) + ([c["a"]] if c.get("a") else [])) for s, c in lab.CAMP.items()]

def find(q):
    qn, best = norm(q), []
    if q in lab.CAMP:
        return q
    for s, names in IDX:
        for n in names:
            nn = norm(n)
            if nn == qn:
                return s
            if qn and qn in nn:
                best.append((len(nn), s))
    return sorted(best)[0][1] if best else None

ABBR = {"St": "Street", "Ave": "Avenue", "Rd": "Road", "Blvd": "Boulevard", "Dr": "Drive", "Pkwy": "Parkway", "Ln": "Lane", "Pl": "Place"}

def street(st):
    # Dec 6: whole words only. A plain replace turned "N State St" into "North Streetate Street" (Western Washington).
    st = re.sub(r" (St|Ave|Rd|Blvd|Dr|Pkwy|Ln|Pl)\b\.?", lambda m: " " + ABBR[m.group(1)], st)
    return re.sub(r"^(N|S|E|W) ", lambda m: {"N": "North ", "S": "South ", "E": "East ", "W": "West "}[m.group(1)], st)

RANKS = "--ranks" in sys.argv
GROUPS = lab.all_groups() if RANKS else []

def ordinal(k):
    return f"{k}{'th' if 10 <= k % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(k % 10, 'th')}"

for q in [a for a in sys.argv[1:] if a != "--ranks"]:
    s = find(q)
    if not s:
        print(f"{q}: NOT FOUND in Savor Scout's campus data (skip this school)")
        continue
    p = lab.SCENE.get(s, {})
    w, n, n3 = p.get("w", 0), p.get("n", 0), p.get("n3", 0)
    sts = [x for x in p.get("st", []) if x[1] >= 3 and len(x[0]) > 3][:2]
    page = page_live(s)
    if w >= 15:
        line = f"we count {w} places to eat within a 10-minute walk of campus" + (f" and {n} within a mile" if n >= 2 * w else "")
    elif n >= 15:
        line = f"we count {n} places to eat within a mile of campus" + (f" and {n3} within three miles" if n3 >= 2 * n else "")
    else:
        line = f"we count {n3} places to eat within three miles of campus"
    if sts:
        line += ", with " + " and ".join(street(x[0]) for x in sts) + (" the busiest food streets" if len(sts) > 1 else " the busiest food street")
    print(f"{q} -> {s} | {lab.short(s)} | {lab.CAMP[s].get('c')}, {lab.CAMP[s].get('r')} | w={w} n={n} n3={n3} | "
          f"page={'yes' if page else 'NO (skip)'} | line: \"{line}\" | https://www.savorscout.net/campus/{s}")
    if RANKS and s in lab.SCENE:
        for g in GROUPS:
            if s not in g["members"] or not all(lab.comparable(m, "w") for m in g["members"]) or len(g["members"]) < 5:
                continue
            rows = lab.ranking(g["members"], "w")
            r = next((rk for rk, sl, v in rows if sl == s), None)
            if r:
                top = rows[0]
                print(f"    {ordinal(r)} of {len(rows)} in {g['desc'] if 'desc' in g else g['title']} ({g['key']}); "
                      f"#1 is {lab.short(top[1])} with {top[2]}")
