"""Second, looser pass for wave-7 venues the first pass (extract_venues7.py) found no record of: names that differ by
punctuation or wording ("C. M. Russell Museum", "Modell Performing Arts Center at the Lyric"). Writes
/tmp/overture-us-venues7b.parquet, which verify7.py also reads."""
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time, os
PAT = [r"blue cross arena", r"gas south", r"ginter", r"mitchell park", r"uc botanical|university of california botanical",
       r"avera st\.? ?mary", r"baptist medical center", r"st\.? ?mary'?s hospital", r"st\.? ?elizabeth", r"st\.? ?charles (bend|medical)",
       r"st\.? ?cloud hospital", r"natrona", r"casper.{0,25}airport", r"helena.{0,25}airport", r"george regional airport",
       r"redmond.{0,25}airport", r"roberts field", r"kalamazoo.{0,40}airport", r"russell museum", r"west virginia state museum",
       r"culture center", r"kashevaroff", r"alaska state (museum|library)", r"ford presidential", r"gerald r\.? ford", r"carter presidential",
       r"carter library", r"lyric", r"shubert", r"chastain", r"fort wayne.{0,20}zoo", r"clinton crossing", r"hollywood casino", r"mesilla",
       r"gulf shores.{0,25}beach", r"gulf place", r"kalahari", r"stamford.{0,25}(station|transportation)", r"intermodal",
       r"union station", r"harrisburg.{0,25}(station|transportation)", r"lancaster.{0,25}(station|amtrak)", r"rensselaer",
       r"maryland state fair", r"tanana valley"]
REL = "2026-11-18.0"
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
us = ((F("bbox", "xmin") >= -180) & (F("bbox", "xmin") <= -60) & (F("bbox", "ymin") >= 17) & (F("bbox", "ymin") <= 72))
flt = us & pc.match_substring_regex(F("names", "primary"), "(?i)" + "|".join(PAT))
cols = {"id": F("id"), "name": F("names", "primary"), "cat": F("basic_category"), "tax": F("taxonomy", "primary"),
        "conf": F("confidence"), "x": F("bbox", "xmin"), "y": F("bbox", "ymin"), "addr": F("addresses")}
out = "/tmp/overture-us-venues7b.parquet"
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
