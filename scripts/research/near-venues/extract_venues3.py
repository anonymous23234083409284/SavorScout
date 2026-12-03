"""Landmarks, zoos, aquariums, malls, museums, parks, stations, cruise ports and casinos (venues.ALL3) from the
Overture places release: every place whose name contains one of the names or aliases we list."""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time, os, re
from venues import ALL3
REL = "2026-11-18.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
terms = set()
for v in ALL3:
    for n in [v[1]] + [a for a in v[5].split("|") if a]:
        terms.add(re.escape(n.replace("’", "'")).replace("'", "['’]?"))
NAMES = "(?i)" + "|".join(sorted(terms, key=len, reverse=True))
us = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72))
flt = us & pc.match_substring_regex(F("names", "primary"), NAMES)
cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
        "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"), "addr": F("addresses")}
out = "/tmp/overture-us-venues3.parquet"
w, n, t = None, 0, time.time()
for b in d.to_batches(columns=cols, filter=flt, batch_size=200000, fragment_readahead=2, batch_readahead=4):
    if b.num_rows == 0:
        continue
    if w is None:
        w = pq.ParquetWriter(out + ".part", b.schema)
    w.write_batch(b); n += b.num_rows
    print(f"{n} rows {time.time() - t:.0f}s", flush=True)
w.close()
os.replace(out + ".part", out)
print("DONE", n, f"{time.time() - t:.0f}s", flush=True)
