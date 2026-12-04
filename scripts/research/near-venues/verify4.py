"""For each hand-entered point of the Dec 4 wave, list Overture records within 0.4 km whose name matches, nearest first."""
import math, re, pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc
FIX4 = {
 "Neyland Stadium": (35.9550, -83.9250, "neyland"),
 "Sanford Stadium": (33.9497, -83.3733, "sanford stadium"),
 "Kinnick Stadium": (41.6586, -91.5511, "kinnick"),
 "Vaught-Hemingway Stadium": (34.3617, -89.5344, "vaught"),
 "Jack Trice Stadium": (42.0140, -93.6358, "jack trice"),
 "California Memorial Stadium": (37.8712, -122.2508, "memorial stadium"),
 "Hollywood Palladium": (34.0980, -118.3245, "palladium"),
 "Walt Disney Concert Hall": (34.0553, -118.2498, "disney concert hall"),
 "Apollo Theater": (40.8100, -73.9500, "apollo"),
 "Saratoga Performing Arts Center": (43.0574, -73.8045, "saratoga performing|spac"),
 "Mann Center for the Performing Arts": (39.9816, -75.2242, "mann"),
 "Kia Forum": (33.9583, -118.3419, "forum"),
 "The Gorge Amphitheatre": (47.1014, -119.9956, "gorge"),
 "Sphere": (36.1209, -115.1621, "sphere"),
 "Chicago Theatre": (41.8854, -87.6273, "chicago theatre"),
 "Straz Center for the Performing Arts": (27.9520, -82.4627, "straz"),
 "Milwaukee Mitchell International Airport": (42.9474, -87.8971, "mitchell|airport"),
 "Rhode Island T. F. Green International Airport": (41.7239, -71.4281, "green|airport"),
 "Louisville Muhammad Ali International Airport": (38.1744, -85.7360, "louisville|airport"),
 "Keck Hospital of USC": (34.0617, -118.2036, "keck"),
 "Robert Wood Johnson University Hospital": (40.4950, -74.4520, "robert wood johnson"),
 "The Queen's Medical Center": (21.3080, -157.8530, "queen"),
 "Universal CityWalk Hollywood": (34.1365, -118.3530, "citywalk"),
 "The Shops at La Cantera": (29.5935, -98.6150, "la cantera"),
 "Virginia Zoo": (36.8768, -76.2771, "virginia zoo"),
 "Brevard Zoo": (28.2245, -80.7147, "brevard zoo"),
 "Mote Marine Laboratory & Aquarium": (27.3326, -82.5776, "mote"),
 "Long Island Aquarium": (40.9185, -72.6565, "long island aquarium"),
 "The Mob Museum": (36.1728, -115.1410, "mob museum"),
 "Milwaukee Art Museum": (43.0400, -87.8970, "milwaukee art museum"),
 "Carnegie Museum of Natural History": (40.4433, -79.9497, "carnegie museum"),
}
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset("overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
q = None
for lat, lng, w in FIX4.values():
    b = ((F("bbox", "ymin") >= lat - .004) & (F("bbox", "ymin") <= lat + .004) & (F("bbox", "xmin") >= lng - .005) & (F("bbox", "xmin") <= lng + .005))
    q = b if q is None else q | b
rows = d.to_table(columns={"n": F("names", "primary"), "y": F("bbox", "ymin"), "x": F("bbox", "xmin")}, filter=q).to_pylist()
def km(a, b, c, e):
    p = math.pi / 180
    return 6371 * math.hypot((e - b) * p * math.cos((a + c) / 2 * p), (c - a) * p)
for name, (lat, lng, w) in FIX4.items():
    hits = sorted((km(lat, lng, r["y"], r["x"]), r["n"], r["y"], r["x"]) for r in rows if r["n"] and re.search(w, r["n"], re.I))
    hits = [h for h in hits if h[0] <= 0.4][:3]
    print(("OK  " if hits else "MISS"), name, "|", "; ".join(f"{n} {d:.2f}km ({y:.5f},{x:.5f})" for d, n, y, x in hits))
