"""Shops on a chain's own list that have not opened yet, or are gone.

  python no_hours.py find TABLE DATA WEB       entries without opening hours, in both runs, on lists that give hours for nearly every shop
  python web_check.py WEB 0 40 4               reads the store page of each that has one
  python no_hours.py read DATA WEB             writes DATA/no_hours.json: listing id -> "open" or why it goes
  python no_hours.py apply TABLE DATA OUT      takes them off

A mall in White Plains that shut in 2023 still had an Auntie Anne's and a Carvel on their chains' lists, both without hours. On
Dec 29, 2026, 12% of such shops in Florida, Delaware and New York had been inspected lately, of the others 55%. Their store pages
said "coming soon", were dead, or left the hours blank where every other branch had them.

Stays: a shop with an inspection or a website of its own, one whose store page does give hours, one that gave hours in the older
run (a campus branch on winter break), and a campus counter of a chain that runs them or an airport counter with a page of its
own, which seldom post hours. Dunkin' leaves the hours out for shops that are inspected like any other, so its entries count as
they are.
"""
import collections, json, math, os, re, subprocess, sys
import duckdb
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)

ENOUGH = .85                                    # the part of a chain's shops that must have hours before a blank means something
AS_THEY_ARE = {"dunkin"}
CAMPUS = {"einsteinbrosbagels", "qdoba", "jimmyjohns", "shakeshack", "jamba", "moessouthwestgrill", "tropicalsmoothiecafe", "chickfila", "burgerking", "tacobell", "pandaexpress", "smashburger", "justlovecoffeecafe", "whichwich"}
DRAWN = re.compile(r"facebook|instagram|google|yelp|doordash|burgerking|^bk\.com|popeyes|captainds|arbys|starbucks|dunkin|littlecaesars")      # pages that say nothing to a reader

host = lambda u: re.sub(r"^www\.", "", re.sub(r"^https?://", "", u).split("/")[0].lower())
path = lambda u: re.sub(r"^https?://[^/]+/?", "", u or "").split("?")[0].strip("/")
clean = lambda u: re.sub(r"([?&])(utm_[^=&]+|y_source)=[^&#]*", "", u).rstrip("?&")


def find(table, data, web):
    from stores import MACROS, load
    c = duckdb.connect(); c.execute("set threads=6; set memory_limit='4GB'"); c.execute(MACROS)
    load(c, data + "/atp_food.parquet", 1); load(c, data + "/atp_food2.parquet", 2)
    c.execute(f"create table f as select id,name,ck(name) ck,ck(brand) bk,y lat,x lng,hs(street) h,tel(phone) ph,ver,street,city,reg,web from '{table}' where ver & 2 > 0 and ver & 5 = 0")
    near = lambda t: f"""floor(f.lat*20)=floor({t}.lat*20) and floor(f.lng*20)=floor({t}.lng*20) and mi(f.lat,f.lng,{t}.lat,{t}.lng)<.3 and same_name(f.ck,f.bk,{t}.k,{t}.k2)"""
    c.execute(f"create table m as select f.id,a.spider,a.k,a.opening_hours oh,a.website sw,row_number() over (partition by f.id order by (f.h=a.h) desc,mi(f.lat,f.lng,a.lat,a.lng)) r from f join a on {near('a')}")
    # a chain as a whole, and in Puerto Rico: no Little Caesars there has hours on the list, open or not
    c.execute("create table b as select spider,k,count(*) n,count(opening_hours) h from a group by 1,2")
    c.execute("create table s as select m.spider,m.k,f.reg,count(*) n,count(m.oh) h from f join m on m.id=f.id and r=1 group by 1,2,3")
    rows = c.execute(f"""with q as (select f.*,m.sw,m.spider,m.k from f join m on m.id=f.id and r=1 join b using(spider,k) join s on s.spider=m.spider and s.k=m.k and s.reg=f.reg
      where m.oh is null and b.n>=40 and b.h>={ENOUGH}*b.n and not (coalesce(f.reg,'') in ('','PR') and s.n>=4 and s.h*2<s.n)),
     o as (select f.id,max((a2.opening_hours is not null)::int) had from q f join a2 on a2.spider=f.spider and a2.k=f.k and {near('a2')} and (a2.h=f.h or mi(f.lat,f.lng,a2.lat,a2.lng)<.04) group by 1)
     select q.id,name,k,street,city,reg,lat,lng,ph,sw,web from q left join o using(id) where coalesce(had,0)=0 order by k,reg,city""").fetchall()
    rows = [r for r in rows if r[2] not in AS_THEY_ARE]
    J = subprocess.run(["node", "-e", f"const {{CAMPUSES}}=require({json.dumps(HERE.replace(os.sep, '/') + '/../../lib/campuses.js')});process.stdout.write(JSON.stringify(CAMPUSES.map(c=>[c.lat,c.lng])))"], capture_output=True, text=True, encoding="utf-8")
    camp = json.loads(J.stdout); on = lambda la, lo: min(69 * math.hypot(la - p[0], (lo - p[1]) * math.cos(math.radians(la))) for p in camp) < .8
    ask, by = {}, collections.defaultdict(dict)
    for i, name, k, st, city, reg, la, lo, ph, sw, w in rows:
        u = next((clean(x) for x in (sw, w) if x and len(path(x)) >= 6 and not DRAWN.search(host(x))), "")
        ask[i] = dict(k=k, at=f"{name}, {st}, {city} {reg}", campus=k in CAMPUS and on(la, lo), page=u)
        if u:
            m = re.match(r"\s*(\d+)", st or "")
            by[host(u)].setdefault(u, []).append([i, name, ph or "", m[1] if m else "", re.sub(r"^\s*\d+[A-Za-z]?(-\d+)?\s+", "", (st or "").lower())[:40], ""])
    os.makedirs(web, exist_ok=True); json.dump(ask, open(web + "/ask.json", "w", encoding="utf-8"), ensure_ascii=False)
    with open(web + "/t0.jsonl", "w", encoding="utf-8") as f:
        f.writelines(json.dumps(dict(h=h, d=0, u=sorted(u.items())), ensure_ascii=False) + "\n" for h, u in by.items())
    print("entries without hours", len(ask), "of them on a campus", sum(a["campus"] for a in ask.values()), "| pages to read", sum(len(u) for u in by.values()), "on", len(by), "sites"); print(collections.Counter(a["k"] for a in ask.values()).most_common(30))


