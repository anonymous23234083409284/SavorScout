"""For each hand-entered point of the Dec 8 wave, list Overture records within 0.4 km whose name matches, nearest first."""
import math, re, pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc
FIX5 = {
 "The Pit": (35.06697, -106.63226, r"^the pit$"),
 "Sanford Medical Center Fargo": (46.84541, -96.87523, r"sanford medical center"),
 "Sanford Bismarck Medical Center": (46.80804, -100.78227, r"sanford medical center bismarck"),
 "Green Bay Austin Straubel International Airport": (44.49236, -88.12768, r"austin straubel"),
 "Meow Wolf's House of Eternal Return": (35.65458, -105.99665, r"meow wolf"),
 "Meow Wolf Convergence Station": (39.74089, -105.01573, r"meow wolf"),
 "North Dakota Heritage Center & State Museum": (46.81929, -100.77916, r"heritage center"),
 "Oregon Museum of Science and Industry": (45.50844, -122.66648, r"omsi|oregon museum of science"),
 "Dena'ina Civic and Convention Center": (61.21542, -149.89459, r"dena.?ina"),
 "L.L.Bean Flagship Store": (43.85780, -70.10364, r"l\.?l\.? ?bean"),
 "Ben & Jerry's Factory": (44.35263, -72.73994, r"ben (&|and) jerry"),
 "Road America": (43.79755, -87.99074, r"road america"),
 "North Wilkesboro Speedway": (36.14283, -81.07243, r"north wilkesboro speedway"),
 "Laurel Park": (39.10458, -76.83394, r"laurel park"),
 "University of New Mexico Hospital": (35.09071, -106.61732, r"unm|university of new mexico"),
 "Erlanger Baroness Hospital": (35.04882, -85.29117, r"erlanger"),
 "William J. Clinton Presidential Library and Museum": (34.74628, -92.25942, r"clinton (library|presidential)"),
 "Ravinia": (42.15850, -87.77534, r"ravinia"),
 "Providence Performing Arts Center": (41.82133, -71.41249, r"providence performing arts"),
 "Haystack Rock": (45.88877, -123.96557, r"haystack rock"),
 "Hard Rock Hotel & Casino Tulsa": (36.16478, -95.76424, r"hard rock"),
 "Hector International Airport": (46.91989, -96.82555, r"hector"),
 "Martinsville Speedway": (36.63457, -79.85185, r"martinsville speedway"),
 "Prairie Meadows": (41.65470, -93.48968, r"prairie meadows"),
 "Marriott Center": (40.25402, -111.64935, r"marriott center"),
 "Wesley Medical Center": (37.69438, -97.29595, r"wesley"),
 "The Legacy Museum": (32.38003, -86.31043, r"legacy museum"),
 "Fox Theater Oakland": (37.80804, -122.27023, r"fox thea"),
 "Rehoboth Beach Boardwalk": (38.71664, -75.07671, r"boardwalk"),
 "Christiana Hospital": (39.68761, -75.67063, r"christiana"),
 "Sonoma Raceway": (38.16087, -122.45470, r"sonoma raceway"),
 "Thomas & Mack Center": (36.10479, -115.14410, r"thomas (&|and) mack"),
}
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset("overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
q = None
for lat, lng, w in FIX5.values():
    b = ((F("bbox", "ymin") >= lat - .004) & (F("bbox", "ymin") <= lat + .004) & (F("bbox", "xmin") >= lng - .005) & (F("bbox", "xmin") <= lng + .005))
    q = b if q is None else q | b
rows = d.to_table(columns={"n": F("names", "primary"), "y": F("bbox", "ymin"), "x": F("bbox", "xmin")}, filter=q).to_pylist()
def km(a, b, c, e):
    p = math.pi / 180
    return 6371 * math.hypot((e - b) * p * math.cos((a + c) / 2 * p), (c - a) * p)
for name, (lat, lng, w) in FIX5.items():
    hits = sorted((km(lat, lng, r["y"], r["x"]), r["n"], r["y"], r["x"]) for r in rows if r["n"] and re.search(w, r["n"], re.I))
    hits = [h for h in hits if h[0] <= 0.4][:3]
    print(("OK  " if hits else "MISS"), name, "|", "; ".join(f"{n} {d:.2f}km ({y:.5f},{x:.5f})" for d, n, y, x in hits))
