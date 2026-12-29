"""One store on a chain's own list confirms one listing.

  python one_store.py TABLE DATA OUT         DATA holds atp_food.parquet, atp_food2.parquet, addr_all.parquet, gov.parquet and, when
                                             chain_pages.py has been run, chain_pages.json. OUT is the table with the result
  python one_store.py TABLE DATA REPORT show writes only a report, which chain_pages.py works from

match.py gives every listing the nearest store of its chain, so one store vouched for two: the shop and its old address across
the street (a Chipotle at 1497 and at 1492 3rd Ave), or the same shop recorded twice. Here every store goes to the listing that
fits it best, by street address first and then by pin, and a listing whose pin is off by up to three miles still finds its store
by the address. Its hours and features are then that store's. What is left over:

  at the same door as the listing that got the store,
  or with its phone number                               one shop recorded twice: joined, each giving what the other lacks
  elsewhere                                              loses the chain's evidence and the hours that came with it, and goes
                                                         unless an inspection or its own website shows it is open

A branch that only its map record speaks for: its own store page decides (chain_pages.py). Where that cannot be read it goes when
the chain's list has at least 11 of the 12 branches nearest to it and not this one. Where the list has holes (half of Dunkin',
half of Little Caesars, Subway here and there) that says nothing, and the branch stays.

And when the chain gives its shop another street number than the listing does, the chain is right about its own shop, as long as
its address and point agree with each other (check-addresses.py).
"""
import collections, json, math, os, random, re, subprocess, sys, time
import duckdb, numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hours as H
from stores import MACROS, candidates, gone, load
from web_read import holiday

# off-list branches of these had pages that were still up (Subway, four of five), or their list holds only half their shops
GAPS = {"subway", "dunkin", "littlecaesars", "jackinthebox"}
# and of these the list holds every shop, so even a cluster of missing ones is a cluster of closings (Starbucks shut hundreds in September 2025 and again in 2026)
COMPLETE = {"starbucks"}

TABLE, DATA, OUT = sys.argv[1:4]
SHOW, t0 = len(sys.argv) > 4, time.time()
say = lambda *a: print(*a, f"[{time.time()-t0:.0f}s]", flush=True)
c = duckdb.connect()
c.execute("set threads=8; set memory_limit='4GB'")
c.execute(MACROS)
cols = [r[0] for r in c.execute(f"describe select * from '{TABLE}'").fetchall()]
c.execute(f"create table f as select id,ck(name) ck,ck(brand) bk,y lat,x lng,hs(street) h,tel(phone) ph,onlist,ver from '{TABLE}'")
load(c, DATA + "/atp_food.parquet", 1)
load(c, DATA + "/atp_food2.parquet", 2)
lost, twin = gone(c)

# every pair of a listing and a store it could be; a store in both runs is one store
pairs = {}
for n, t in ((1, "a"), (2, "a2")):
    pin = c.execute(candidates(n)).fetchall()
    door = c.execute(f"""select f.id,ac.aid,-mi(f.lat,f.lng,ac.lat,ac.lng) from f join {t} ac on f.h=ac.h and f.h<>'' and floor(f.lat*10)=floor(ac.lat*10) and floor(f.lng*10)=floor(ac.lng*10)
     where mi(f.lat,f.lng,ac.lat,ac.lng) between .16 and 3 and same_name(f.ck,f.bk,ac.k,'')""").fetchall()
    pairs[n] = pin + door
S = {n: {r[0]: r[1:] for r in c.execute(f"""select aid,spider,k,st,ph,lat,lng,"addr:city",left(coalesce("addr:postcode",''),5),brand,phone,opening_hours,drive_through,outdoor_seating,internet_access,delivery from {t}""").fetchall()} for n, t in ((1, "a"), (2, "a2"))}
chains = {s[1] for n in S for s in S[n].values()}
key = lambda n, a: (1, a) if n == 1 else (1, twin[a]) if a in twin else None if a in lost else (2, a)
ids = {p[0] for n in pairs for p in pairs[n]} | {r[0] for r in c.execute("select id from f where onlist").fetchall()}
c.execute("create table want as select unnest(?) id", [list(ids)])
F = {r[0]: dict(zip(cols, r)) for r in c.execute(f"select {','.join(cols)} from '{TABLE}' where id in (select id from want)").fetchall()}
K = {r[0]: r[1:] for r in c.execute("select id,ck,bk from f").fetchall()}
say("listings", len(K), "on a list or near a store of their chain", len(F), "stores", len(S[1]), len(S[2]))

