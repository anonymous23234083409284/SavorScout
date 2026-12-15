"""Venues from venues.ALL5 through venues.ALL8 that were matched and checked (a point on the venue's own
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
"""
HELD = {"VyStar Ballpark", "Hammond Stadium", "NBT Bank Stadium",
        # Dec 13 wave (venues.ALL7)
        "Acrisure Arena", "Adirondack Bank Center", "Adventist Health Castle", "Air Zoo Aerospace & Science Center",
        "Arnold Arboretum", "Asante Rogue Regional Medical Center", "Ascension St. John Medical Center",
        "Aspirus Wausau Hospital", "Atlanta Botanical Garden", "Baptist Health Lexington",
        "Baptist Medical Center South", "Bellin Hospital", "Birch Run Premium Outlets", "Blue Arena",
        "Bronson Methodist Hospital", "Buffalo Zoo", "Capital Region International Airport",
        "Catholic Medical Center", "Cheshire Medical Center", "Chicago Botanic Garden", "Cool Insuring Arena",
        "Corewell Health William Beaumont University Hospital", "Credit Union of Texas Event Center",
        "Cuyahoga Valley National Park", "DATCU Stadium", "DCH Regional Medical Center",
        "Dallas Arboretum and Botanical Garden", "Danbury Hospital", "Deaconess Midtown Hospital",
        "Denver Botanic Gardens", "Descanso Gardens", "Dow Gardens", "Dutch Wonderland",
        "East Alabama Medical Center", "Elmwood Park Zoo", "Enmarket Arena", "Exeter Hospital",
        "Fairchild Tropical Botanic Garden", "Fort Worth Botanic Garden",
        "Franklin Park Conservatory and Botanical Gardens", "Franklin Park Zoo", "Frederick Health Hospital",
        "Frederik Meijer Gardens & Sculpture Park", "Garfield Park Conservatory",
        "George Bush Presidential Library and Museum", "Glass Bowl", "Grossinger Motors Arena",
        "H-E-B Center at Cedar Park", "Harrisburg Transportation Center", "Harry P. Leu Gardens", "Heinz Hall",
        "Hershey Gardens", "Hertz Arena", "Hill Auditorium", "Hillcrest Medical Center", "Houston Botanic Garden",
        "Hurley Medical Center", "INTEGRIS Health Baptist Medical Center", "IU Health Ball Memorial Hospital",
        "InfoCision Stadium", "Jimmy Carter Presidential Library and Museum", "Johns Hopkins Bayview Medical Center",
        "Kalahari Resorts Sandusky", "LDS Hospital", "Lake Winnepesaukah", "Lawlor Events Center",
        "LeMay - America's Car Museum", "Lee's Family Forum", "Liacouras Center",
        "M Health Fairview University of Minnesota Medical Center", "Mackinac Island",
        "Marie Selby Botanical Gardens", "Marshfield Medical Center", "Mary Greeley Medical Center",
        "McKay-Dee Hospital", "Memphis Botanic Garden", "Mercy Hospital Oklahoma City", "Michigan Central Station",
        "Mohegan Arena at Casey Plaza", "Morris Arboretum & Gardens", "Munson Medical Center",
        "Naples Botanical Garden", "Norwalk Hospital", "Ochsner Lafayette General Medical Center",
        "Owensboro Health Regional Hospital", "PPL Center", "Palm Beach Zoo", "Park Nicollet Methodist Hospital",
        "PeaceHealth Sacred Heart Medical Center at RiverBend", "Phipps Conservatory and Botanical Gardens",
        "Pikeville Medical Center", "Queens Botanical Garden", "Ruth Eckerd Hall",
        "SSM Health St. Mary's Hospital - Madison", "Sacramento Zoo", "Saint Francis Hospital and Medical Center",
        "Salem Hospital", "San Antonio Botanical Garden", "San Diego Botanic Garden", "Santander Arena",
        "Seneca Park Zoo", "Sinai Hospital of Baltimore", "St. Charles Bend", "St. Cloud Hospital",
        "St. Elizabeth Edgewood", "St. George Regional Hospital", "Tahoe Blue Event Center", "Tech CU Arena",
        "The Living Desert Zoo and Gardens", "The Medical Center at Bowling Green", "The Morton Arboretum",
        "Toledo Museum of Art", "Touro Infirmary", "Toyota Arena", "Tsongas Center",
        "UC Botanical Garden at Berkeley", "USA Health University Hospital", "University Medical Center New Orleans",
        "Upstate Medical University Arena", "Utah Valley Hospital", "VyStar Veterans Memorial Arena",
        "WVU Medicine Berkeley Medical Center", "Walter Reed National Military Medical Center",
        "Wentworth-Douglass Hospital", "Wharton Center for Performing Arts", "Wilcox Medical Center",
        "Willis-Knighton Medical Center", "Woodland Mall",
        # Dec 14 wave (venues.ALL8)
        "Allentown Fairgrounds", "Baptist Health Louisville", "Beckley Exhibition Coal Mine",
        "Bloomsburg Fairgrounds", "Boys Town", "CHI Health Good Samaritan", "CHI Health Lakeside",
        "Dutchess County Fairgrounds", "Funspot", "Great Plains Health", "Hawthorne Race Course",
        "Heaven Hill Bourbon Experience", "Kentucky State Capitol", "MainStrasse Village", "Mid Coast Hospital",
        "New Hampshire State House", "Old Port", "Presque Isle Downs", "Raleigh General Hospital",
        "Rockingham Speedway", "Sam Houston Race Park", "Seekonk Speedway",
        "WVU Medicine Camden Clark Medical Center", "WVU Medicine United Hospital Center",
        "WeatherTech Raceway Laguna Seca", "York Expo Center"}
