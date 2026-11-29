"""For each hand-entered point, list venue records within 1.2 km whose name shares a distinctive word, nearest first."""
import math, re, sys
import pyarrow.parquet as pq
FIX = {
 "Soldier Field": (41.8623, -87.6167, "soldier"),
 "AT&T Stadium": (32.7473, -97.0945, "at&t|cowboys"),
 "NRG Stadium": (29.6847, -95.4107, "nrg"),
 "EverBank Stadium": (30.3239, -81.6373, "everbank|jaguars"),
 "Raymond James Stadium": (27.9759, -82.5033, "raymond james"),
 "Nissan Stadium": (36.1665, -86.7713, "nissan"),
 "Oriole Park at Camden Yards": (39.2838, -76.6217, "camden|oriole"),
 "State Farm Arena": (33.7573, -84.3963, "state farm"),
 "TD Garden": (42.3662, -71.0621, "td garden"),
 "Frost Bank Center": (29.4270, -98.4375, "frost bank|at&t center"),
 "Grand Casino Arena": (44.9448, -93.1010, "xcel|grand casino"),
 "Benchmark International Arena": (27.9427, -82.4519, "benchmark|amalie"),
 "T-Mobile Arena": (36.1029, -115.1784, "t-mobile|t mobile"),
 "UBS Arena": (40.7114, -73.7266, "ubs"),
 "ATL": (33.6367, -84.4281, "hartsfield|atlanta international"),
 "FLL": (26.0726, -80.1527, "fort lauderdale|hollywood international"),
 "LGA": (40.7769, -73.8740, "laguardia|la guardia"),
 "RDU": (35.8776, -78.7875, "raleigh"),
 "MSY": (29.9934, -90.2580, "armstrong|new orleans international"),
 "IND": (39.7173, -86.2944, "indianapolis"),
 "EWR": (40.6925, -74.1687, "newark"),
 "SEA": (47.4490, -122.3093, "seattle-tacoma|sea-tac|seatac|seattle tacoma"),
 "PIT": (40.4915, -80.2329, "pittsburgh international"),
 "MGH": (42.3631, -71.0686, "massachusetts general"),
 "NYP-WC": (40.7647, -73.9543, "weill|presbyterian"),
 "NYP-Columbia": (40.8404, -73.9419, "presbyterian|columbia|irving"),
 "NYU Tisch": (40.7421, -73.9739, "tisch|nyu|langone"),
 "CHOP": (39.9483, -75.1937, "children's hospital of philadelphia|chop"),
 "Cedars": (34.0753, -118.3804, "cedars"),
 "MH-TMC": (29.7135, -95.3966, "memorial hermann"),
 "Parkland": (32.8105, -96.8405, "parkland"),
 "Duke": (36.0071, -78.9378, "duke"),
 "UNC": (35.9046, -79.0507, "unc|north carolina"),
 "St Jude": (35.1527, -90.0436, "jude"),
 "Grady": (33.7520, -84.3818, "grady"),
 "UMich": (42.2840, -83.7277, "michigan|mott"),
 "Henry Ford": (42.3671, -83.0843, "henry ford"),
 "Mayo FL": (30.2650, -81.4425, "mayo"),
 "OSU Wexner": (39.9950, -83.0170, "wexner|ohio state|james"),
 "UIHC": (41.6593, -91.5484, "iowa"),
 "OHSU": (45.4993, -122.6862, "ohsu|oregon health|doernbecher"),
 "Inova Fairfax": (38.8574, -77.2276, "inova|fairfax"),
}
def km(a, b, c, d):
    p = math.pi / 180
    return 6371 * math.hypot((d - b) * p * math.cos((a + c) / 2 * p), (c - a) * p)
rows = [r for r in pq.read_table("/tmp/overture-us-venues.parquet", columns=["name", "cat", "x", "y", "addr"]).to_pylist() if r["name"]]
for k, (lat, lng, pat) in FIX.items():
    rx = re.compile(pat, re.I)
    near = sorted(((km(lat, lng, r["y"], r["x"]), r) for r in rows if abs(r["y"] - lat) < 0.02 and abs(r["x"] - lng) < 0.03 and rx.search(r["name"])), key=lambda t: t[0])
    near = [t for t in near if t[0] <= 2.0][:4]
    s = "; ".join(f"{d:.2f}km {r['name'][:48]} [{r['cat']}] {((r['addr'] or [{}])[0] or {}).get('freeform') or ''}" for d, r in near)
    print(f"{k:28} {s or '-- nothing within 2 km --'}")