ONE = dict(one="1", two="2", three="3", four="4", five="5", six="6", seven="7", eight="8", nine="9", ten="10")


def line_of(s):
    """A street line without markup ("<p>1318 Louisiana Street") and with its number in digits ("One Solomont Way")."""
    s = re.sub(r"<[^>]*>", " ", s or "").strip()
    m = re.match(r"(?i)(one|two|three|four|five|six|seven|eight|nine|ten)\b(?=\s+(?!mile)\w)", s)
    return ONE[m[1].lower()] + s[m.end():] if m else s


num = lambda s: (re.match(r"\s*(\d+)", line_of(s)) or [0, ""])[1]


def nums(s):
    """The street number as it may be written: 40-10 and 4010 on the same street in Queens, 115-117 and 117."""
    m = re.match(r"\s*(\d+)(?:\s*[-–]\s*(\d+))?(?![\d-]*(?:st|nd|rd|th)\b)", line_of(s), re.I)
    return {m[1]} | ({m[1] + m[2], m[2]} if m[2] else set()) if m else set()


DIR = dict(north="n", south="s", east="e", west="w", northeast="ne", northwest="nw", southeast="se", southwest="sw")
TYPES = """street st avenue ave av road rd boulevard blvd drive dr highway hwy parkway pkwy lane ln place pl court ct plaza plz square sq route rte rt turnpike tpke
    expressway expy circle cir center centre ctr terrace ter way wy trail trl freeway fwy the of us state sr county cr suite ste unit road and at""".split()
ORD = dict(first="1st", second="2nd", third="3rd", fourth="4th", fifth="5th", sixth="6th", seventh="7th", eighth="8th", ninth="9th", tenth="10th")
SKIP = set(DIR) | set(DIR.values()) | set(TYPES)


def road(s):
    s = re.sub(r"[,#(].*|\b(?:ste|suite|unit|spc|space|bldg|building)\b.*", "", re.sub(r"^\s*[\d-]+[a-z]?\s+", "", line_of(s).lower().replace(".", "").replace("'", "")))
    return {ORD.get(w, w) for w in re.findall(r"[a-z0-9]+", s)} - SKIP


def one_road(a, b):
    a, b = road(a), road(b)
    return bool(a & b) or any(len(x) > 4 and len(y) > 4 and (x[:5] == y[:5]) for x in a for y in b)


tel = lambda s: re.sub(r"\D", "", s or "")[-10:]
fit = {}
for n in pairs:
    for i, a, d in pairs[n]:
        k = key(n, a)
        if not k:
            continue
        s, f = S[n][a], F[i]
        hn, st = bool(nums(f["street"]) & nums(s[2])), one_road(f["street"], s[2])
        if K[i][1] == s[1] and K[i][0] != s[1] and K[i][0] in chains:      # tagged with a sister chain's brand: a Wetzel's Pretzels is not an Auntie Anne's
            continue
        if d < 0 and not (hn and st):
            continue
        d, bare = abs(d), not num(f["street"]) and not road(f["street"])
        cost = min(d, .3) + (.4 if bare else 0 if hn and st else .08 if hn else .25 if st or not num(s[2]) else .35)
        cost -= .03 * (len(tel(f["phone"])) == 10 and tel(f["phone"]) == s[3]) + .01 * bool(f["ver"] & 8) + .01 * bool(f["ver"] & 5) + .005 * bool(f["hours"])
        if (i, k) not in fit or cost < fit[(i, k)][0]:
            fit[(i, k)] = (cost, d, hn, st)
L, R = sorted({i for i, _ in fit}), sorted({k for _, k in fit})
li, ri = ({x: j for j, x in enumerate(z)} for z in (L, R))
_, lab = connected_components(coo_matrix((np.ones(len(fit)), ([li[i] for i, _ in fit], [len(L) + ri[k] for _, k in fit])), shape=(len(L) + len(R),) * 2), directed=False)
groups = collections.defaultdict(list)
for (i, k), v in fit.items():
    groups[lab[li[i]]].append((i, k, v[0]))
store_of = {}
for g in groups.values():
    a, b = sorted({x[0] for x in g}), sorted({x[1] for x in g})
    pa, pb = ({x: j for j, x in enumerate(z)} for z in (a, b))
    M = np.full((len(a), len(b)), 1e3)
    for i, k, v in g:
        M[pa[i], pb[k]] = v
    for x, y in zip(*linear_sum_assignment(M)):
        if M[x, y] < 1e2:
            store_of[a[x]] = b[y]
