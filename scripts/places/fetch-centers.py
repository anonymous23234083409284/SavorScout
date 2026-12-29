"""Where each US town's name sits on the map: OpenStreetMap's label point, which people move to the middle of town.

  python fetch-centers.py OUT.parquet

From the division points of the same Overture release as the places (ODbL, © OpenStreetMap contributors). Used by
center-cities.py.
"""
import os, sys
import duckdb

REL = os.environ.get("OVERTURE_RELEASE", "2026-12-16.0")
con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
con.execute(f"""COPY (SELECT names.primary AS n, replace(region, 'US-', '') AS r, class, coalesce(population, 0) AS pop, bbox.xmin AS lng, bbox.ymin AS lat
  FROM read_parquet('s3://overturemaps-us-west-2/release/{REL}/theme=divisions/type=division/*')
  WHERE country = 'US' AND subtype IN ('locality', 'localadmin', 'borough') AND names.primary IS NOT NULL) TO '{sys.argv[1]}' (FORMAT PARQUET)""")
print(con.execute(f"SELECT count(*) FROM '{sys.argv[1]}'").fetchone()[0], "towns")
