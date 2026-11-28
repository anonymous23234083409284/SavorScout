"""matched.json + hand-checked fixes -> scripts/data/near-points.json (the venue list the site builds /near/ pages from)."""
import json, re, sys
import os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "data", "near-points.json")
m = json.load(open(f"{HERE}/matched.json"))
by = {x["n"]: x for x in m}
# Hand-entered where the record cluster was off; each was checked against an Overture record of the
# venue within ~0.2 km (verify_manual.py, 28 Nov 2026). Airports use the FAA reference point.
FIX = {
 "Soldier Field": (41.8623, -87.6167), "AT&T Stadium": (32.7473, -97.0945), "NRG Stadium": (29.6847, -95.4107),
 "EverBank Stadium": (30.3239, -81.6373), "Raymond James Stadium": (27.9759, -82.5033), "Nissan Stadium": (36.1665, -86.7713),
 "Oriole Park at Camden Yards": (39.2838, -76.6217), "State Farm Arena": (33.7573, -84.3963), "TD Garden": (42.3662, -71.0621),
 "Frost Bank Center": (29.4270, -98.4375), "Grand Casino Arena": (44.9448, -93.1010),
 "Benchmark International Arena": (27.9427, -82.4519), "T-Mobile Arena": (36.1029, -115.1784), "UBS Arena": (40.7114, -73.7266),
 "Hartsfield-Jackson Atlanta International Airport": (33.6367, -84.4281),
 "Fort Lauderdale-Hollywood International Airport": (26.0726, -80.1527), "LaGuardia Airport": (40.7769, -73.8740),
 "Raleigh-Durham International Airport": (35.8776, -78.7875),
 "Louis Armstrong New Orleans International Airport": (29.9934, -90.2580),
 "Indianapolis International Airport": (39.7173, -86.2944), "Newark Liberty International Airport": (40.6925, -74.1687),
 "Seattle-Tacoma International Airport": (47.4490, -122.3093), "Pittsburgh International Airport": (40.4915, -80.2329),
 "Massachusetts General Hospital": (42.3631, -71.0686),
 "NewYork-Presbyterian/Weill Cornell Medical Center": (40.7647, -73.9543),
 "NewYork-Presbyterian/Columbia University Irving Medical Center": (40.8404, -73.9419),
 "NYU Langone Tisch Hospital": (40.7421, -73.9739), "Children's Hospital of Philadelphia": (39.9483, -75.1937),
 "Cedars-Sinai Medical Center": (34.0753, -118.3804), "Memorial Hermann-Texas Medical Center": (29.7135, -95.3966),
 "Parkland Memorial Hospital": (32.8105, -96.8405), "Duke University Hospital": (36.0071, -78.9378),
 "UNC Medical Center": (35.9046, -79.0507), "St. Jude Children's Research Hospital": (35.1527, -90.0436),
 "Grady Memorial Hospital": (33.7520, -84.3818), "University of Michigan Hospital": (42.2840, -83.7277),
 "Henry Ford Hospital": (42.3671, -83.0843), "Mayo Clinic in Florida": (30.2650, -81.4425),
 "Ohio State University Wexner Medical Center": (39.9950, -83.0170),
 "University of Iowa Hospitals & Clinics": (41.6593, -91.5484), "OHSU Hospital": (45.4993, -122.6862),
 "Inova Fairfax Hospital": (38.8574, -77.2276),
}
sys.path.insert(0, HERE)
from venues import NFL, MLB, ARENAS, AIRPORTS, HOSPITALS
ALL = NFL + MLB + ARENAS + AIRPORTS + HOSPITALS
# The point for "Mayo Clinic Hospital, Saint Marys Campus" landed on Mayo's downtown campus (the Gonda and
# Mayo buildings), which is where most visitors spend their day, so the page is for that.
RENAME = {"Mayo Clinic Hospital, Saint Marys Campus": ("Mayo Clinic", ["Mayo Clinic Rochester"])}
SLUG = {
 "NewYork-Presbyterian/Weill Cornell Medical Center": "newyork-presbyterian-weill-cornell",
 "NewYork-Presbyterian/Columbia University Irving Medical Center": "newyork-presbyterian-columbia",
 "Ann & Robert H. Lurie Children's Hospital of Chicago": "lurie-childrens-hospital-chicago",
 "Mayo Clinic": "mayo-clinic-rochester", "Mayo Clinic in Florida": "mayo-clinic-florida",
 "UCHealth University of Colorado Hospital": "university-of-colorado-hospital",
 "Cincinnati Children's Hospital Medical Center": "cincinnati-childrens-hospital",
 "Ohio State University Wexner Medical Center": "ohio-state-wexner-medical-center",
}
# How people search the long names: tried in titles before the full name when the full name will not fit.
SHORT = {
 "Massachusetts General Hospital": ["Mass General"], "Brigham and Women's Hospital": ["Brigham and Women's"],
 "Beth Israel Deaconess Medical Center": ["Beth Israel Deaconess"],
 "NewYork-Presbyterian/Weill Cornell Medical Center": ["NewYork-Presbyterian Weill Cornell", "Weill Cornell Medical Center"],
 "NewYork-Presbyterian/Columbia University Irving Medical Center": ["NewYork-Presbyterian Columbia", "Columbia Presbyterian"],
 "NYU Langone Tisch Hospital": ["NYU Langone"], "Memorial Sloan Kettering Cancer Center": ["Memorial Sloan Kettering"],
 "Hospital for Special Surgery": ["HSS"], "Hospital of the University of Pennsylvania": ["Penn Hospital (HUP)", "HUP"],
 "Children's Hospital of Philadelphia": ["CHOP"], "Thomas Jefferson University Hospital": ["Jefferson Hospital"],
 "Cedars-Sinai Medical Center": ["Cedars-Sinai"], "Ronald Reagan UCLA Medical Center": ["UCLA Medical Center"],
 "Children's Hospital Los Angeles": ["CHLA"], "UCSF Medical Center at Parnassus": ["UCSF Parnassus"],
 "Zuckerberg San Francisco General Hospital": ["SF General Hospital"],
 "University of Chicago Medical Center": ["UChicago Medicine"],
 "Ann & Robert H. Lurie Children's Hospital of Chicago": ["Lurie Children's Hospital"],
 "Memorial Hermann-Texas Medical Center": ["Memorial Hermann TMC"], "Parkland Memorial Hospital": ["Parkland Hospital"],
 "Baylor University Medical Center": ["Baylor Medical Center"], "Vanderbilt University Medical Center": ["Vanderbilt Medical Center"],
 "St. Jude Children's Research Hospital": ["St. Jude"], "University of Michigan Hospital": ["Michigan Medicine"],
 "Mayo Clinic Hospital, Phoenix": ["Mayo Clinic Phoenix"], "Mayo Clinic in Florida": ["Mayo Clinic Jacksonville"],
 "Cincinnati Children's Hospital Medical Center": ["Cincinnati Children's"],
 "Ohio State University Wexner Medical Center": ["OSU Wexner Medical Center"],
 "University of Iowa Hospitals & Clinics": ["UI Hospitals & Clinics"], "OHSU Hospital": ["OHSU"],
 "UCHealth University of Colorado Hospital": ["UCHealth Anschutz"], "Inova Fairfax Hospital": ["Inova Fairfax"],
 "Oriole Park at Camden Yards": ["Camden Yards"], "Empower Field at Mile High": ["Empower Field"],
 "Benchmark International Arena": ["Benchmark Arena"],
}

