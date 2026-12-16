"""matched.json + hand-checked fixes -> scripts/data/near-points.json (the venue list the site builds /near/ pages from)."""
import json, re, sys
import os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "data", "near-points.json")
# matched.json is the first run (stadiums to hospitals); matched-convention-themepark.json the second.
import glob
by = {x["n"]: x for f in sorted(glob.glob(f"{HERE}/matched*.json")) for x in json.load(open(f))}
# Venues already published keep their point when their match file is not on hand (matched*.json is not committed).
PUBLISHED = {x["n"]: x for x in json.load(open(OUT))}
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
 # Nov 29 (convention centers and theme parks), each checked the same way. Theme parks sit on their middle,
 # Disney's on the castle, so "within half a mile" is the park itself.
 "George R. Brown Convention Center": (29.7522, -95.3579), "Kansas City Convention Center": (39.0987, -94.5877),
 "Raleigh Convention Center": (35.7738, -78.6412), "SAFE Credit Union Convention Center": (38.5779, -121.4881),
 "Long Beach Convention and Entertainment Center": (33.7646, -118.1905),
 "Disneyland Park": (33.8121, -117.9189), "Magic Kingdom Park": (28.4197, -81.5812),
 "Universal Studios Florida": (28.4746, -81.4664), "Universal Studios Hollywood": (34.1366, -118.3534),
 "Busch Gardens Williamsburg": (37.2343, -76.6461), "California's Great America": (37.3998, -121.9759),
 "Six Flags Over Texas": (32.7564, -97.0742), "Six Flags Magic Mountain": (34.4249, -118.5959),
 # Dec 3 (landmarks to casinos), each checked against an Overture record within 0.4 km (verify3.py).
 "Omaha's Henry Doorly Zoo and Aquarium": (41.2258, -95.9277),
 "San Antonio Zoo": (29.4625, -98.4737),
 "Indianapolis Zoo": (39.7670, -86.1788),
 "Utah's Hogle Zoo": (40.7502, -111.8146),
 "Milwaukee County Zoo": (43.0318, -88.0405),
 "Birch Aquarium at Scripps": (32.8656, -117.2506),
 "Newport Aquarium": (39.0949, -84.4976),
 "South Carolina Aquarium": (32.7912, -79.9257),
 "Dallas World Aquarium": (32.7834, -96.8053),
 "National Museum of African American History and Culture": (38.8911, -77.0326),
 "Griffin Museum of Science and Industry": (41.7906, -87.5830),
 "Getty Center": (34.0780, -118.4741),
 "Exploratorium": (37.8016, -122.3975),
 "Detroit Institute of Arts": (42.3594, -83.0645),
 "Houston Museum of Natural Science": (29.7220, -95.3898),
 "National Museum of the United States Air Force": (39.7810, -84.1097),
 "Solomon R. Guggenheim Museum": (40.7830, -73.9590),
 "Museum of Modern Art": (40.7614, -73.9776),
 "Grand Canyon South Rim": (36.0590, -112.1090),
 "Great Smoky Mountains National Park": (35.6853, -83.5370),
 "Grand Teton National Park": (43.6553, -110.7183),
 "Glacier National Park": (48.5285, -113.9895),
 "Rocky Mountain National Park": (40.3664, -105.5609),
 "Arches National Park": (38.6166, -109.6197),
 "Acadia National Park": (44.4093, -68.2470),
 "Zion National Park": (37.2002, -112.9869),
 "Red Rocks Amphitheatre": (39.6654, -105.2057),
 "Golden Gate Bridge": (37.8077, -122.4750),
 "Baltimore Penn Station": (39.3073, -76.6156),
 "Kansas City Union Station": (39.0848, -94.5857),
 "MiamiCentral": (25.7785, -80.1950),
 "Port Tampa Bay Cruise Terminals": (27.9418, -82.4467),
 "Long Beach Cruise Terminal": (33.7525, -118.1890),
 "ARIA Resort & Casino": (36.1073, -115.1766),
 "Perot Museum of Nature and Science": (32.78667, -96.80666), "Cruise Maryland Terminal": (39.26518, -76.59844),
 "Flynn Cruiseport Boston": (42.34365, -71.03303),
 # Dec 4 wave, each checked against an Overture record of the venue within 0.4 km (verify4.py).
 "Neyland Stadium": (35.9550, -83.9250), "Sanford Stadium": (33.9497, -83.3733), "Kinnick Stadium": (41.6586, -91.5511),
 "Vaught-Hemingway Stadium": (34.3617, -89.5344), "Jack Trice Stadium": (42.0140, -93.6358),
 "California Memorial Stadium": (37.8712, -122.2508), "Hollywood Palladium": (34.0980, -118.3245),
 "Walt Disney Concert Hall": (34.0553, -118.2498), "Apollo Theater": (40.8100, -73.9500),
 "Saratoga Performing Arts Center": (43.0574, -73.8045), "Mann Center for the Performing Arts": (39.9816, -75.2242),
 "Kia Forum": (33.9583, -118.3419), "The Gorge Amphitheatre": (47.1014, -119.9956), "Sphere": (36.1209, -115.1621),
 "Chicago Theatre": (41.8854, -87.6273), "Straz Center for the Performing Arts": (27.9520, -82.4627),
 "Milwaukee Mitchell International Airport": (42.9474, -87.8971), "Rhode Island T. F. Green International Airport": (41.7239, -71.4281),
 "Louisville Muhammad Ali International Airport": (38.1744, -85.7360), "Keck Hospital of USC": (34.0617, -118.2036),
 "Robert Wood Johnson University Hospital": (40.4950, -74.4520), "The Queen's Medical Center": (21.3080, -157.8530),
 "Universal CityWalk Hollywood": (34.1365, -118.3530), "The Shops at La Cantera": (29.5935, -98.6150),
 "Virginia Zoo": (36.8768, -76.2771), "Brevard Zoo": (28.2245, -80.7147), "Mote Marine Laboratory & Aquarium": (27.3326, -82.5776),
 "Long Island Aquarium": (40.9185, -72.6565), "The Mob Museum": (36.1728, -115.1410), "Milwaukee Art Museum": (43.0400, -87.8970),
 "Carnegie Museum of Natural History": (40.4433, -79.9497),
 # Dec 8 wave, each the Overture record of the venue itself (verify5.py).
 "The Pit": (35.06697, -106.63226), "Sanford Medical Center Fargo": (46.84541, -96.87523),
 "Sanford Bismarck Medical Center": (46.80804, -100.78227), "Green Bay Austin Straubel International Airport": (44.49236, -88.12768),
 "Meow Wolf's House of Eternal Return": (35.65458, -105.99665), "Meow Wolf Convergence Station": (39.74089, -105.01573),
 "North Dakota Heritage Center & State Museum": (46.81929, -100.77916), "Oregon Museum of Science and Industry": (45.50844, -122.66648),
 "L.L.Bean Flagship Store": (43.85780, -70.10364),
 "Ben & Jerry's Factory": (44.35263, -72.73994), "Road America": (43.79755, -87.99074),
 "North Wilkesboro Speedway": (36.14283, -81.07243), "Laurel Park": (39.10458, -76.83394),
 "University of New Mexico Hospital": (35.09071, -106.61732), "Erlanger Baroness Hospital": (35.04882, -85.29117),
 "William J. Clinton Presidential Library and Museum": (34.74628, -92.25942), "Ravinia": (42.15850, -87.77534),
 "Providence Performing Arts Center": (41.82133, -71.41249), "Haystack Rock": (45.88877, -123.96557),
 "Hard Rock Hotel & Casino Tulsa": (36.16478, -95.76424), "Hector International Airport": (46.91989, -96.82555),
 "Martinsville Speedway": (36.63457, -79.85185), "Prairie Meadows": (41.65470, -93.48968),
 "Marriott Center": (40.25402, -111.64935), "Wesley Medical Center": (37.69438, -97.29595),
 "The Legacy Museum": (32.38003, -86.31043), "Fox Theater Oakland": (37.80804, -122.27023),
 "Rehoboth Beach Boardwalk": (38.71664, -75.07671), "Christiana Hospital": (39.68761, -75.67063),
 "Sonoma Raceway": (38.16087, -122.45470), "Thomas & Mack Center": (36.10479, -115.14410),
 # Dec 12 wave: where the densest cluster was a clinic or another place of the same name, the point is the
 # Overture record of the venue itself (its own name and street address).
 "Fifth Third Field": (41.64856, -83.53867),               # 406 Washington St, Toledo (the cluster was Dayton's old park)
 "Parkview Field": (41.07370, -85.14334),                  # 1301 Ewing St, Fort Wayne (not the Bedford field)
 "Frawley Stadium": (39.73151, -75.56303),                 # 801 Shipyard Dr, Wilmington
 "Saint Alphonsus Regional Medical Center": (43.61358, -116.25566),   # 1055 N Curtis Rd, Boise (not Nampa)
 "Southern New Hampshire Medical Center": (42.75639, -71.46250),      # 8 Prospect St, Nashua
 "Portland Head Light": (43.62305, -70.20803),             # 12 Captain Strout Cir, Cape Elizabeth
 "Kansas State Capitol": (39.04811, -95.67789),            # 201 SW 8th Ave, Topeka (not the visitor center lot)
 "Hilo Benioff Medical Center": (19.71821, -155.11295),    # 1190 Waianuenue Ave, Hilo
 "ONEOK Field": (36.16039, -95.98819),                     # 201 N Elgin Ave, Tulsa (the cluster was a pipeline office)
 "Kent Hospital": (41.70552, -71.47923),                   # 455 Toll Gate Rd, Warwick
 "Concord Hospital": (43.19751, -71.56450),                # 250-264 Pleasant St, Concord (not its Laconia campus)
 "Field of Dreams Movie Site": (42.49744, -91.05437),      # 28995 Lansing Rd, Dyersville
 "Hanauma Bay Nature Preserve": (21.27354, -157.69482),    # 100 Hanauma Bay Rd
 "Banner Wyoming Medical Center": (42.84860, -106.30834),  # 1233 E 2nd St, Casper (not the east campus)
 "St. Vincent Regional Hospital": (45.79333, -108.51883),  # 1233 N 30th St, Billings
 "Sandia Peak Tramway": (35.19072, -106.47946),            # 30 Tramway Rd NE, the lower terminal
 # Dec 13 wave: each the Overture record of the venue itself (match.py took another building or town, or had none)
 "Allstate Arena": (42.00549, -87.88818),  # 6920 Mannheim Rd, Rosemont
 "Huntington Center": (41.65108, -83.53670),  # 500 Jefferson Ave, Toledo (not the Columbus office tower)
 "Lee's Family Forum": (36.01913, -115.08127),  # 200 S Green Valley Pkwy, Henderson
 "Van Andel Arena": (42.96235, -85.67159),  # 130 Fulton St W, Grand Rapids (not DeVos Place's address)
 "Fort Worth Botanic Garden": (32.74024, -97.36388),  # 3220 Botanic Garden Blvd
 "Franklin Park Conservatory and Botanical Gardens": (39.96583, -82.95294),  # 1777 E Broad St, Columbus
 "Morris Arboretum & Gardens": (40.08814, -75.22200),  # 100 E Northwestern Ave, Philadelphia
 "Frederik Meijer Gardens & Sculpture Park": (42.98048, -85.58511),  # 1000 E Beltline Ave NE, Grand Rapids
 "Naples Botanical Garden": (26.10631, -81.77213),  # 4820 Bayshore Dr
 "Coastal Maine Botanical Gardens": (43.87475, -69.64790),  # 132 Botanical Gardens Dr, Boothbay
 "Cheyenne Botanic Gardens": (41.15563, -104.83054),  # 710 S Lions Park Dr (not the High Plains Arboretum)
 "Tucson Botanical Gardens": (32.24855, -110.90884),  # 2150 N Alvernon Way
 "San Diego Botanic Garden": (33.05415, -117.27912),  # 300 Quail Gardens Dr, Encinitas
 "UC Botanical Garden at Berkeley": (37.87516, -122.23874),  # 200 Centennial Dr
 "Alaska Botanical Garden": (61.17777, -149.76155),  # 4601 Campbell Airstrip Rd
 "Marie Selby Botanical Gardens": (27.32667, -82.54003),  # 1534 Mound St, downtown Sarasota
 "Harry P. Leu Gardens": (28.56777, -81.35726),  # 1920 N Forest Ave
 "Foster Botanical Garden": (21.31682, -157.85905),  # 50 N Vineyard Blvd
 "Nebraska Methodist Hospital": (41.25920, -96.04152),  # 8303 Dodge St (not Methodist Women's in Elkhorn)
 "Owensboro Health Regional Hospital": (37.77885, -87.06331),  # 1201 Pleasant Valley Rd
 "The Medical Center at Bowling Green": (36.99602, -86.42983),  # 250 Park St
 "Mercy Hospital Oklahoma City": (35.60732, -97.60066),  # 4300 W Memorial Rd (not Ada)
 "Wilcox Medical Center": (21.98574, -159.36562),  # 3-3420 Kuhio Hwy, Lihue
 "St. Mary's Medical Center": (38.43054, -82.40073),  # 2900 1st Ave campus, Huntington
 "Roger Williams Medical Center": (41.83483, -71.43534),  # 825 Chalkstone Ave
 "CHI St. Alexius Health Bismarck": (46.80763, -100.77759),  # 900 E Broadway Ave
 "Danbury Hospital": (41.40536, -73.44533),  # 24 Hospital Ave
 "Marshfield Medical Center": (44.67799, -90.17896),  # 611 N Saint Joseph Ave, Marshfield (not Beaver Dam)
 "M Health Fairview University of Minnesota Medical Center": (44.97099, -93.23028),  # 500 Harvard St SE, East Bank
 "Munson Medical Center": (44.76114, -85.64230),  # 1105 Sixth St, Traverse City
 "Avera St. Mary's Hospital": (44.36046, -100.34177),  # 801 E Sioux Ave, Pierre
 "SSM Health St. Mary's Hospital - Madison": (43.05948, -89.40153),  # 700 S Park St
 "St. Elizabeth Edgewood": (39.01348, -84.56274),  # 1 Medical Village Dr
 "St. Charles Bend": (44.06794, -121.26952),  # 2500 NE Neff Rd
 "St. Cloud Hospital": (45.57535, -94.16922),  # 1406 6th Ave N
 "Frederick Health Hospital": (39.42250, -77.41473),  # W 7th St campus (not the Thomas Johnson Dr offices)
 "Cheshire Medical Center": (42.94874, -72.29125),  # 580 Court St, Keene
 "Beebe Medical Center": (38.77171, -75.14317),  # 424 Savannah Rd, Lewes
 "Pikeville Medical Center": (37.47076, -82.52215),  # 911 Bypass Rd
 "Minot International Airport": (48.25563, -101.28819),
 "Grand Forks International Airport": (47.94993, -97.17444),  # 2787 Airport Dr
 "Bellingham International Airport": (48.79558, -122.53307),  # 4255 Mitchell Way
 "Redmond Municipal Airport": (44.25423, -121.14926),  # the airfield, Redmond (not Roberts Field in Stayton)
 "Kalamazoo/Battle Creek International Airport": (42.24094, -85.55995),  # 5235 Portage Rd
 "Portsmouth International Airport at Pease": (43.08292, -70.81638),  # 42 Airline Ave, the terminal
 "Museum of Idaho": (43.49051, -112.03821),  # 200 N Eastern Ave, Idaho Falls
 "Natural History Museum of Utah": (40.76393, -111.82276),  # 301 Wakara Way
 "The Durham Museum": (41.25146, -95.92898),  # 801 S 10th St
 "Museum of Glass": (47.24554, -122.43392),  # 1801 Dock St
 "Harry S. Truman Presidential Library and Museum": (39.10344, -94.42104),  # 500 W US Hwy 24, Independence
 "Jimmy Carter Presidential Library and Museum": (33.76634, -84.35619),  # 441 John Lewis Freedom Pkwy
 "Museum of Ancient Life": (40.42503, -111.88576),  # 2929 N Thanksgiving Way, Lehi
 "Smithsonian American Art Museum": (38.89772, -77.02390),  # 8th and F St NW
 "Newfields": (39.82557, -86.18250),  # 4000 Michigan Rd (not the IMA's house in Columbus)
 "C.M. Russell Museum": (47.51018, -111.28596),  # 400 13th St N
 "Utah First Credit Union Amphitheatre": (40.65769, -112.03546),  # 5150 Upper Ridge Rd, West Valley City
 "Ordway Center for the Performing Arts": (44.94451, -93.09787),  # 345 Washington St, Saint Paul
 "The Kentucky Center for the Performing Arts": (38.25708, -85.75880),  # 501 W Main St
 "Masonic Temple": (42.34165, -83.06026),  # 500 Temple St, Detroit
 "Kravis Center for the Performing Arts": (26.70691, -80.06098),  # 701 Okeechobee Blvd
 "The Lyric Baltimore": (39.30590, -76.61776),  # 140 W Mount Royal Ave
 "Shubert Theatre": (41.30637, -72.92883),  # 247 College St
 "Alfond Stadium": (44.90512, -68.67188),  # Orono (not Colby's in Waterville)
 "Yulman Stadium": (29.94459, -90.11672),  # 2900 Ben Weiner Dr
 "DATCU Stadium": (33.20411, -97.15925),  # 1251 Bonnie Brae St
 "Cajundome": (30.21486, -92.03526),  # 444 Cajundome Blvd
 "Potter Park Zoo": (42.71786, -84.52769),  # 1301 S Pennsylvania Ave
 "The Living Desert Zoo and Gardens": (33.69827, -116.37469),  # 47900 Portola Ave, Palm Desert
 "Sacramento Zoo": (38.53927, -121.50402),  # 3930 W Land Park Dr
 "Palm Beach Zoo": (26.66680, -80.06926),  # 1301 Summit Blvd
 "Elmwood Park Zoo": (40.13278, -75.33860),  # 1661 Harding Blvd, Norristown
 "Seneca Park Zoo": (43.20486, -77.62387),  # 2222 St Paul St, Rochester
 "Franklin Park Zoo": (42.30519, -71.08987),  # 1 Franklin Park Rd, Boston (not Stone Zoo)
 "Fort Wayne Children's Zoo": (41.10579, -85.15326),  # 3411 Sherman Blvd
 "Greenville Zoo": (34.84748, -82.38575),  # 150 Cleveland Park Dr
 "Frontier Mall": (41.16212, -104.80509),  # 1400 Dell Range Blvd
 "Hollywood Casino Bangor": (44.78833, -68.77710),  # 500 Main St
 "Fells Point": (39.28205, -76.59281),
 "Creek Street": (55.34162, -131.64127),  # 13 Creek St
 "Temple Square": (40.77044, -111.89283),
 "Park City Main Street": (40.64465, -111.49624),  # the historic district, 528 Main St
 "Dutch Wonderland": (40.02755, -76.21834),  # 2249 Lincoln Hwy E
 "Kalahari Resorts Sandusky": (41.38268, -82.64330),  # 7000 Kalahari Dr
 "Indiana Dunes National Park": (41.63381, -87.05435),  # 1215 N State Road 49, the visitor center
 "Cuyahoga Valley National Park": (41.26289, -81.55866),  # 1548 Boston Mills Rd W, by the Boston Mill visitor center
 "Harrisburg Transportation Center": (40.26200, -76.87833),  # 4th and Chestnut St
 "Maryland State Fairgrounds": (39.44910, -76.63227),  # 2200 York Rd, Timonium
 "Tanana Valley State Fairgrounds": (64.86385, -147.75885),  # 1800 College Rd
 # Dec 14 wave (venues.ALL8): the best match was a lone record in another town or of another building (a campaign
 # office named for the Maine State House in Topsham, a Bowling Green record for Mammoth Cave). Each point is the
 # Overture record of the venue itself, checked with verify8.py.
 "Maine State House": (44.30716, -69.78185),  # 210 State St, Augusta
 "Landmark Medical Center": (42.00493, -71.49535),  # 115 Cass Ave, Woonsocket
 "WVU Medicine United Hospital Center": (39.32832, -80.23978),  # 327 Medical Park Dr, Bridgeport
 "TidalHealth Nanticoke": (38.64196, -75.60468),  # 801 Middleford Rd, Seaford
 "Louisiana Downs": (32.54778, -93.62537),  # 8000 E Texas St, Bossier City
 "Sam Houston Race Park": (29.92953, -95.53094),  # 7575 N Sam Houston Pkwy W
 "Custer State Park": (43.74583, -103.41807),  # by the State Game Lodge and the visitor center on US 16A
 "Camden Hills State Park": (44.23105, -69.04831),  # 280 Belfast Rd, the entrance
 "Mammoth Cave National Park": (37.18707, -86.09950),  # 6140 Mammoth Cave Pkwy, the visitor center
 "North Carolina Aquarium at Fort Fisher": (33.96265, -77.92612),  # 900 Loggerhead Rd
 "North Carolina Aquarium at Pine Knoll Shores": (34.69962, -76.82899),  # 1 Roosevelt Blvd
 # Dec 14: twelve published venues whose match was a weaker record of the same name away from the venue (a clinic,
 # an office, another building), moved to the record of the venue itself (confidence 0.93 to 1.00, checked with
 # verify8.py). The Spokane Convention Center had sat on the Spokane Arena, the Delaware Art Museum on an office by
 # the Riverfront, Harvard Stadium on Harvard Avenue in Allston.
 "Harvard Stadium": (42.36646, -71.12663),  # 79 N Harvard St
 "E.A. Diddle Arena": (36.98625, -86.45763),  # 1605 Avenue of Champions
 "Arizona State Fairgrounds": (33.46618, -112.09921),  # 1826 W McDowell Rd
 "Sanford USD Medical Center": (43.53568, -96.74340),  # 1305 W 18th St
 "CAMC General Hospital": (38.34741, -81.62650),  # 501 Morris St
 "Renown Regional Medical Center": (39.52606, -119.79526),  # 1155 Mill St
 "Augusta University Medical Center": (33.47104, -81.98738),  # 1120 15th St
 "Spokane Convention Center": (47.66079, -117.41286),  # 334 W Spokane Falls Blvd
 "Goodyear Ballpark": (33.42910, -112.39007),  # 1933 S Ballpark Way
 "Delaware Art Museum": (39.76538, -75.56500),  # 2301 Kentmere Pkwy
 "Hagley Museum and Library": (39.77367, -75.57877),  # 200 Hagley Creek Rd
 "Garvan Woodland Gardens": (34.45186, -93.07155),
 # Dec 15 wave (venues.ALL9): match.py's cluster sat on something else (a store, an office, a street record, a
 # parking lot), or the venue's own record came from the looser second extract (extract_venues9b.py), so these
 # are the venue's own Overture record, checked with verify9.py. The two renamed venues (Mill Falls at the Lake,
 # Mercedes-Benz Amphitheater) keep the point of the record that names them.
 "Amana Colonies": (41.79998, -91.86810),  # Amana Colonies Visitors Center
 "Five Points South": (33.50214, -86.79511),  # Five Points South historical marker
 "Conway Scenic Railroad": (44.05205, -71.12835),  # 38 Norcross Cir
 "Garden District": (29.93309, -90.08154),  # New Orleans Garden District
 "New Jersey Performing Arts Center": (40.73979, -74.16737),  # 1 Center St
 "Santa Ana Star Casino": (35.32867, -106.56450),  # 54 Jemez Canyon Dam Rd
 "Q Casino": (42.51715, -90.64436),
 "Harrah's Resort Atlantic City": (39.38458, -74.42754),
 "Argosy Casino Riverside": (39.16099, -94.62056),
 "Casino Pier": (39.94279, -74.07069),
 "Schweitzer Mountain Resort": (48.36703, -116.62363),  # Selkirk Lodge
 "Silver Mountain Resort": (47.54031, -116.13296),  # ticketing
 "Virginia Beach Boardwalk": (36.85151, -75.97559),  # 2301 Atlantic Ave
 "Mercy Hospital St. Louis": (38.64547, -90.44648),  # 615 New Ballas Rd
 "Musical Instrument Museum": (33.66776, -111.97805),  # 4725 E Mayo Blvd
 "Oregon Shakespeare Festival": (42.19595, -122.71434),  # 15 S Pioneer St
 "Ellen Theatre": (45.67949, -111.03790),  # 17 W Main St
 "Merrill Auditorium": (43.65958, -70.25707),  # 20 Myrtle St
 "Legion Field": (33.51138, -86.84267),  # 400 Graymont Ave W
 "Bay Beach Amusement Park": (44.53143, -87.97982),  # 1313 Bay Beach Rd
 "Sunken Gardens": (40.80223, -96.68336),  # 2600 D St
 "Alaska State Fairgrounds": (61.57988, -149.12889),  # 2075 Glenn Hwy
 "Hawaii Volcanoes National Park": (19.42532, -155.26025),  # Kilauea Visitor Center
 "Carlsbad Caverns National Park": (32.17538, -104.44422),  # visitor center
 "Wooster Square": (41.30286, -72.91699),  # Wooster Square Historic District
 "Mississippi Arts + Entertainment Experience": (32.36289, -88.69866),
 "Chester Fritz Auditorium": (47.92161, -97.07835),
 "The Muny": (38.64081, -90.28063),
 "Ameristar Casino Council Bluffs": (41.24233, -95.90987),
 "Ameristar Casino St. Charles": (38.76686, -90.48398),
 "Ameristar Casino Vicksburg": (32.31524, -90.90053),
 "The Pavilion at Ole Miss": (34.36303, -89.53582),
 "Wet'n'Wild Hawaii": (21.33417, -158.09044),
 "Dena'ina Civic and Convention Center": (61.21542, -149.89459),
 "Kalahari Resorts Wisconsin Dells": (43.57538, -89.77623),
 "Tanger Outlets Southaven": (34.93625, -89.99162),
 "Ascension St. Vincent's Birmingham": (33.50717, -86.78912),
 "Children's Mercy Kansas City": (39.08387, -94.57717),  # Adele Hall Campus
 "Saint Luke's Hospital of Kansas City": (39.04609, -94.58994),
 "Queens' MarketPlace": (19.91352, -155.87991),
 "Mill Falls at the Lake": (43.65400, -71.49625),
 "Mercedes-Benz Amphitheater": (33.21204, -87.57441),  # 2710 Jack Warner Pkwy
 "Cadence Bank Arena": (34.25992, -88.70037),  # 375 E Main St, the record under its old sponsor
}
sys.path.insert(0, HERE)
from venues import ALL, ALL3   # ALL leaves out the venues held for a later day (held.py)
AREA_KINDS = {x[0] for x in ALL3} | {"concert", "racetrack", "ski", "fairground"}   # their fifth field is where they are, not a team
# The point for "Mayo Clinic Hospital, Saint Marys Campus" landed on Mayo's downtown campus (the Gonda and
# Mayo buildings), which is where most visitors spend their day, so the page is for that.
RENAME = {"Mayo Clinic Hospital, Saint Marys Campus": ("Mayo Clinic", ["Mayo Clinic Rochester"])}
SLUG = {
 "Memorial Stadium": "memorial-stadium-lincoln", "University Hospital": "university-hospital-san-antonio",
 "Penn State Health Milton S. Hershey Medical Center": "hershey-medical-center", "Sphere": "sphere-las-vegas",
 "Fox Theatre": "fox-theatre-atlanta", "Dell Seton Medical Center at The University of Texas": "dell-seton-medical-center",
 "Banner - University Medical Center Phoenix": "banner-university-medical-center-phoenix",
 "NewYork-Presbyterian/Weill Cornell Medical Center": "newyork-presbyterian-weill-cornell",
 "NewYork-Presbyterian/Columbia University Irving Medical Center": "newyork-presbyterian-columbia",
 "Ann & Robert H. Lurie Children's Hospital of Chicago": "lurie-childrens-hospital-chicago",
 "Mayo Clinic": "mayo-clinic-rochester", "Mayo Clinic in Florida": "mayo-clinic-florida",
 "UCHealth University of Colorado Hospital": "university-of-colorado-hospital",
 "Cincinnati Children's Hospital Medical Center": "cincinnati-childrens-hospital",
 "Ohio State University Wexner Medical Center": "ohio-state-wexner-medical-center",
 "Kay Bailey Hutchison Convention Center Dallas": "kay-bailey-hutchison-convention-center",
 "Long Beach Convention and Entertainment Center": "long-beach-convention-center",
 "Huntington Convention Center of Cleveland": "huntington-convention-center-cleveland",
 "Disneyland Park": "disneyland", "Disney California Adventure Park": "disney-california-adventure",
 "Magic Kingdom Park": "magic-kingdom", "Prudential Center Boston": "prudential-center-boston",
 "The Metropolitan Museum of Art": "metropolitan-museum-of-art", "National September 11 Memorial & Museum": "911-memorial-museum",
 "National Museum of African American History and Culture": "national-museum-of-african-american-history",
 "National Museum of the United States Air Force": "national-museum-of-the-us-air-force",
 "Disney's Animal Kingdom Theme Park": "disneys-animal-kingdom",
 "Luna Park in Coney Island": "luna-park-coney-island", "Knoebels Amusement Resort": "knoebels",
 # Dec 8 wave
 "The Pit": "the-pit-albuquerque", "Fair Park": "fair-park-dallas",
 "War Memorial Stadium": "war-memorial-stadium-laramie", "Palace Theatre": "palace-theatre-manchester",
 "The Breakers": "the-breakers-newport", "Frontier Park": "frontier-park-cheyenne", "Old Market": "old-market-omaha",
 "Main Street Station": "main-street-station-richmond", "Wilmington Station": "wilmington-station-delaware",
 "Delaware Park": "delaware-park-racetrack", "Mayfair Mall": "mayfair-mall-wauwatosa",
 "Hampton Beach": "hampton-beach",
 # Dec 13 wave: names other towns' venues share
 "State Theatre": "state-theatre-portland", "Masonic Temple": "masonic-temple-detroit", "Warner Theatre": "warner-theatre-dc",
 "Lincoln Theatre": "lincoln-theatre-dc", "Shubert Theatre": "shubert-theatre-new-haven", "Saenger Theatre": "saenger-theatre-new-orleans",
 "Hippodrome Theatre": "hippodrome-theatre-baltimore", "Embassy Theatre": "embassy-theatre-fort-wayne",
 "Riverside Theater": "riverside-theater-milwaukee", "Palace Theater": "palace-theater-waterbury",
 "The Music Hall": "the-music-hall-portsmouth", "The Grand Opera House": "grand-opera-house-wilmington",
 "Huntington Center": "huntington-center-toledo", "The Monument": "the-monument-rapid-city", "Blue Arena": "blue-arena-loveland",
 "BMO Center": "bmo-center-rockford", "Toyota Arena": "toyota-arena-ontario", "Cross Insurance Arena": "cross-insurance-arena-portland",
 "Cross Insurance Center": "cross-insurance-center-bangor", "Salem Hospital": "salem-hospital-oregon",
 "Trinity Health": "trinity-health-minot", "Community Medical Center": "community-medical-center-missoula",
 "York Hospital": "york-hospital-maine", "St. Mary's Medical Center": "st-marys-medical-center-huntington",
 "Union Market": "union-market-dc", "Southgate Mall": "southgate-mall-missoula", "Bayshore": "bayshore-glendale",
 "Station Park": "station-park-farmington", "The Wharf": "the-wharf-orange-beach", "Woodland Mall": "woodland-mall-grand-rapids",
 "Stewart Stadium": "stewart-stadium-ogden",
 # Dec 15 wave: names other towns' venues share
 "Dinosaur Park": "dinosaur-park-rapid-city", "Flying Horse Carousel": "flying-horse-carousel-watch-hill",
 "Massachusetts Street": "massachusetts-street-lawrence", "Campus Corner": "campus-corner-norman",
 "Ocean Beach Park": "ocean-beach-park-new-london", "Palmer Square": "palmer-square-princeton",
 "Historic 25th Street": "historic-25th-street-ogden", "Garden District": "garden-district-new-orleans",
 "London Bridge": "london-bridge-lake-havasu", "Memorial Medical Center": "memorial-medical-center-las-cruces",
 "Grandview Medical Center": "grandview-medical-center-birmingham",
 "Mercy Medical Center": "mercy-medical-center-baltimore", "City Museum": "city-museum-st-louis",
 "Orpheum Theater": "orpheum-theater-omaha", "Town Center Plaza": "town-center-plaza-leawood",
 "Cottonwood Mall": "cottonwood-mall-albuquerque", "University Place": "university-place-orem",
 "Drake Stadium": "drake-stadium-des-moines", "Legion Field": "legion-field-birmingham",
 "Veterans Memorial Stadium": "veterans-memorial-stadium-cedar-rapids",
 "Toyota Field": "toyota-field-madison-alabama", "Spirit Mountain": "spirit-mountain-duluth",
 "Expo Square": "expo-square-tulsa", "Elizabeth Park": "elizabeth-park-hartford",
 "Wilderness Resort": "wilderness-resort-wisconsin-dells",
 "Washington Street Mall": "washington-street-mall-cape-may",
 "Mount Moriah Cemetery": "mount-moriah-cemetery-deadwood", "Museum of Discovery": "museum-of-discovery-little-rock",
 "Titanic Museum Attraction": "titanic-museum-branson", "Sight & Sound Theatres": "sight-and-sound-branson",
 "Newport Centre": "newport-centre-jersey-city",
}
# How people search the long names: tried in titles before the full name when the full name will not fit.
SHORT = {
 "Darrell K Royal-Texas Memorial Stadium": ["DKR-Texas Memorial Stadium", "Texas Memorial Stadium"],
 "Michigan Stadium": ["The Big House"], "Ohio Stadium": ["The Horseshoe"],
 "Ben Hill Griffin Stadium": ["The Swamp"], "Los Angeles Memorial Coliseum": ["LA Coliseum"],
 "Donald W. Reynolds Razorback Stadium": ["Razorback Stadium"], "Gaylord Family Oklahoma Memorial Stadium": ["OU Memorial Stadium"],
 "Navy-Marine Corps Memorial Stadium": ["Navy-Marine Corps Stadium"], "Clemson Memorial Stadium": ["Clemson's Death Valley"],
 "Memorial Stadium": ["Nebraska's Memorial Stadium"], "Kenan Memorial Stadium": ["Kenan Stadium"],
 "The Smith Center for the Performing Arts": ["The Smith Center"], "Wolf Trap": ["Wolf Trap"],
 "Saratoga Performing Arts Center": ["SPAC"], "Mann Center for the Performing Arts": ["The Mann"],
 "Kauffman Center for the Performing Arts": ["Kauffman Center"], "Segerstrom Center for the Arts": ["Segerstrom Center"],
 "Straz Center for the Performing Arts": ["Straz Center"], "The Gorge Amphitheatre": ["The Gorge"],
 "Penn State Health Milton S. Hershey Medical Center": ["Hershey Medical Center"],
 "Dell Seton Medical Center at The University of Texas": ["Dell Seton Medical Center"],
 "Banner - University Medical Center Phoenix": ["Banner University Medical Center"],
 "Atrium Health Carolinas Medical Center": ["Carolinas Medical Center"], "Orlando Regional Medical Center": ["ORMC"],
 "MedStar Georgetown University Hospital": ["Georgetown University Hospital"],
 "United States Holocaust Memorial Museum": ["Holocaust Museum"], "Whitney Museum of American Art": ["The Whitney"],
 "San Francisco Museum of Modern Art": ["SFMOMA"], "John F. Kennedy Presidential Library and Museum": ["JFK Library"],
 "Louisville Slugger Museum & Factory": ["Louisville Slugger Museum"], "Mote Marine Laboratory & Aquarium": ["Mote Aquarium"],
 "Point Defiance Zoo & Aquarium": ["Point Defiance Zoo"], "Brookfield Place New York": ["Brookfield Place"],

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
 "Kay Bailey Hutchison Convention Center Dallas": ["Dallas Convention Center"],
 "George R. Brown Convention Center": ["GRB Convention Center"],
 "Henry B. González Convention Center": ["San Antonio Convention Center"],
 "Walter E. Washington Convention Center": ["DC Convention Center"],
 "Boston Convention and Exhibition Center": ["BCEC"], "America's Center Convention Complex": ["America's Center"],
 "Ernest N. Morial Convention Center": ["New Orleans Convention Center"],
 "Orange County Convention Center": ["Orlando Convention Center"],
 "Greater Columbus Convention Center": ["Columbus Convention Center"],
 "Huntington Convention Center of Cleveland": ["Huntington Convention Center"],
 "David L. Lawrence Convention Center": ["Pittsburgh Convention Center"],
 "SAFE Credit Union Convention Center": ["Sacramento Convention Center"],
 "Long Beach Convention and Entertainment Center": ["Long Beach Convention Center"],
 "San Jose McEnery Convention Center": ["San Jose Convention Center"],
 "Donald E. Stephens Convention Center": ["Rosemont Convention Center"],
 "Disneyland Park": ["Disneyland"], "Disney California Adventure Park": ["Disney California Adventure", "California Adventure"],
 "Magic Kingdom Park": ["Magic Kingdom"], "Disney's Hollywood Studios": ["Hollywood Studios"],
 "Disney's Animal Kingdom Theme Park": ["Disney's Animal Kingdom", "Animal Kingdom"],
 "Universal Islands of Adventure": ["Islands of Adventure"], "Universal Epic Universe": ["Epic Universe"],
 "Busch Gardens Tampa Bay": ["Busch Gardens Tampa"], "Knoebels Amusement Resort": ["Knoebels"],
 "Silverwood Theme Park": ["Silverwood"],
 "The Metropolitan Museum of Art": ["The Met"], "National September 11 Memorial & Museum": ["9/11 Memorial & Museum", "9/11 Memorial"],
 "National Museum of African American History and Culture": ["African American History Museum"],
 "Country Music Hall of Fame and Museum": ["Country Music Hall of Fame"], "The Sixth Floor Museum at Dealey Plaza": ["Sixth Floor Museum"],
 "Griffin Museum of Science and Industry": ["Museum of Science and Industry"],
 "National Museum of the United States Air Force": ["Air Force Museum"],
 "National Baseball Hall of Fame and Museum": ["Baseball Hall of Fame"], "Crystal Bridges Museum of American Art": ["Crystal Bridges"],
 "The Children's Museum of Indianapolis": ["Children's Museum of Indianapolis"], "Perot Museum of Nature and Science": ["Perot Museum"],
 "Los Angeles County Museum of Art": ["LACMA"], "Omaha's Henry Doorly Zoo and Aquarium": ["Henry Doorly Zoo"],
 "Cincinnati Zoo & Botanical Garden": ["Cincinnati Zoo"], "Virginia Aquarium & Marine Science Center": ["Virginia Aquarium"],
 "Kennedy Space Center Visitor Complex": ["Kennedy Space Center"], "Mount Rushmore National Memorial": ["Mount Rushmore"],
 "Great Smoky Mountains National Park": ["Great Smoky Mountains"], "Half Moone Cruise and Celebration Center": ["Norfolk Cruise Terminal"],
 "Smith Cove Cruise Terminal at Pier 91": ["Pier 91 Cruise Terminal"], "Bell Street Cruise Terminal at Pier 66": ["Pier 66 Cruise Terminal"],
 "Galveston Cruise Terminals": ["Galveston Cruise Port"], "Port Tampa Bay Cruise Terminals": ["Tampa Cruise Port"],
 "Woodbury Common Premium Outlets": ["Woodbury Common"], "Fashion Centre at Pentagon City": ["Pentagon City Mall"],
 "The Cosmopolitan of Las Vegas": ["The Cosmopolitan"], "Seminole Hard Rock Hollywood": ["Hard Rock Hollywood"],
 "Steven F. Udvar-Hazy Center": ["Udvar-Hazy Center"], "Solomon R. Guggenheim Museum": ["Guggenheim Museum"], "Luna Park in Coney Island": ["Luna Park Coney Island"],
 # Dec 8 wave
 "Avera McKennan Hospital & University Health Center": ["Avera McKennan Hospital", "Avera McKennan"],
 "Northern Light Eastern Maine Medical Center": ["Eastern Maine Medical Center"],
 "University of Mississippi Medical Center": ["UMMC"],
 "University of Vermont Medical Center": ["UVM Medical Center"],
 "Providence Alaska Medical Center": ["Providence Alaska"], "Albert B. Chandler Hospital": ["UK Chandler Hospital"],
 "St. Luke's Boise Medical Center": ["St. Luke's Boise"], "Cheyenne Regional Medical Center": ["Cheyenne Regional"],
 "Hollywood Casino at Charles Town Races": ["Charles Town Races"], "Oaklawn Racing Casino Resort": ["Oaklawn"],
 "Harry A. Gampel Pavilion": ["Gampel Pavilion"], "Eastern States Exposition": ["The Big E"],
 "State Fair of West Virginia": ["WV State Fair"], "Meow Wolf's House of Eternal Return": ["Meow Wolf Santa Fe"],
 "North Dakota Heritage Center & State Museum": ["North Dakota Heritage Center"],
 "Eisenhower Presidential Library and Museum": ["Eisenhower Library"],
 "Oklahoma City National Memorial & Museum": ["OKC National Memorial"],
 "Abraham Lincoln Presidential Library and Museum": ["Lincoln Presidential Library"],
 "National Mississippi River Museum & Aquarium": ["National Mississippi River Museum"],
 "ECHO, Leahy Center for Lake Champlain": ["ECHO Leahy Center"], "Providence Performing Arts Center": ["PPAC"],
 "Century II Performing Arts & Convention Center": ["Century II"],
 "Bally's Twin River Lincoln Casino Resort": ["Twin River Casino"],
 "Hard Rock Hotel & Casino Tulsa": ["Hard Rock Tulsa"], "Choctaw Casino & Resort": ["Choctaw Casino Durant"],
 "Potawatomi Casino Hotel": ["Potawatomi Casino"], "Jackson Hole Mountain Resort": ["Jackson Hole"],
 "Stowe Mountain Resort": ["Stowe"], "Loon Mountain Resort": ["Loon Mountain"],
 "Cranmore Mountain Resort": ["Cranmore"], "Breckenridge Ski Resort": ["Breckenridge"], "Vail Ski Resort": ["Vail"],
 "Killington Resort": ["Killington"], "Sun Valley Resort": ["Sun Valley"],
 "New River Gorge National Park and Preserve": ["New River Gorge"],
 "Harpers Ferry National Historical Park": ["Harpers Ferry"], "Kenai Fjords National Park": ["Kenai Fjords"],
 "Wichita Dwight D. Eisenhower National Airport": ["Wichita Airport"],
 "Patrick Leahy Burlington International Airport": ["Burlington Airport"],
 "West Acres Shopping Center": ["West Acres Mall"], "L.L.Bean Flagship Store": ["L.L.Bean Flagship"],
 "Waldameer Park & Water World": ["Waldameer"], "OWA Parks & Resort": ["OWA"],
 "Funtown Splashtown USA": ["Funtown Splashtown"], "Dana J. Dykhouse Stadium": ["Dykhouse Stadium"],
 "Washington-Grizzly Stadium": ["Washington-Grizzly"],
 # Dec 13 wave: names too long for a title, or with a shorter name people use
 "CHI Health Creighton University Medical Center - Bergan Mercy": ["CHI Health Bergan Mercy", "Bergan Mercy"],
 "M Health Fairview University of Minnesota Medical Center": ["University of Minnesota Medical Center"],
 "PeaceHealth Sacred Heart Medical Center at RiverBend": ["Sacred Heart at RiverBend"],
 "Corewell Health William Beaumont University Hospital": ["Beaumont Hospital Royal Oak"],
 "Fort McHenry National Monument and Historic Shrine": ["Fort McHenry"],
 "Franklin Park Conservatory and Botanical Gardens": ["Franklin Park Conservatory"],
 "Mississippi Coast Coliseum and Convention Center": ["Mississippi Coast Coliseum"],
 "Harry S. Truman Presidential Library and Museum": ["Truman Library"],
 "Walter Reed National Military Medical Center": ["Walter Reed"],
 "National Museum of Nuclear Science & History": ["Nuclear Museum"],
 "International UFO Museum and Research Center": ["International UFO Museum"],
 "Jimmy Carter Presidential Library and Museum": ["Jimmy Carter Presidential Library", "Carter Library"],
 "George Bush Presidential Library and Museum": ["George H.W. Bush Library"],
 "The Bushnell Center for the Performing Arts": ["The Bushnell"],
 "Phipps Conservatory and Botanical Gardens": ["Phipps Conservatory"],
 "Frederik Meijer Gardens & Sculpture Park": ["Meijer Gardens"],
 "SSM Health St. Mary's Hospital - Madison": ["St. Mary's Hospital Madison"],
 "Ochsner Lafayette General Medical Center": ["Lafayette General"],
 "Blithewold Mansion, Gardens & Arboretum": ["Blithewold"],
 "Dallas Arboretum and Botanical Garden": ["Dallas Arboretum"],
 "George Washington University Hospital": ["GW Hospital"],
 "University Medical Center New Orleans": ["UMC New Orleans"],
 "Johns Hopkins Bayview Medical Center": ["Hopkins Bayview"],
 "Hult Center for the Performing Arts": ["Hult Center"], "Wharton Center for Performing Arts": ["Wharton Center"],
 "Keith-Albee Performing Arts Center": ["Keith-Albee"], "Fox Cities Performing Arts Center": ["Fox Cities PAC"],
 "Fairchild Tropical Botanic Garden": ["Fairchild Garden"], "Air Zoo Aerospace & Science Center": ["Air Zoo"],
 "The Living Desert Zoo and Gardens": ["The Living Desert"],
 "Greater Des Moines Botanical Garden": ["Des Moines Botanical Garden"],
 "Hard Rock Hotel & Casino Sioux City": ["Hard Rock Sioux City"],
 # Dec 14 wave
 "Wyoming Territorial Prison State Historic Site": ["Wyoming Territorial Prison"],
 "North Carolina Aquarium at Pine Knoll Shores": ["NC Aquarium at Pine Knoll Shores"],
 "North Carolina Aquarium at Fort Fisher": ["NC Aquarium at Fort Fisher"],
 "North Carolina Aquarium on Roanoke Island": ["NC Aquarium on Roanoke Island"],
 "Hildene, The Lincoln Family Home": ["Hildene"], "Mountaineer Casino, Resort & Races": ["Mountaineer Casino"],
 "Lucas Oil Indianapolis Raceway Park": ["Lucas Oil Raceway"], "Stuhr Museum of the Prairie Pioneer": ["Stuhr Museum"],
 "American Family Insurance Amphitheater": ["AmFam Amphitheater"], "Soaring Eagle Casino & Resort": ["Soaring Eagle Casino"],
 "Ascension Via Christi St. Francis": ["Via Christi St. Francis"], "My Old Kentucky Home State Park": ["My Old Kentucky Home"],
 "Fort Abraham Lincoln State Park": ["Fort Abraham Lincoln"], "Mammoth Cave National Park": ["Mammoth Cave"],
 "Cheekwood Estate & Gardens": ["Cheekwood"], "Gunstock Mountain Resort": ["Gunstock"],
 "Nebraska Crossing Outlets": ["Nebraska Crossing"],
 # Dec 15 wave
 "Gaylord National Resort & Convention Center": ["Gaylord National"],
 "SSM Health Saint Louis University Hospital": ["SLU Hospital"],
 "Mississippi Arts + Entertainment Experience": ["The MAX in Meridian", "The MAX"],
 "B.B. King Museum and Delta Interpretive Center": ["B.B. King Museum"],
 "Sam Noble Oklahoma Museum of Natural History": ["Sam Noble Museum"],
 "New Jersey Performing Arts Center": ["NJPAC"],
 "Brown v. Board of Education National Historical Park": ["Brown v. Board National Historical Park"],
 "Devils Tower National Monument": ["Devils Tower"], "Hawaii Volcanoes National Park": ["Hawaii Volcanoes"],
 "Carlsbad Caverns National Park": ["Carlsbad Caverns"], "Crater of Diamonds State Park": ["Crater of Diamonds"],
 "Hammonasset Beach State Park": ["Hammonasset Beach"],
 "Jersey Shore University Medical Center": ["Jersey Shore Medical Center"],
 "Saint Luke's Hospital of Kansas City": ["Saint Luke's Hospital"],
 "Ascension St. Vincent's Birmingham": ["St. Vincent's Birmingham"],
 "Providence Portland Medical Center": ["Providence Portland"],
 "MedStar Union Memorial Hospital": ["Union Memorial Hospital"],
 "Gundersen Lutheran Medical Center": ["Gundersen Lutheran"],
 "Kalahari Resorts Wisconsin Dells": ["Kalahari Wisconsin Dells"], "Jungle Jim's Adventure World": ["Jungle Jim's"],
 "Count Basie Center for the Arts": ["Count Basie Center"],
 "Mark Twain Boyhood Home & Museum": ["Mark Twain Boyhood Home"],
 "United States National Arboretum": ["National Arboretum"], "Schweitzer Mountain Resort": ["Schweitzer"],
 "Silver Mountain Resort": ["Silver Mountain"], "Granite Peak Ski Area": ["Granite Peak"],
 "Thomas Jefferson Memorial": ["Jefferson Memorial"], "Washington National Cathedral": ["National Cathedral"],
 "Mystic River Bascule Bridge": ["Mystic Drawbridge"], "Newport Historic Bayfront": ["Newport Bayfront"],
 "Vulcan Park and Museum": ["Vulcan Park"], "Titanic Museum Attraction": ["Titanic Museum"],
 "Harrah's Resort Atlantic City": ["Harrah's Atlantic City"],
}

