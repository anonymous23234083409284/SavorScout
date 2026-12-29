"""Take the places the public cannot walk into out of the table: on a military base, or inside a company's own building.

  python closed_ground.py pull CHECK          outlines of military land in the US (Overture base/land_use, OpenStreetMap data, ODbL) into
                                              CHECK/military.parquet. About a minute and a half
  python closed_ground.py apply DATA CHECK    rewrites DATA/verified_ok.parquet and keeps the old one as verified_ok.before.parquet
  python closed_ground.py show DATA CHECK     only prints what would go

A chain's store finder lists its branch in the exchange at Fort Bliss like any other, and nothing in the listing says a visitor
is turned back at the gate (Dec 29, 2026: 24 places at Fort Bliss alone, 440 in the country).
"""
import collections, os, re, sys, time

# Inside the outline, and open to anyone: the museums and the ferry landing at Pearl Harbor and Pensacola, the shopping center at Moanalua,
# the hotel at West Point, a golf course outside Offutt's fence, Redstone's office park before the gate. Read one by one: add to it by hand.
OPEN = re.compile(r"(?i)^57 arizona memorial|^319 lexington bl|\b9(?:28|30|34) valkenburgh|^2[12]\d0 rideout r|^12301 s\w* 25th st|^674 thayer r|^1 west end washington|^1750 radford bl|^300 christopher columbus|indian cliffs")
# The address gives it away when the pin does not.
ON_BASE = re.compile(r"(?i)\bdefense pentagon\b|\bconcessions pentagon\b|\baafes\b|\bnexcom\b|\bnavy exchange\b|\bnaval (?:hospital|exchange|station\b(?! st)|air station|amphibious base|research lab)|\bpost access required\b|"
                     r"\bsecured facility\b|\b(?:main|post|base) exchange\b|\bmarine corps (?:base|air station)\b|\bbldg\b.*\b(?:afb|arsenal)\b|\bafb\b.*\bbldg\b|\bcadet dormitory\b|\barmy (?:base|air ?field)\b")
BASE_NAME = re.compile(r"(?i)\bafb\b.*\b(?:grill|club|galley)\b|\bdfac\b|\bdining facility\b|\bcpo club\b|\bgalley - navsta\b|\b(?:nex|px|bx) food court\b")
# Found by the store finder's own name for the branch: inside a company's building, a school or a base whose outline the map lacks. A base's
# ZIP code alone proves nothing: 6 of 9 places with one stood outside the fence.
BY_HAND = {("103 airways ave", "savannah"), ("500 gulfstream rd", "savannah"), ("1 state farm plaza", "bloomington"), ("3 state farm plaza", "bloomington"), ("200 lockheed martin blvd.", "orlando"),
           ("9800 fredericksburg rd, bsb building, usaa", "san antonio"), ("38111 van dyke ave", "sterling heights"), ("345 egan dr", "juneau"), ("1025 old wyomissing road, (located inside the school)", "reading"),
           ("1550 freed st.", "columbia"), ("1983 h st, bldg w313", "norfolk"), ("10400 community loop", "lompoc")}