# How people search each airport, for titles (the code is added where the name lacks it).
AIR_SEARCH = {'ATL': 'Atlanta Airport', 'DFW': 'DFW Airport', 'DEN': 'Denver Airport', 'ORD': "O'Hare Airport", 'LAX': 'LAX', 'JFK': 'JFK Airport', 'LAS': 'Las Vegas Airport', 'MCO': 'Orlando Airport', 'MIA': 'Miami Airport', 'CLT': 'Charlotte Airport', 'SEA': 'Sea-Tac Airport', 'PHX': 'Phoenix Sky Harbor', 'EWR': 'Newark Airport', 'SFO': 'SFO', 'IAH': 'Houston Bush Airport', 'BOS': 'Logan Airport', 'FLL': 'Fort Lauderdale Airport', 'MSP': 'MSP Airport', 'LGA': 'LaGuardia Airport', 'DTW': 'Detroit Metro Airport', 'PHL': 'Philadelphia Airport', 'SLC': 'Salt Lake City Airport', 'BWI': 'BWI Airport', 'DCA': 'Reagan National Airport', 'SAN': 'San Diego Airport', 'IAD': 'Dulles Airport', 'TPA': 'Tampa Airport', 'BNA': 'Nashville Airport', 'AUS': 'Austin Airport', 'MDW': 'Midway Airport', 'HNL': 'Honolulu Airport', 'DAL': 'Dallas Love Field', 'PDX': 'Portland Airport', 'STL': 'St. Louis Airport', 'RDU': 'RDU Airport', 'HOU': 'Hobby Airport', 'SMF': 'Sacramento Airport', 'MSY': 'New Orleans Airport', 'SJC': 'San Jose Airport', 'SNA': 'John Wayne Airport', 'MCI': 'Kansas City Airport', 'OAK': 'Oakland Airport', 'SAT': 'San Antonio Airport', 'RSW': 'Fort Myers Airport', 'CLE': 'Cleveland Airport', 'IND': 'Indianapolis Airport', 'PIT': 'Pittsburgh Airport', 'CVG': 'CVG Airport', 'CMH': 'Columbus Airport', 'PBI': 'Palm Beach Airport'}

def slugify(name):
    s = re.sub(r"(?<=\w)&(?=\w)", "", name)          # AT&T -> ATT, M&T -> MT
    s = s.replace("&", " and ").replace(".com", "-com").replace("/", " ")
    s = re.sub(r"['’.]", "", s.lower())
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")

out, seen = [], set()
for kind, name, loc, st, extra, aka in ALL:
    x = by.get(name)
    if name in FIX:
        lat, lng = FIX[name]
    elif x:
        lat, lng = x["lat"], x["lng"]
    else:
        sys.exit(f"no point for {name}")
    akas = [a for a in aka.split("|") if a]
    disp = name
    if name in RENAME:
        disp, add = RENAME[name]
        akas = add
    s = SLUG.get(disp) or (f"{extra.lower()}-airport" if kind == "airport" else slugify(disp))
    assert s not in seen, s
    seen.add(s)
    row = {"s": s, "n": disp, "k": kind, "c": loc, "r": st, "lat": round(lat, 5), "lng": round(lng, 5)}
    if kind == "airport":
        row["code"] = extra
    elif extra:
        row["teams"] = extra
    if akas:
        row["aka"] = akas
    if disp in SHORT:
        row["short"] = SHORT[disp]
    if kind == "airport":
        row["short"] = [AIR_SEARCH[extra]]
    out.append(row)
with open(OUT, "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n]\n")
from collections import Counter
print(len(out), Counter(r["k"] for r in out))
print([r["s"] for r in out][::17])
