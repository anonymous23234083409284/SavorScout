"""US theme parks and convention centers from the Overture places release: every amusement or water park,
event venue and fairground, plus any place whose name says convention, expo or names a park we list."""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time, os
REL = "2026-11-18.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
NAMES = (r"(?i)convention|\bexpo\b|exposition|exhibition|congress center|javits|mccormick place|moscone|huntington place|"
         r"music city center|salt palace|america's center|bartle hall|disney|universal (studios|orlando|'s|islands|epic)|"
         r"islands of adventure|epic universe|epcot|magic kingdom|hollywood studios|animal kingdom|seaworld|six flags|"
         r"busch gardens|legoland|cedar point|kings island|kings dominion|carowinds|knott'?s|great america|worlds of fun|"
         r"valleyfair|dorney|michigan's adventure|hersheypark|dollywood|silver dollar city|kennywood|knoebels|holiday world|"
         r"lagoon|silverwood|sesame place|kentucky kingdom|adventureland|luna park|morey'?s piers|magic mountain|"
         r"great adventure|fiesta texas")
us = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72))
flt = us & (F("basic_category").isin(["amusement_park", "event_venue", "fairgrounds", "amusement_attraction", "resort"])
            | pc.match_substring_regex(F("names", "primary"), NAMES))
cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
        "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"), "addr": F("addresses")}
out = "/tmp/overture-us-venues2.parquet"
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