listing_of = {k: i for i, k in store_of.items()}
near = {}
for (i, k), v in sorted(fit.items(), key=lambda x: -x[1][0]):
    near[i] = k
say("stores with a listing", len(store_of), "listings found by their address", sum(1 for i, k in store_of.items() if fit[(i, k)][1] > .16))

join, off = {}, []
for i, f in F.items():
    if i in store_of:
        continue
    if i not in near:
        if f["onlist"]:
            off.append(i)
        continue
    k = near[i]
    o, s = listing_of.get(k), S[k[0]][k[1]]
    g = F[o] if o else None
    bare = not num(f["street"]) and not road(f["street"])
    together = g and math.hypot((f["y"] - g["y"]) * 69, (f["x"] - g["x"]) * 69 * math.cos(math.radians(f["y"])))
    call = tel(f["phone"]) if len(tel(f["phone"])) == 10 else "-"
    if g and (call in (tel(g["phone"]), s[3]) or bare and fit[(i, k)][1] < .05 or nums(f["street"]) & nums(g["street"]) and (one_road(f["street"], g["street"]) or together < .1)
              or nums(f["street"]) & nums(s[2]) and one_road(f["street"], s[2])) and (f["onlist"] or K[i][0] == K[o][0] or K[i][1] == K[o][1] != ""):
        join[i] = o
    elif f["onlist"]:
        off.append(i)

older = {a: b for b, a in twin.items()}
has = lambda x: 1 * (x[11] in ("yes", "only")) | 2 * (x[12] == "yes") | 4 * (x[13] in ("wlan", "yes")) | 16 * (x[14] == "yes")
seen = {}


def of_store(k):
    """The store's hours and features as verify.py reads them: the older run's hours first, the newer one was read in Christmas week."""
    if k not in seen:
        a, b = (S[1][k[1]], S[2].get(older.get(k[1]))) if k[0] == 1 else (None, S[2][k[1]])
        w = H.osm(b[10]) if b and b[10] else None
        seen[k] = H.enc(holiday(H.osm(a[10])) if w is None and a and a[10] else w), has(a or b)
    return seen[k]


new, C = {}, collections.Counter()         # id -> the row as it will be
for i, k in store_of.items():
    f, (hrs, fl) = F[i], of_store(k)
    g = {**f, "onlist": True, "ver": f["ver"] | 2, "brand": f["brand"] or S[k[0]][k[1]][8], "hours": hrs or (f["hours"] if f["ver"] & 4 else ""), "flags": f["flags"] & 40 | fl}
    if g != f:
        C.update(["newly on the list"] * (not f["onlist"]) + ["other hours"] * (g["hours"] != f["hours"] != "") + ["hours at last"] * (g["hours"] != f["hours"] == "") + ["other features"] * (g["flags"] != f["flags"]))
        new[i] = g
for i, o in join.items():
    f, g = F[i], new.get(o) or dict(F[o])
    for a in ("phone", "web", "brand", "tax", "zip", "city", "reg") + (("hours",) if f["ver"] & 4 else ()):
        g[a] = g[a] or f[a]
    if not num(g["street"]) and num(f["street"]):
        g["street"], g["zip"], g["city"] = f["street"], f["zip"] or g["zip"], f["city"] or g["city"]
    g.update(ver=g["ver"] | f["ver"], flags=g["flags"] | f["flags"] & 40, vdate=max(g["vdate"] or "", f["vdate"] or ""), conf=max(g["conf"], f["conf"]), price=g["price"] or f["price"], seats=g["seats"] or f["seats"], onlist=True)
    new[o] = g
for i in off:
    f = F[i]
    new[i] = {**f, "ver": f["ver"] & ~2, "onlist": False, "hours": "", "flags": f["flags"] & 40}

