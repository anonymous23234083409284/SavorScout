"""Drops places whose map point is not where their street address is.

  python check-addresses.py FOOD GOV VERIFIED OUT

A listing can carry the right address and a point across town (or the other way round), and then a page would give a
walk to a door that is not there. Each verified place is compared with the other listings at the same number, street and
ZIP, with its neighbours on the street (house numbers within 80), and with the point the inspection file gives for the
address. When those agree with each other and not with the place, it is left out: which of the two is wrong cannot be
told from here. About four places in a thousand.
"""
import sys, time
import duckdb

FOOD, GOV, VERIFIED, OUT = sys.argv[1:5]
t0 = time.time()
c = duckdb.connect()
c.execute("set threads to 8")
WORDS = [("north", "n"), ("south", "s"), ("east", "e"), ("west", "w"), ("street", "st"), ("(avenue|av)", "ave"), ("boulevard", "blvd"), ("road", "rd"), ("drive", "dr"), ("parkway", "pkwy"), ("highway", "hwy")]


def norm(col):
    s = f"trim(regexp_replace(regexp_replace(lower(split_part({col}, ',', 1)), '\\s(ste|suite|unit|#|apt|bldg|building|fl|floor|rm|room|space|spc|lot)\\b.*$', ''), '[.#]', '', 'g'))"
    for a, b in WORDS:
        s = f"regexp_replace({s}, '\\b{a}\\b', '{b}', 'g')"
    return s


def split(s="s"):
    return f"try_cast(regexp_extract({s}, '^(\\d+)', 1) as int) n, regexp_replace({s}, '^\\d+[a-z]?(-\\d+)?\\s+', '') st"


def miles(x, y):
    return f"69.0 * sqrt(power({y} - v.y, 2) + power(({x} - v.x) * cos(radians(v.y)), 2))"


c.execute(f"create table r as select *, {split()} from (select id, x, y, left(addr[1].postcode, 5) z, {norm('addr[1].freeform')} s from read_parquet('{FOOD}') where addr[1].freeform is not null and addr[1].postcode is not null) where regexp_matches(s, '^\\d+')")
c.execute(f"create table v as select *, {split()} from (select id, x, y, left(zip, 5) z, {norm('street')} s from read_parquet('{VERIFIED}'))")
c.execute(f"create table g as select {norm('st')} s, left(zip, 5) z, avg(lng) x, avg(lat) y from read_parquet('{GOV}') where lat is not null and lat <> 0 group by 1, 2")
SPREAD = "quantile_cont(r.x, .8) - quantile_cont(r.x, .2) qx, quantile_cont(r.y, .8) - quantile_cont(r.y, .2) qy"
c.execute(f"create table same as select v.id, median(r.x) x, median(r.y) y, count(*) k, {SPREAD} from v join r on r.s = v.s and r.z = v.z and r.id <> v.id group by v.id")
c.execute(f"create table street as select v.id, median(r.x) x, median(r.y) y, count(*) k, {SPREAD} from v join r on r.st = v.st and r.z = v.z and r.id <> v.id and abs(r.n - v.n) <= 80 group by v.id")
c.execute(f"""create table bad as select id from (
  select v.id, {miles('g.x', 'g.y')} d1, {miles('a.x', 'a.y')} d2, a.k k2, a.qx < .004 and a.qy < .003 t2, {miles('b.x', 'b.y')} d3, b.k k3, b.qx < .006 and b.qy < .004 t3
  from v left join g on g.s = v.s and g.z = v.z left join same a on a.id = v.id left join street b on b.id = v.id)
  where (d2 > .35 and k2 >= 2 and t2 and not coalesce(d3 < .2 and k3 >= 4, false))
     or (d3 > .5 and k3 >= 4 and t3 and not coalesce(d2 < .2, false))
     or (d1 between .35 and 60 and (d2 > .35 or (d3 > .35 and k3 >= 4)))""")
n, b = c.execute("select count(*) from v").fetchone()[0], c.execute("select count(distinct id) from bad").fetchone()[0]
c.execute(f"copy (select * from read_parquet('{VERIFIED}') where id not in (select id from bad)) to '{OUT}' (format parquet, compression zstd)")
print(f"check-addresses: {b:,} of {n:,} places left out, their point is not at their address ({time.time() - t0:.0f}s)")