# How people search each airport, for titles (the code is added where the name lacks it).
AIR_SEARCH = {'ATL': 'Atlanta Airport', 'DFW': 'DFW Airport', 'DEN': 'Denver Airport', 'ORD': "O'Hare Airport", 'LAX': 'LAX', 'JFK': 'JFK Airport', 'LAS': 'Las Vegas Airport', 'MCO': 'Orlando Airport', 'MIA': 'Miami Airport', 'CLT': 'Charlotte Airport', 'SEA': 'Sea-Tac Airport', 'PHX': 'Phoenix Sky Harbor', 'EWR': 'Newark Airport', 'SFO': 'SFO', 'IAH': 'Houston Bush Airport', 'BOS': 'Logan Airport', 'FLL': 'Fort Lauderdale Airport', 'MSP': 'MSP Airport', 'LGA': 'LaGuardia Airport', 'DTW': 'Detroit Metro Airport', 'PHL': 'Philadelphia Airport', 'SLC': 'Salt Lake City Airport', 'BWI': 'BWI Airport', 'DCA': 'Reagan National Airport', 'SAN': 'San Diego Airport', 'IAD': 'Dulles Airport', 'TPA': 'Tampa Airport', 'BNA': 'Nashville Airport', 'AUS': 'Austin Airport', 'MDW': 'Midway Airport', 'HNL': 'Honolulu Airport', 'DAL': 'Dallas Love Field', 'PDX': 'Portland Airport', 'STL': 'St. Louis Airport', 'RDU': 'RDU Airport', 'HOU': 'Hobby Airport', 'SMF': 'Sacramento Airport', 'MSY': 'New Orleans Airport', 'SJC': 'San Jose Airport', 'SNA': 'John Wayne Airport', 'MCI': 'Kansas City Airport', 'OAK': 'Oakland Airport', 'SAT': 'San Antonio Airport', 'RSW': 'Fort Myers Airport', 'CLE': 'Cleveland Airport', 'IND': 'Indianapolis Airport', 'PIT': 'Pittsburgh Airport', 'CVG': 'CVG Airport', 'CMH': 'Columbus Airport', 'PBI': 'Palm Beach Airport', 'ONT': 'Ontario Airport', 'BUR': 'Burbank Airport', 'LGB': 'Long Beach Airport', 'PSP': 'Palm Springs Airport', 'ABQ': 'Albuquerque Airport', 'ANC': 'Anchorage Airport', 'BUF': 'Buffalo Airport', 'ALB': 'Albany Airport', 'SYR': 'Syracuse Airport', 'HPN': 'Westchester Airport', 'JAX': 'Jacksonville Airport', 'SFB': 'Sanford Airport', 'SRQ': 'Sarasota Airport', 'PNS': 'Pensacola Airport', 'MEM': 'Memphis Airport', 'TYS': 'Knoxville Airport', 'MKE': 'Milwaukee Airport', 'ORF': 'Norfolk Airport', 'RIC': 'Richmond Airport', 'OKC': 'OKC Airport', 'OMA': 'Omaha Airport', 'RNO': 'Reno Airport', 'BOI': 'Boise Airport', 'CHS': 'Charleston Airport', 'GSP': 'GSP Airport', 'MYR': 'Myrtle Beach Airport', 'TUS': 'Tucson Airport', 'ELP': 'El Paso Airport', 'BDL': 'Bradley Airport', 'PVD': 'Providence Airport', 'SDF': 'Louisville Airport', 'BHM': 'Birmingham Airport', 'SAV': 'Savannah Airport', 'DSM': 'Des Moines Airport', 'GRR': 'Grand Rapids Airport', 'GEG': 'Spokane Airport', 'LIT': 'Little Rock Airport', 'GSO': 'Greensboro Airport', 'COS': 'Colorado Springs Airport', 'OGG': 'Maui Airport', 'KOA': 'Kona Airport', 'LIH': 'Lihue Airport',
 # Dec 8 wave
 'BZN': 'Bozeman Airport', 'BIL': 'Billings Airport', 'MSO': 'Missoula Airport', 'FAR': 'Fargo Airport', 'BIS': 'Bismarck Airport',
 'BTV': 'Burlington Airport', 'FSD': 'Sioux Falls Airport', 'CRW': 'Yeager Airport', 'MHT': 'Manchester Airport',
 'PWM': 'Portland Jetport', 'BGR': 'Bangor Airport', 'JAN': 'Jackson-Evers Airport', 'GPT': 'Gulfport Airport',
 'FAI': 'Fairbanks Airport', 'JNU': 'Juneau Airport', 'ICT': 'Wichita Airport', 'LNK': 'Lincoln Airport',
 'CID': 'Cedar Rapids Airport', 'HSV': 'Huntsville Airport', 'MGM': 'Montgomery Airport', 'TUL': 'Tulsa Airport',
 'LEX': 'Lexington Airport', 'MSN': 'Madison Airport', 'GRB': 'Green Bay Airport', 'ITO': 'Hilo Airport', 'EUG': 'Eugene Airport',
 'MFR': 'Medford Airport', 'CAE': 'Columbia Airport', 'FWA': 'Fort Wayne Airport', 'SBN': 'South Bend Airport',
 'BTR': 'Baton Rouge Airport', 'SHV': 'Shreveport Airport', 'AVL': 'Asheville Airport', 'ILM': 'Wilmington Airport',
 'CHA': 'Chattanooga Airport', 'SBA': 'Santa Barbara Airport', 'FAT': 'Fresno Airport', 'ROC': 'Rochester Airport',
 'ACY': 'Atlantic City Airport', 'EYW': 'Key West Airport', 'PIE': 'St. Pete-Clearwater Airport', 'TLH': 'Tallahassee Airport',
 'AMA': 'Amarillo Airport', 'LBB': 'Lubbock Airport', 'CRP': 'Corpus Christi Airport', 'SGF': 'Springfield-Branson Airport',
 'DAY': 'Dayton Airport', 'MDT': 'Harrisburg Airport', 'ISP': 'Islip MacArthur Airport', 'GJT': 'Grand Junction Airport',
 'MRY': 'Monterey Airport', 'MLI': 'Quad Cities Airport', 'ATW': 'Appleton Airport', 'TVC': 'Traverse City Airport',
 'ROA': 'Roanoke Airport', 'AGS': 'Augusta Airport',
 # Dec 13 wave
 'CYS': 'Cheyenne Airport', 'CPR': 'Casper Airport', 'GTF': 'Great Falls Airport', 'HLN': 'Helena Airport',
 'FCA': 'Glacier Park Airport', 'MGW': 'Morgantown Airport', 'HTS': 'Huntington Tri-State Airport', 'MOT': 'Minot Airport',
 'GFK': 'Grand Forks Airport', 'RAP': 'Rapid City Airport', 'IDA': 'Idaho Falls Airport', 'PVU': 'Provo Airport',
 'SGU': 'St. George Airport', 'HVN': 'Tweed New Haven Airport', 'PSM': 'Pease Airport', 'LFT': 'Lafayette Airport',
 'LCH': 'Lake Charles Airport', 'EVV': 'Evansville Airport', 'DLH': 'Duluth Airport', 'RDM': 'Redmond Airport',
 'FNT': 'Flint Airport', 'AZO': 'Kalamazoo Airport', 'LAN': 'Lansing Airport', 'PAE': 'Paine Field',
 'BLI': 'Bellingham Airport', 'PSC': 'Tri-Cities Airport', 'HXD': 'Hilton Head Airport', 'FSM': 'Fort Smith Airport',
 'SAF': 'Santa Fe Airport', 'KTN': 'Ketchikan Airport',
 # Dec 14 wave
 'JAC': 'Jackson Hole Airport',
 # Dec 15 wave
 'ILG': 'Wilmington Airport', 'XNA': 'Northwest Arkansas Airport', 'SUN': 'Sun Valley Airport'}

def slugify(name):
    import unicodedata
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()   # González -> Gonzalez
    s = re.sub(r"(?<=\w)&(?=\w)", "", s)          # AT&T -> ATT, M&T -> MT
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
    elif RENAME.get(name, (name,))[0] in PUBLISHED:
        x = PUBLISHED[RENAME.get(name, (name,))[0]]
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
    elif kind == "themepark" and extra:
        row["resort"] = extra
    elif kind in AREA_KINDS and extra:
        row["area"] = extra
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
