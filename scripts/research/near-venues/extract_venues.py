"""Every US stadium, arena, hospital, airport and event/theatre venue in the Overture places release."""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time, sys
REL = "2026-11-18.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
cats = ["stadium_arena", "hospital", "airport", "event_venue", "music_venue", "performing_arts_venue", "theatre_venue"]
flt = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72)
       & F("basic_category").isin(cats))
cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
        "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"), "addr": F("addresses"), "web": F("websites")}
w, n, t = None, 0, time.time()
out = "/tmp/overture-us-venues.parquet"
for b in d.to_batches(columns=cols, filter=flt, batch_size=200000, fragment_readahead=2, batch_readahead=4):
    if b.num_rows == 0:
        continue
    if w is None:
        w = pq.ParquetWriter(out + ".part", b.schema)
    w.write_batch(b); n += b.num_rows
    print(f"{n} rows {time.time() - t:.0f}s", flush=True)
w.close()
import os; os.replace(out + ".part", out)
print("DONE", n, f"{time.time() - t:.0f}s", flush=True)
