"""Match listings to the early-December chain lists too, and measure how the two runs differ.

  python match2.py CHECK      (the folder select_listings.py filled, with atp_food, atp_food2 and gov.parquet in it)
"""
import duckdb,sys,time
from stores import MACROS,load,candidates
D=sys.argv[1]; t0=time.time(); c=duckdb.connect(D+"/work.duckdb"); say=lambda *a: print(*a,f"[{time.time()-t0:.0f}s]",flush=True)
c.execute(MACROS); load(c,D+"/atp_food2.parquet",2)
c.execute(f"create or replace table ma2 as {candidates(2)} qualify row_number() over(partition by f.id order by d)=1")
say("run 1 matches",c.execute("select count(*) from ma").fetchone(),"run 2",c.execute("select count(*) from ma2").fetchone(),"either",c.execute("select count(distinct id) from (select id from ma union all select id from ma2)").fetchone())
say("only in run 2 by brand",c.execute("select a2.spider,count(*) n,(select count(*) from a where a.spider=a2.spider) r1,(select count(*) from a2 b where b.spider=a2.spider) r2 from ma2 join a2 using(aid) where ma2.id not in (select id from ma) group by 1 order by n desc limit 25").fetchall())
say("hours run1",c.execute("select count(opening_hours),count(*) from a").fetchone(),"run2",c.execute("select count(opening_hours),count(*) from a2").fetchone())
