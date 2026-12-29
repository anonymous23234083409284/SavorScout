"""The chains' own store lists (AllThePlaces), joined from two runs, and how a listing's name is held against a chain's.

Shared by match.py, match2.py, verify.py and one_store.py.
"""
import collections, math
import numpy as np
from scipy.spatial import cKDTree

# nm: letters and digits only. ck: the same for a chain's name, without "the" and "and", and with one key for a chain that goes by
# two names: Dairy Queen's list calls every shop "DQ Grill & Chill", and 870 Dairy Queens at the right door went unmatched
# until Dec 29, 2026. A&W and BJ's would come out as "aw" and "bjs", too short to match safely.
# same_name: a listing's name (fk) or brand (bk) against a store's (k) and its branch name (k2), which has to be the whole name:
# the Appleton Street Sports Bar is not the Toppers branch called "Appleton". A name in another script has an empty key, which
# every name "starts with", so keys under four letters have to match in full.
MACROS = """create or replace macro nm(s) as regexp_replace(lower(strip_accents(replace(coalesce(s,''),'&','and'))),'[^a-z0-9]','','g');
create or replace macro nn(s) as regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(strip_accents(coalesce(s,''))),'\\b(bbq|b\\.b\\.q|barbeque|bar[- ]?b[- ]?q(ue)?)\\b','barbecue','g'),'^\\s*&','amp'),'&|\\band\\b',' ','g'),'[^a-z0-9]','','g');
create or replace macro ck(s) as case when regexp_matches(lower(coalesce(s,'')),'(^|[^a-z])dq([^a-z]|$)') or starts_with(nn(s),'dairyqueen') then 'dairyqueen' when regexp_matches(nn(s),'^(99restaurant|ninetynine)') then 'ninetynine'
 when regexp_matches(lower(coalesce(s,'')),'^\\s*a ?(&|and) ?w\\b') then 'awrestaurants' when regexp_matches(lower(coalesce(s,'')),'^\\s*bj.?s( restaurant.*| brewhouse.*)?$') then 'bjsrestaurant'
 when starts_with(nn(s),'crumbl') then 'crumblcookies' when regexp_matches(nn(s),'^(buffalo)?wingsrings') then 'wingsrings'
 when starts_with(nn(s),'the') and length(nn(s))>7 then substr(nn(s),4) else nn(s) end;
create or replace macro hs(s) as regexp_extract(coalesce(s,''),'^\\s*(\\d+)',1);
create or replace macro sk(s) as regexp_replace(regexp_replace(regexp_replace(lower(coalesce(s,'')),'^\\s*\\d+[a-z]?(-\\d+)?\\s+',''),'\\b(n|s|e|w|ne|nw|se|sw|north|south|east|west|northeast|northwest|southeast|southwest|st|street|ave|avenue|av|rd|road|blvd|boulevard|dr|drive|ln|lane|hwy|highway|pkwy|parkway|pl|place|ct|court|way|the|us|route|rte|rt)\\b','','g'),'[^a-z0-9]','','g');
create or replace macro tel(s) as right(regexp_replace(coalesce(s,''),'[^0-9]','','g'),10);
create or replace macro mi(a,b,x,y) as 69.0*sqrt((a-x)*(a-x)+power((b-y)*cos(radians(a)),2));
create or replace macro same_name(fk,bk,k,k2) as (length(k)>=3 and (fk=k or (bk=k and length(fk)>=3) or (length(k)>=4 and starts_with(fk,k)) or (length(fk)>=4 and starts_with(k,fk)) or (length(k)>=10 and contains(fk,k)) or (length(k2)>=4 and fk=k2) or (length(fk)>=4 and jaro_winkler_similarity(fk,k)>0.93)));
create or replace macro same_door(fp,p,fh,h,fk,k) as (length(fp)=10 and fp=p and fh<>'' and fh=h and length(fk)>=4 and (left(fk,4)=left(k,4) or (length(k)>=8 and contains(fk,k)) or (length(fk)>=8 and contains(k,fk))));"""
ADDRESS = """coalesce("addr:street_address",nullif(concat_ws(' ',"addr:housenumber","addr:street"),''),"addr:full")"""