# the chain's own street address for its shop, where the listing gives another number, or none, and nothing else backs that one
PLAIN = re.compile(r"^\d+[a-z]?(?:-\d+)? +(?:[nsew]{1,2}\.? )?[a-z0-9][\w.'’ -]{2,38}$", re.I)
moved = []
for i, k in store_of.items():
    f, s = new.get(i) or F[i], S[k[0]][k[1]]
    st = re.sub(r"\s*(?:,|#|\b(?:ste|suite|unit|spc|space|bldg|building)\b).*$", "", s[2] or "", flags=re.I).strip()
    if s[7] and f["zip"] and s[7][:2] != f["zip"][:2]:          # an IHOP in Macon whose entry gives an address near Atlanta: its point or its address is wrong
        continue
    if re.match(r"(?i)\s*(?:1|100|123|1234) main st", s[2] or "") and "main" not in road(f["street"]):       # a placeholder
        continue
    if not num(s[2]) or f["ver"] & 5 or re.search(r"(?i)\b(?:terminal|concourse|gates?|airport)\b", f["street"] or "") or nums(f["street"]) & nums(s[2]) or re.search(rf"(?<![\d-]){num(s[2])}(?![\d-])", f["street"] or ""):
        continue
    if PLAIN.match(st) and re.search(r"[a-z]{3}|\d(?:st|nd|rd|th)\b", re.sub(r"(?i)\b(?:north|south|east|west)\b", "", st), re.I) and not re.search(r"(?i)\bbox\b|\bexit\b|\bmile\b", st):
        moved.append((i, f["street"], s[2], fit[(i, k)][1], len(tel(f["phone"])) == 10 and tel(f["phone"]) == s[3], one_road(f["street"], s[2])))

# a branch only the map speaks for, among branches the chain lists
size = collections.Counter(s[1] for n in S for a, s in S[n].items() if n == 1 or a not in twin and a not in lost)
known = {k for k, v in size.items() if v >= 15}
chain_of = {}
heads = collections.defaultdict(list)            # by the name alone: a brand tag also sits on places that only sound alike (Akron's Farmer Boy, "Farmer Boys")
for k in sorted(known, key=len, reverse=True):
    if len(k) >= 5:
        heads[k[:5]].append(k)
for i, (a, b) in K.items():
    k = a if a in known else next((k for k in heads.get(a[:5], ()) if a.startswith(k) and (b == k or i in near and S[near[i][0]][near[i][1]][1] == k)), None)
    if k:
        chain_of[i] = k
pos = {r[0]: r[1:] for r in c.execute("select id,lat,lng,ver from f").fetchall()}
by = collections.defaultdict(list)
for i, k in chain_of.items():
    if i not in join:
        by[k].append(i)
alone, holes, spared = [], collections.Counter(), []
for k, L_ in by.items():
    if len(L_) < 13:
        continue
    has = np.array([i in store_of for i in L_])
    weak = [j for j, i in enumerate(L_) if not has[j] and not ((new.get(i) or {"ver": pos[i][2]})["ver"] & 5)]
    if not weak:
        continue
    xy = np.array([(pos[i][0] * 69, pos[i][1] * 69 * math.cos(math.radians(pos[i][0]))) for i in L_])
    d, near12 = cKDTree(xy).query(xy[weak], k=13)
    for j, js, ds in zip(weak, near12, d):
        n = int(has[[q for q in js if q != j][:12]].sum())
        (alone if n >= 11 else spared).append((L_[j], k, n, float(ds[1])))
        holes.update([k] if n < 11 else [])
page = json.load(open(DATA + "/chain_pages.json")) if os.path.exists(DATA + "/chain_pages.json") else {}
up = {i for i, v in page.items() if v == "open" and i not in store_of and i not in join}
c.execute("create table up as select unnest(?) id", [list(up - set(F))])
F.update({r[0]: dict(zip(cols, r)) for r in c.execute(f"select {','.join(cols)} from '{TABLE}' where id in (select id from up)").fetchall()})
up &= set(F)
for i in up:
    new[i] = {**(new.get(i) or F[i])}
    new[i]["ver"] |= 4
why = {i: "one shop twice" for i in join}
for L, what in ((alone, "not on the list, its neighbors are"), (spared, "not on the list")):
    for i, k, *_ in L:
        if page.get(i) == "gone":
            why[i] = "its page is gone"
        elif i not in up and (k in COMPLETE if L is spared else k not in GAPS):
            why[i] = what
why.update({i: "an old address" for i, f in new.items() if not f["ver"] and i not in why})
say("pairs", dict(C), "| chain pages", dict(collections.Counter(page.values())), "up", len(up))
say("goes", len(why), dict(collections.Counter(why.values())))

