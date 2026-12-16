"""The Dec 15 additions (venues.ALL9: landmarks, museums, concert venues, malls, casinos and more, aimed first at the
states with the fewest venue pages) from the Overture places
release: every place whose name contains one of the names or aliases we list. Names shorter than five letters once
normalized are left out, as match.py cannot use them either."""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time, os, re
from venues import ALL9

def norm(s):   # as in match.py
    s = (s or "").lower().replace("&", " and ").replace("’", "'").replace("é", "e")
    s = re.sub(r"\bst\.?\b", "saint", s)
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    s = re.sub(r"\b(the|of|at|and)\b", " ", s)
    return " ".join(s.split())
REL = "2026-11-18.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
terms = set()
for v in ALL9:
    for n in [v[1]] + [a for a in v[5].split("|") if a]:
        if len(norm(n)) >= 5:
            terms.add(re.escape(n.replace("’", "'")).replace("'", "['’]?"))
NAMES = "(?i)" + "|".join(sorted(terms, key=len, reverse=True))
us = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72))
flt = us & pc.match_substring_regex(F("names", "primary"), NAMES)
cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
        "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"), "addr": F("addresses")}
out = "/tmp/overture-us-venues9.parquet"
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
