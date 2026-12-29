"""Adds a region's verified places to the main table, each under the town its ZIP code belongs to.

  python add-region.py MAIN.parquet REGION.parquet REGION_SLUG

A region page (data/regions.json) covers ground no city, campus or venue page reaches, so its places are checked on their
own (same rules, same files) and then added here. The map data sometimes names a place's township instead of its post
office: a Hicksville address filed under "Oyster Bay" goes back to Hicksville. Rows already in the table stay as they are,
apart from that name. MAIN is rewritten in place; keep a copy."""
import json, os, sys
import duckdb

main, extra, slug = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
region = next(r for r in json.load(open(os.path.join(here, "..", "data", "regions.json"), encoding="utf-8")) if r["s"] == slug)
own = {z: a["n"] for a in region["areas"] for z in a["zips"]}
TOWNSHIPS = ("Oyster Bay", "North Hempstead", "Hempstead", "Babylon", "Huntington")
c = duckdb.connect()
c.execute("create table own(z varchar, town varchar)")
c.executemany("insert into own values (?, ?)", list(own.items()))
c.execute(f"create table t as select * from '{main}' union all by name select * from '{extra}' where id not in (select id from '{main}')")
before = c.execute(f"select count(*) from '{main}'").fetchone()[0]
fixed = c.execute(f"select count(*) from t join own on left(t.zip, 5) = z where city <> town and city in {TOWNSHIPS}").fetchone()[0]
c.execute(f"update t set city = town from own where left(t.zip, 5) = z and city <> town and city in {TOWNSHIPS}")
c.execute(f"copy t to '{main}.new' (format parquet, compression zstd)")
n, ids = c.execute(f"select count(*), count(distinct id) from read_parquet('{main}.new')").fetchone()
if n != ids:
    sys.exit("the same place twice: nothing written")
os.replace(main + ".new", main)
print(f"{slug}: {n - before} places added, {n} in all; {fixed} moved from the township's name to the post office's")
