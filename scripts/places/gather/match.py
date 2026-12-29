"""Join listings near a page to chain store lists and inspection files, and measure how often each kind of listing is confirmed.

  python match.py CHECK      (the folder select_listings.py filled, with atp_food, atp_food2 and gov.parquet in it)
"""
import duckdb,sys,time
from stores import MACROS,load,candidates
D=sys.argv[1]; t0=time.time(); c=duckdb.connect(D+"/work.duckdb"); say=lambda *a: print(*a,f"[{time.time()-t0:.0f}s]",flush=True)
c.execute(MACROS)
c.execute(f"""create or replace table f as select p.id,p.name,nm(p.name) k,ck(p.name) ck,ck(p.brand) bk,tel(p.phone[1]) ph,p.cat,p.tax,p.status,p.conf,p.y lat,p.x lng,p.brand,p.addr[1].freeform st,p.addr[1].locality city,
 replace(coalesce(p.addr[1].region,''),'US-','') reg,left(coalesce(p.addr[1].postcode,''),5) zip,hs(p.addr[1].freeform) h,sk(p.addr[1].freeform) s,p.web[1] web,p.phone[1] phone,
 list_transform(list_filter(p.src,lambda e_: coalesce(e_.property,'')=''),lambda e_: e_.dataset) ds, list_max(list_transform(list_filter(p.src,lambda e_: coalesce(e_.property,'')=''),lambda e_: e_.update_time)) upd, n.dmin
 from '{D}/food.parquet' p join '{D}/near_ids.parquet' n using(id) where p.addr[1].country in('US','PR') or p.addr[1].country is null""")
say("near rows",c.execute("select count(*) from f").fetchone())
load(c,D+"/atp_food.parquet",1)
c.execute(f"""create or replace table g as select row_number() over() gid,*,nm(name) k,hs(st) h,sk(st) s from '{D}/gov.parquet'""")
# chain store within 250 m, same brand
c.execute(f"create or replace table ma as {candidates(1)} qualify row_number() over(partition by f.id order by d)=1")
say("matched to a chain store list",c.execute("select count(*) from ma").fetchone())
# inspection record: same ZIP and house number and (street or near), names alike
c.execute("""create or replace macro alike(a,b) as (length(a)>=3 and length(b)>=3 and (jaro_winkler_similarity(a,b)>=0.86 or (length(a)>=5 and contains(b,a)) or (length(b)>=5 and contains(a,b))))""")
c.execute("""create or replace table mg as select f.id,g.gid,g.src,g.status gstatus,g.date,try_cast(g.seats as int) seats,jaro_winkler_similarity(f.k,g.k) sim from f join g on f.zip=g.zip and f.h=g.h and f.h<>'' and (f.s=g.s or starts_with(f.s,left(g.s,5)) or starts_with(g.s,left(f.s,5)))
 where alike(f.k,g.k) qualify row_number() over(partition by f.id order by sim desc,g.date desc)=1""")
say("matched to an inspection file",c.execute("select src,gstatus,count(*) from mg group by 1,2 order by 3 desc").fetchall())
c.close()