if SHOW:
    import json
    json.dump(dict(alone=alone, spared=spared, moved=moved, off=off, join=list(join.items()), stores=len(store_of)), open(OUT, "w", encoding="utf-8"), default=str)
    random.seed(7)
    line = lambda i: f"{F[i]['name'] if i in F else '?'} v{F[i]['ver'] if i in F else pos[i][2]} {F[i]['street'] if i in F else ''}, {F[i]['city'] if i in F else ''} {tel(F[i]['phone'])[-4:] if i in F else ''}"
    def st(i):
        k = near.get(i)
        return f" || list: {S[k[0]][k[1]][8]} {S[k[0]][k[1]][2]} {S[k[0]][k[1]][3][-4:]} {fit[(i, k)][1]:.2f}mi, listing {line(listing_of[k]) if k in listing_of else None}" if k else ""
    print("## JOINED"); [print("  ", line(i), "->", line(o)) for i, o in random.sample(list(join.items()), 30)]
    keep5 = [i for i in off if new[i]["ver"] & 5]
    print("## LOSES THE CHAIN'S EVIDENCE, STAYS", len(keep5)); [print("  ", line(i), st(i)) for i in random.sample(keep5, min(45, len(keep5)))]
    go = [i for i in off if not new[i]["ver"]]
    print("## LOSES IT AND GOES", len(go)); [print("  ", line(i), st(i)) for i in random.sample(go, min(50, len(go)))]
    c.execute("create table al as select unnest(?) id", [[a[0] for a in alone]])
    A = {r[0]: r[1:] for r in c.execute(f"select id,name,street,city,reg,phone,conf,web,ver from '{TABLE}' where id in (select id from al)").fetchall()}
    print("## MAP ALONE, AMONG LISTED BRANCHES", len(alone), collections.Counter(a[1] for a in alone).most_common(50))
    for a in random.sample(alone, min(60, len(alone))):
        r = A[a[0]]; print(f"   {r[0]} | {r[1]}, {r[2]} {r[3]} | {tel(r[4])[-4:]} conf {r[5]:.3f} | {a[2]}/12, next {a[3]:.1f} mi | {(r[6] or '')[:70]}")
    print("## THE CHAIN GIVES ANOTHER NUMBER")
    for m in random.sample(moved, 70): print("  ", F[m[0]]["name"], "|", m[1], "=>", m[2], f"| {F[m[0]]['city']} {m[3]:.2f}mi", "same phone" if m[4] else "", "same road" if m[5] else "")
    sys.exit()

# the chain's address, where it stands up
def row(i):
    return new.get(i) or F[i]


tmp, good = OUT + ".moved.parquet", OUT + ".moved_ok.parquet"
c.execute("create table mv(id varchar, x double, y double, zip varchar, street varchar)")
cand = {}
for i, old, st, d, *_ in moved:
    s = S[store_of[i][0]][store_of[i][1]]
    if i in why:
        continue
    f = row(i)
    cand[i] = {**f, "street": re.sub(r"\s+", " ", st).strip(" ,"), "x": s[5] if d > .03 else f["x"], "y": s[4] if d > .03 else f["y"], "zip": s[7] or f["zip"], "city": f["city"] or s[6], "phone": s[9] or f["phone"]}
c.execute("insert into mv select unnest(?),unnest(?),unnest(?),unnest(?),unnest(?)", [list(cand)] + [[g[k] for g in cand.values()] for k in ("x", "y", "zip", "street")])
c.execute(f"copy mv to '{tmp}' (format parquet)")
r = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "check-addresses.py"), DATA + "/addr_all.parquet", DATA + "/gov.parquet", tmp, good], capture_output=True, text=True, encoding="utf-8")
assert r.returncode == 0, r.stderr[-800:]
fine = {x[0] for x in c.execute(f"select id from '{good}'").fetchall()}
for f in (tmp, good):
    os.remove(f)
new.update({i: g for i, g in cand.items() if i in fine})
say("the chain's address taken", len(fine), "of", len(cand))

import pyarrow as pa
rows = [f for i, f in new.items() if i not in why]
types = {x[0]: x[1] for x in c.execute(f"describe select * from '{TABLE}'").fetchall()}
part = pa.table({k: [f[k] for f in rows] for k in cols})
c.execute("create table off as select unnest(?) id", [list(set(why) | {f["id"] for f in rows})])
c.execute(f"""copy (select * from '{TABLE}' where id not in (select id from off) union all by name select {','.join(f'cast("{k}" as {types[k]}) "{k}"' for k in cols)} from part) to '{OUT}' (format parquet, compression zstd)""")
n, m = (c.execute(f"select count(*), count(distinct id), sum(onlist::int), sum((hours<>'')::int) from '{f}'").fetchone() for f in (TABLE, OUT))
assert m[0] == m[1] == n[0] - len(why), (n, m, len(why))
say("table", n[0], "->", m[0], "on a list", n[2], "->", m[2], "with hours", n[3], "->", m[3])