# Entries on a store list that are no open shop, by their name, branch or address (Dec 29, 2026): "Domino's Pizza - Coming Soon",
# "Skyline Chili-CLOSED", trucks and trailers without a fixed place, head offices. Auntie Anne's gives its thirty trucks the
# address "100 Main St.". A shop on winter break says "Mo-Su closed" in its hours, so the hours do not count here.
NOT_A_SHOP = r"(coming|opening) soon|\b(temporarily|temp|permanently|now) closed\b|[-–(] ?closed\b|^closed\b|\bclosed$|\bfood tr(uck|ailer)( [^s].*)?$|\bmobile (location|unit|truck|kitchen)\b|trailer seasonal|support center|\(no orders\)|corporate headquarters|^commissary$"


def load(c, file, n):
    """One run's stores as table a or a2."""
    shut = " or ".join(f"regexp_matches(lower(trim(coalesce({f},''))),'{NOT_A_SHOP}')" for f in ("name", "branch", '"addr:street_address"', '"addr:full"'))
    c.execute(f"""create or replace table a{n if n > 1 else ''} as select row_number() over() aid,*,ck(coalesce(brand,name)) k,ck(name) k2,{ADDRESS} st,hs(coalesce("addr:housenumber",{ADDRESS})) h,tel(phone) ph
     from '{file}' where lat is not null and coalesce(amenity,'')<>'charging_station' and not ({shut})
     and not (lower(coalesce(brand,name)) like 'auntie anne%' and regexp_matches(lower(coalesce("addr:street_address",'')),'^100 main st\\.?$'))""")


def candidates(n, listings="f"):
    """SQL for every pair of a listing and a store of its chain within 0.16 mile (table f: id, k, bk, lat, lng, h, ph)."""
    a = "a" if n == 1 else f"a{n}"
    return f"""with ac as (select aid,k,k2,lat,lng,h,ph,floor(lat*250)+dx cx,floor(lng*200)+dy cy from {a}, (values(-1),(0),(1)) t(dx),(values(-1),(0),(1)) u(dy))
     select f.id,ac.aid,mi(f.lat,f.lng,ac.lat,ac.lng) d from {listings} f join ac on floor(f.lat*250)=cx and floor(f.lng*200)=cy
     where mi(f.lat,f.lng,ac.lat,ac.lng)<0.16 and (same_name(f.ck,f.bk,ac.k,ac.k2) or same_door(f.ph,ac.ph,f.h,ac.h,f.ck,ac.k))"""


def gone(c):
    """Stores of the older run (a2) the chain has since taken off its list, and for the others their twin in the newer run (a).

    A store only counts as gone when the newer list is all but complete, and has the shops around it. In December 2026 one run
    of McDonald's came back without a tenth of the older run's stores, and four of the five shops nearest to a missing one were
    missing too: a hole in the download. Read as closings it had cost 150 open McDonald's their place."""
    new, old = (collections.defaultdict(list) for _ in range(2))
    for t, by in (("a", new), ("a2", old)):
        for r in c.execute(f"select spider,aid,ref,lat,lng from {t}").fetchall():
            by[r[0]].append(r[1:])
    lost, twin = set(), {}
    flat = lambda rows: np.array([(r[2] * 69, r[3] * 69 * math.cos(math.radians(r[2]))) for r in rows])
    for sp, rows in old.items():
        if sp not in new:
            continue
        ref = {str(r[1]): r for r in new[sp] if r[1]}
        xy, nx = flat(rows), flat(new[sp])
        d, j = cKDTree(nx).query(xy)
        for i, r in enumerate(rows):
            t = ref.get(str(r[1])) if r[1] else None
            if t and math.dist(xy[i], (t[2] * 69, t[3] * 69 * math.cos(math.radians(t[2])))) < .5:
                twin[r[0]] = t[0]
            elif d[i] < .03:
                twin[r[0]] = new[sp][j[i]][0]
        there = np.array([r[0] in twin for r in rows])
        if there.all() or len(rows) < 3 or there.mean() < .96:
            continue
        k = min(6, len(rows))
        miss = np.flatnonzero(~there)
        _, near = cKDTree(xy).query(xy[miss], k=k)
        for m, js in zip(miss, near):
            others = [q for q in js if q != m][:k - 1]
            if there[others].mean() >= .8:
                lost.add(rows[m][0])
    return lost, twin
