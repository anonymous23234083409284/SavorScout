"""Drop what is not somewhere to eat, check the addresses, add the rest to the main table, give chain branches their chain's name
and leave one listing for every store on a chain's list (one_store.py).

  python finish.py DATA CHECK

Writes DATA/verified_ok.parquet, the table fetch-nearby-places.py reads (PLACES_TABLE). When it is there already the new
places join it, and the old one is kept as verified_ok.before.parquet.
"""
import duckdb, sys, subprocess, os, shutil, time
D, O = sys.argv[1:3]; HERE = os.path.dirname(os.path.abspath(__file__)) + "/.."; t0 = time.time(); c = duckdb.connect(); c.execute("set threads=8; set memory_limit='5GB'")
if not os.path.exists(D + "/addr_all.parquet"):
    c.execute("copy (" + " union all by name ".join(f"select id,x,y,addr from '{D}/{f}.parquet'" for f in ("food", "coffee", "drinks")) + f") to '{D}/addr_all.parquet' (format parquet, compression zstd)")
NOT = r"hookah|cabaret|gentlem|strip club|night ?club|topless|smoke ?shop|vape|\bkava\b|karaoke|billiard|bowl(ing)? (alley|center)|bingo|casino$"
c.execute(f"create table v as select * from '{O}/verified.parquet'"); a = c.execute("select count(*) from v").fetchone()[0]
c.execute("delete from v where regexp_matches(name,?,'i')", [NOT]); b = c.execute("select count(*) from v").fetchone()[0]; c.execute(f"copy v to '{O}/verified2.parquet' (format parquet)")
print("confirmed", a, "not food", a - b, flush=True)
def run(*x):
    r = subprocess.run([sys.executable, *x], capture_output=True, text=True, encoding="utf-8"); print(r.stdout[-900:], r.stderr[-600:], flush=True); assert r.returncode == 0, x
run(HERE + "/check-addresses.py", D + "/addr_all.parquet", D + "/gov.parquet", O + "/verified2.parquet", O + "/verified_ok.parquet")
m, keep = D + "/verified_ok.parquet", D + "/verified_ok.before.parquet"
shutil.copy(m if os.path.exists(m) else O + "/verified_ok.parquet", keep)
old = c.execute(f"select count(*) from '{keep}'").fetchone()[0]
c.execute(f"copy (select * from '{keep}' union all by name select * from '{O}/verified_ok.parquet' where id not in (select id from '{keep}')) to '{D}/verified_ok.joined.parquet' (format parquet, compression zstd)")
run(HERE + "/chain-names.py", D + "/verified_ok.joined.parquet", D, D + "/verified_ok.named.parquet")
n, ids = c.execute(f"select count(*),count(distinct id) from '{D}/verified_ok.named.parquet'").fetchone(); assert n == ids
cols = lambda f: [x[0] for x in c.execute(f"describe select * from '{f}'").fetchall()]; assert cols(D + "/verified_ok.named.parquet") == cols(keep), "columns differ"
run(HERE + "/gather/one_store.py", D + "/verified_ok.named.parquet", D, D + "/verified_ok.single.parquet")
assert cols(D + "/verified_ok.single.parquet") == cols(keep), "columns differ"
if os.path.exists(D + "/lone_pages.json"):
    run(HERE + "/gather/chain_pages.py", "apply", D + "/verified_ok.single.parquet", D + "/lone_pages.json", D + "/verified_ok.read.parquet"); os.replace(D + "/verified_ok.read.parquet", D + "/verified_ok.single.parquet")
if os.path.exists(D + "/no_hours.json"):
    run(HERE + "/gather/no_hours.py", "apply", D + "/verified_ok.single.parquet", D, D + "/verified_ok.read.parquet"); os.replace(D + "/verified_ok.read.parquet", D + "/verified_ok.single.parquet")
os.remove(D + "/verified_ok.named.parquet"); os.replace(D + "/verified_ok.single.parquet", m)
print("before", old, "joined", n, "now", c.execute(f"select count(*) from '{m}'").fetchone()[0], f"{time.time()-t0:.0f}s")
print(c.execute(f"select city,reg,count(*) n,sum((hours<>'')::int) h from '{O}/verified_ok.parquet' group by 1,2 order by 3 desc limit 15").fetchall())