TIME = re.compile(r"\b\d{1,2}(?::\d\d)? ?[ap]\.?m", re.I)


def posts(r):
    """Does the page give hours: four or more clock times, or a schedule in its markup that is not blank."""
    if len(TIME.findall(r.get("tx") or "")) >= 4:
        return True
    for x in r.get("ld") or []:
        a, o = x.get("openingHours"), x.get("openingHoursSpecification")
        if any(isinstance(s, str) and re.search(r"\d\d:\d\d ?- ?\d\d:\d\d", s) and "00:00-00:00" not in s for s in (a if isinstance(a, list) else [a])):
            return True
        if any(isinstance(s, dict) and s.get("opens") and s.get("closes") and s["opens"] != s["closes"] for s in (o if isinstance(o, list) else [o])):
            return True
    return False


def says(r):
    if "e" in r or (r.get("st") or 200) in (401, 403, 429) or (r.get("st") or 200) >= 500:
        return ""
    if (r.get("st") or 200) >= 400:
        return "its page is gone"
    t = (r.get("tx") or "") + " " + (r.get("title") or "")
    if re.search(r"(?i)permanently closed|this (?:location|store|shop) (?:is|has)[^\n]{0,40}closed|temporar\w* closed", t):
        return "its page says closed"
    if posts(r):
        return "open"
    return "its page says coming soon" if re.search(r"(?i)(?:coming|opening) soon", t) else "its page gives no hours"


AIRPORT = re.compile(r"(?i)\bairport\b|\bterminal\b|\bconcourse\b|\bairside\b|\bgate [a-z]?\d")


def read(data, web):
    ask, got = json.load(open(web + "/ask.json", encoding="utf-8")), {}
    for line in open(web + "/r0.jsonl", encoding="utf-8"):
        r = json.loads(line)
        for i in r["ids"]:
            got[i] = says(r)
    out = {}
    for i, a in ask.items():
        w = got.get(i, "")
        fine = w == "open" or a["campus"] and w in ("", "its page gives no hours") or w == "its page gives no hours" and AIRPORT.search(a["at"])
        out[i] = "open" if fine else w or "no hours on the list, no page to read"
    json.dump(out, open(data + "/no_hours.json", "w", encoding="utf-8"), indent=0)
    print(collections.Counter(out.values()))
    for w in sorted(set(out.values())):
        L = [ask[i]["at"] for i, x in out.items() if x == w]; print(f"## {w}: {len(L)}"); print("   " + "\n   ".join(L[:: max(1, len(L) // 14)]))


def apply(table, data, out):
    V = json.load(open(data + "/no_hours.json", encoding="utf-8")); c = duckdb.connect()
    c.execute("create table off as select unnest(?) id", [[i for i, w in V.items() if w != "open"]])
    c.execute(f"copy (select * from '{table}' where not (ver & 5 = 0 and id in (select id from off))) to '{out}' (format parquet, compression zstd)")
    a, b = (c.execute(f"select count(*) from '{f}'").fetchone()[0] for f in (table, out)); print("no hours on their chain's list:", a - b, "off,", b, "left")


if __name__ == "__main__":
    {"find": find, "read": read, "apply": apply}[sys.argv[1]](*sys.argv[2:])
