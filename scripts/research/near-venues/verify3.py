"""For each hand-entered point of the Dec 3 kinds, list Overture records within 0.4 km whose name matches, nearest first."""
import math, pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc
FIX3 = {
 "Omaha's Henry Doorly Zoo and Aquarium": (41.2258, -95.9277, "doorly"),
 "San Antonio Zoo": (29.4625, -98.4737, "san antonio zoo"),
 "Indianapolis Zoo": (39.7670, -86.1788, "indianapolis zoo"),
 "Utah's Hogle Zoo": (40.7502, -111.8146, "hogle"),
 "Milwaukee County Zoo": (43.0318, -88.0405, "milwaukee county zoo"),
 "Birch Aquarium at Scripps": (32.8656, -117.2506, "birch"),
 "Newport Aquarium": (39.0949, -84.4976, "newport aquarium"),
 "South Carolina Aquarium": (32.7912, -79.9257, "south carolina aquarium"),
 "Dallas World Aquarium": (32.7834, -96.8053, "dallas world aquarium"),
 "National Museum of African American History and Culture": (38.8911, -77.0326, "african american history"),
 "Griffin Museum of Science and Industry": (41.7906, -87.5830, "science and industry"),
 "Getty Center": (34.0780, -118.4741, "getty"),
 "Exploratorium": (37.8016, -122.3975, "exploratorium"),
 "Detroit Institute of Arts": (42.3594, -83.0645, "detroit institute of arts"),
 "Houston Museum of Natural Science": (29.7220, -95.3898, "natural science"),
 "National Museum of the United States Air Force": (39.7810, -84.1097, "air force"),
 "Solomon R. Guggenheim Museum": (40.7830, -73.9590, "guggenheim"),
 "Museum of Modern Art": (40.7614, -73.9776, "museum of modern art|moma"),
 "Grand Canyon South Rim": (36.0590, -112.1090, "grand canyon"),
 "Great Smoky Mountains National Park": (35.6853, -83.5370, "sugarlands|great smoky"),
 "Grand Teton National Park": (43.6553, -110.7183, "craig thomas|grand teton"),
 "Glacier National Park": (48.5285, -113.9895, "apgar|glacier"),
 "Rocky Mountain National Park": (40.3664, -105.5609, "beaver meadows|rocky mountain"),
 "Arches National Park": (38.6166, -109.6197, "arches"),
 "Acadia National Park": (44.4093, -68.2470, "hulls cove|acadia"),
 "Zion National Park": (37.2002, -112.9869, "zion"),
 "Red Rocks Amphitheatre": (39.6654, -105.2057, "red rocks"),
 "Golden Gate Bridge": (37.8077, -122.4750, "golden gate"),
 "Baltimore Penn Station": (39.3073, -76.6156, "penn station"),
 "Kansas City Union Station": (39.0848, -94.5857, "union station"),
 "MiamiCentral": (25.7785, -80.1950, "miamicentral|brightline"),
 "Port Tampa Bay Cruise Terminals": (27.9418, -82.4467, "cruise|port tampa"),
 "Long Beach Cruise Terminal": (33.7525, -118.1890, "cruise"),
 "ARIA Resort & Casino": (36.1073, -115.1766, "aria"),
}
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset("overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/", filesystem=s3, format="parquet")
F = pc.field
q = None
for lat, lng, w in FIX3.values():
    b = ((F("bbox", "ymin") >= lat - .004) & (F("bbox", "ymin") <= lat + .004) & (F("bbox", "xmin") >= lng - .005) & (F("bbox", "xmin") <= lng + .005))
    q = b if q is None else q | b
rows = d.to_table(columns={"n": F("names", "primary"), "y": F("bbox", "ymin"), "x": F("bbox", "xmin")}, filter=q).to_pylist()
import re
def km(a, b, c, e):
    p = math.pi / 180
    return 6371 * math.hypot((e - b) * p * math.cos((a + c) / 2 * p), (c - a) * p)
for name, (lat, lng, w) in FIX3.items():
    hits = sorted((km(lat, lng, r["y"], r["x"]), r["n"]) for r in rows if r["n"] and re.search(w, r["n"], re.I))
    hits = [h for h in hits if h[0] <= 0.4][:3]
    print(("OK  " if hits else "MISS"), name, "|", "; ".join(f"{n} {d:.2f}km" for d, n in hits))
