"""Venues from venues.ALL5 through venues.ALL9 that were matched and checked (a point on the venue's own
Overture record, at least 10 places to eat around it, no other venue page within 0.3 miles) but held back for a later
day, since at most 200 new venue pages go up a day. To ship some, take their names out of HELD, re-run finalize.py and
fetch-nearby-places.py, and re-check the 0.3-mile rule against the pages that went up since.

Dec 9: 200 of the 371 went up (the states with the fewest venue pages first, round-robin, at most 25 of a kind).
Dec 12: the last 171 of ALL5 went up (28 states; the most of one kind was 27 hospitals). Of the 203 ALL6 venues that
passed every check, 200 went up; three from the states that already had the most venue pages wait for a later day.
Dec 13: of the 411 ALL7 venues that passed every check, 200 went up (the six the new hubs name, then the states with
the fewest venue pages, round-robin, at most 25 of a kind); 211 wait here, most in the states with the most pages.
Dec 14: 200 went up, 83 of them from here and 117 from the 143 ALL8 venues that passed every check (the
states with the fewest venue pages first, round-robin, each time the kind with the fewest picks, at most 25 of a
kind); the other 26 ALL8 venues wait here with the rest.
Dec 15: 200 went up, 46 of them from here and 154 from the 229 ALL9 venues that passed every check (picked the same
way; the Old Port among them, so Merrill Auditorium, 0.24 miles from it, was dropped); the other 75 ALL9 venues wait
here with the rest. VyStar Ballpark and VyStar Veterans Memorial Arena sit 0.11 miles apart: ship one, not both.
"""
HELD = {"Hammond Stadium", "NBT Bank Stadium", "VyStar Ballpark",
        # Dec 13 wave (venues.ALL7)
        "Acrisure Arena", "Adirondack Bank Center", "Air Zoo Aerospace & Science Center", "Arnold Arboretum",
        "Asante Rogue Regional Medical Center", "Ascension St. John Medical Center", "Aspirus Wausau Hospital",
        "Baptist Medical Center South", "Bellin Hospital", "Birch Run Premium Outlets", "Bronson Methodist Hospital",
        "Buffalo Zoo", "Cheshire Medical Center", "Cool Insuring Arena",
        "Corewell Health William Beaumont University Hospital", "Credit Union of Texas Event Center",
        "Cuyahoga Valley National Park", "DATCU Stadium", "DCH Regional Medical Center",
        "Dallas Arboretum and Botanical Garden", "Descanso Gardens", "Dutch Wonderland",
        "East Alabama Medical Center", "Elmwood Park Zoo", "Exeter Hospital", "Fairchild Tropical Botanic Garden",
        "Fort Worth Botanic Garden", "Franklin Park Conservatory and Botanical Gardens", "Frederick Health Hospital",
        "Garfield Park Conservatory", "George Bush Presidential Library and Museum", "Glass Bowl",
        "H-E-B Center at Cedar Park", "Harrisburg Transportation Center", "Harry P. Leu Gardens", "Heinz Hall",
        "Hershey Gardens", "Hertz Arena", "Hill Auditorium", "Hillcrest Medical Center", "Houston Botanic Garden",
        "Hurley Medical Center", "INTEGRIS Health Baptist Medical Center", "IU Health Ball Memorial Hospital",
        "InfoCision Stadium", "Johns Hopkins Bayview Medical Center", "Kalahari Resorts Sandusky", "LDS Hospital",
        "Lawlor Events Center", "Lee's Family Forum", "Liacouras Center", "Mackinac Island",
        "Marie Selby Botanical Gardens", "Marshfield Medical Center", "Mary Greeley Medical Center",
        "Mercy Hospital Oklahoma City", "Michigan Central Station", "Mohegan Arena at Casey Plaza",
        "Morris Arboretum & Gardens", "Munson Medical Center", "Naples Botanical Garden",
        "Owensboro Health Regional Hospital", "PPL Center", "Palm Beach Zoo",
        "PeaceHealth Sacred Heart Medical Center at RiverBend", "Phipps Conservatory and Botanical Gardens",
        "Pikeville Medical Center", "Queens Botanical Garden", "Ruth Eckerd Hall",
        "SSM Health St. Mary's Hospital - Madison", "Sacramento Zoo", "Salem Hospital",
        "San Antonio Botanical Garden", "San Diego Botanic Garden", "Santander Arena", "Seneca Park Zoo",
        "Sinai Hospital of Baltimore", "St. Charles Bend", "St. Elizabeth Edgewood", "St. George Regional Hospital",
        "Tahoe Blue Event Center", "Tech CU Arena", "The Living Desert Zoo and Gardens",
        "The Medical Center at Bowling Green", "Toledo Museum of Art", "Touro Infirmary", "Toyota Arena",
        "UC Botanical Garden at Berkeley", "USA Health University Hospital", "University Medical Center New Orleans",
        "Upstate Medical University Arena", "VyStar Veterans Memorial Arena",
        "Walter Reed National Military Medical Center", "Woodland Mall",
        # Dec 14 wave (venues.ALL8)
        "Allentown Fairgrounds", "Baptist Health Louisville", "Bloomsburg Fairgrounds", "Boys Town",
        "CHI Health Good Samaritan", "CHI Health Lakeside", "Dutchess County Fairgrounds", "Funspot",
        "MainStrasse Village", "New Hampshire State House", "Presque Isle Downs", "Sam Houston Race Park",
        "WeatherTech Raceway Laguna Seca", "York Expo Center",
        # Dec 15 wave (venues.ALL9)
        "AdventHealth Shawnee Mission", "Aggieville", "Alabama State Capitol", "Amana Colonies",
        "Anheuser-Busch Brewery", "Arbor Day Farm", "Ascension St. Vincent's Birmingham", "Bagnell Dam Strip",
        "Battleship New Jersey", "Bridgewater Commons", "Campus Corner", "Carroll Creek Park",
        "Cathedral of Saint Paul", "Children's Mercy Kansas City", "City Museum", "Conway Scenic Railroad",
        "Cotton District", "Delmar Loop", "Fenelon Place Elevator", "Five Points South", "Garden District",
        "Gaylord National Resort & Convention Center", "Glensheen", "Grandview Medical Center",
        "Gundersen Lutheran Medical Center", "Haleiwa Beach Park", "Hanalei Pier", "Harrah's Resort Atlantic City",
        "Harvard Square", "Historic 25th Street", "Hulihee Palace", "Iowa City Pedestrian Mall",
        "Jersey Shore University Medical Center", "Ko Olina Resort", "London Bridge", "Louisiana State Capitol",
        "Mark Twain Boyhood Home & Museum", "Massachusetts Street", "MedStar Union Memorial Hospital",
        "Memorial Union Terrace", "Menlo Park Mall", "Mercy Hospital St. Louis", "Mercy Medical Center",
        "Mill Falls at the Lake", "Missouri History Museum", "Morristown Medical Center",
        "Mystic River Bascule Bridge", "National Memorial for Peace and Justice", "Negro Leagues Baseball Museum",
        "New Jersey State House", "NewBo City Market", "Newark Museum of Art", "Newport Centre",
        "Newport Historic Bayfront", "Ocean Beach Park", "Oklahoma State Capitol", "Old Town Alexandria",
        "Oregon State Capitol", "Palmer Square", "Pearl Street Mall", "Pier Village", "Poipu Beach Park",
        "Providence Portland Medical Center", "SSM Health Saint Louis University Hospital",
        "Saint Luke's Hospital of Kansas City", "Sloss Furnaces", "Soulard Market", "Thanksgiving Point",
        "Titanic Museum Attraction", "Trans-Allegheny Lunatic Asylum", "Tropicana Atlantic City",
        "Unclaimed Baggage", "Utah State Capitol", "Vulcan Park and Museum", "Washington Street Mall"}