def pull(check):
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.fs as fs, pyarrow.parquet as pq
    from concurrent.futures import ThreadPoolExecutor, as_completed
    t0, s3 = time.time(), fs.S3FileSystem(anonymous=True, region="us-west-2", connect_timeout=15, request_timeout=60)
    where = f"overturemaps-us-west-2/release/{os.environ.get('OVERTURE_RELEASE', '2026-12-16.0')}/theme=base/type=land_use/"
    files = [f.path for f in s3.get_file_info(fs.FileSelector(where)) if f.path.endswith(".parquet")]

    def groups(p):
        m = pq.ParquetFile(s3.open_input_file(p)).metadata
        ci, out = {m.schema.column(i).path: i for i in range(m.num_columns)}, []
        for r in range(m.num_row_groups):
            st = lambda k: m.row_group(r).column(ci[k]).statistics
            if st("bbox.xmin").min < -64 and st("bbox.xmax").max > -180 and st("bbox.ymin").min < 72 and st("bbox.ymax").max > 17:
                out.append((p, r))
        return out

    def one(g):
        for k in range(4):
            try:
                with s3.open_input_file(g[0]) as h:
                    f = pq.ParquetFile(h, pre_buffer=True)
                    hit = pc.equal(f.read_row_group(g[1], columns=["subtype"])["subtype"], "military")      # a small column first, the outlines only where there is one
                    if not pc.any(hit).as_py():
                        return []
                    t = f.read_row_group(g[1], columns=["id", "class", "names", "bbox", "geometry"]).filter(hit)
                    return [(r["id"], r["class"], (r["names"] or {}).get("primary"), r["geometry"]) for r in t.to_pylist() if -180 < r["bbox"]["xmin"] < -64 and 17 < r["bbox"]["ymin"] < 72]
            except Exception:
                if k == 3:
                    raise
                time.sleep(2)

    with ThreadPoolExecutor(24) as ex:
        G = [g for o in ex.map(groups, files) for g in o]
    out = {}
    with ThreadPoolExecutor(20) as ex:
        for f in as_completed([ex.submit(one, g) for g in G]):
            for r in f.result():
                out.setdefault(r[0], r)
    out = list(out.values())
    pq.write_table(pa.table({"id": [r[0] for r in out], "cls": [r[1] for r in out], "name": [r[2] for r in out], "g": pa.array([r[3] for r in out], pa.binary())}), check + "/military.parquet", compression="zstd")
    print("outlines of military land", len(out), f"{time.time() - t0:.0f}s")


def closed(rows, check):
    """id -> why, for the rows (id, name, street, city, zip, x, y) nobody off the street can use."""
    import numpy as np, pyarrow.parquet as pq
    from shapely import STRtree, from_wkb, points
    M = pq.read_table(check + "/military.parquet").to_pylist()
    G = from_wkb([m["g"] for m in M])
    a, b = STRtree(G).query(points(np.array([(r[5], r[6]) for r in rows])), predicate="within")
    inside = collections.defaultdict(list)
    for i, j in zip(a, b):
        inside[int(i)].append(int(j))
    why = {}
    for i, (id_, name, street, city, zip_, _, _) in enumerate(rows):
        s, town = (street or "").strip(), (city or "").strip().lower()
        if (s.lower(), town) in BY_HAND:
            why[id_] = "found by hand"
        elif OPEN.search(s) or OPEN.search(name or ""):
            continue
        elif i in inside:
            named = [M[j]["name"] for j in sorted(inside[i], key=lambda j: -G[j].area) if M[j]["name"]]
            why[id_] = "inside " + (named[0] if named else "military land")
        elif ON_BASE.search(s) or BASE_NAME.search(name or ""):
            why[id_] = "the address says so"
    return why


def apply(data, check, write):
    import duckdb, shutil
    con, table = duckdb.connect(), data + "/verified_ok.parquet"
    rows = con.execute(f"select id, name, street, city, zip, x, y from '{table}'").fetchall()
    why = closed(rows, check)
    by = collections.Counter(w if w.startswith("inside ") is False else "inside military land" for w in why.values())
    print("rows", len(rows), "closed to the public", len(why), dict(by))
    if not write:
        for r in rows:
            if r[0] in why:
                print("  ", why[r[0]], "|", r[1], "|", r[2], "|", r[3], r[4])
        return
    con.execute("create table gone (id varchar)")
    con.executemany("insert into gone values (?)", [(k,) for k in why])
    shutil.copy(table, data + "/verified_ok.before.parquet")
    con.execute(f"copy (select * from '{data}/verified_ok.before.parquet' where id not in (select id from gone)) to '{data}/verified_ok.open.parquet' (format parquet, compression zstd)")
    n = con.execute(f"select count(*) from '{data}/verified_ok.open.parquet'").fetchone()[0]
    assert n == len(rows) - len(why)
    os.replace(data + "/verified_ok.open.parquet", table)
    print("table now", n)


if __name__ == "__main__":
    if sys.argv[1] == "pull":
        pull(sys.argv[2])
    else:
        apply(sys.argv[2], sys.argv[3], sys.argv[1] == "apply")
