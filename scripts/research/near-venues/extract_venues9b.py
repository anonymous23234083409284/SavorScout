"""Second, looser pass for wave-9 venues the first pass (extract_venues9.py) found no record of, or only records of
another building: names that differ by punctuation or wording ("Ameristar Casino Hotel Council Bluffs", "Wet 'n' Wild
Hawaii", "Dena’ina Civic & Convention Center"). Writes /tmp/overture-us-venues9b.parquet, which verify9.py also reads."""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time, os
PAT = [r"hilo farmers", r"toomer", r"mill falls", r"lift bridge", r"mississippi arts", r"cadence bank", r"bancorpsouth",
       r"chester fritz", r"\bmuny\b", r"ameristar", r"pavilion at ole miss", r"sjb pavilion", r"sandy and john black",
       r"wet.{0,5}n.{0,5}wild", r"dena.{0,2}ina", r"kalahari", r"charleston (coliseum|civic)", r"tanger", r"outlet shoppes",
       r"st\.? ?vincent'?s", r"children'?s mercy", r"saint luke'?s", r"kennedy center", r"seaside (prom|turnaround)",
       r"queens'? ?market ?place", r"square books", r"rhythm city", r"frenchmen", r"old town wichita", r"nob hill"]
REL = "2026-11-18.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
us = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72))
flt = us & pc.match_substring_regex(F("names", "primary"), "(?i)" + "|".join(PAT))
cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
        "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"), "addr": F("addresses")}
out = "/tmp/overture-us-venues9b.parquet"
w, n, t = None, 0, time.time()
for b in d.to_batches(columns=cols, filter=flt, batch_size=200000, fragment_readahead=2, batch_readahead=4):
    if b.num_rows == 0:
        continue
    if w is None:
        w = pq.ParquetWriter(out + ".part", b.schema)
    w.write_batch(b); n += b.num_rows
w.close()
os.replace(out + ".part", out)
print("DONE", n, f"{time.time() - t:.0f}s", flush=True)
