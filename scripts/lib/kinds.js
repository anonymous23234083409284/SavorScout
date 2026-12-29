/* The kinds of venue at /near/, their hub pages, and which written guides suit
 * each. The page itself is an archetype (lib/archetypes.js); this is what a
 * kind is called, where its hub lives and what the hub says. `f` is the family
 * it sits under on /near/. The first part of each row is read by make-embed.js
 * too, for the label on its maps.
 */
const KINDS = {
  /* ---- a game ---- */
  stadium: { hub: "stadiums", crumb: "NFL stadiums", one: "stadium", label: "Stadium", schema: "StadiumOrArena", f: "game",
    t: "Restaurants Near NFL Stadiums", i: "Where to eat before the gates and after the crowd at the stadiums the NFL's 32 teams play in." },
  college: { hub: "college-stadiums", crumb: "College stadiums", one: "stadium", label: "College stadium", schema: "StadiumOrArena", f: "game",
    t: "Game-Day Food Near College Football Stadiums", i: "Home-weekend food from the 8 AM breakfast to Sunday brunch, around college football stadiums from the Big House to Kyle Field." },
  ballpark: { hub: "ballparks", crumb: "Ballparks", one: "ballpark", label: "Ballpark", schema: "StadiumOrArena", f: "game",
    t: "Restaurants Near Major League Ballparks", i: "Dinner before a night game, lunch before a day game and somewhere open after the ninth, around the big league parks." },
  minorballpark: { hub: "minor-league-ballparks", crumb: "Minor league ballparks", one: "ballpark", label: "Minor league ballpark", schema: "StadiumOrArena", f: "game",
    t: "Family Dinners Near Minor League Ballparks", i: "Cheap tickets, easy parking, home by ten: family dinners and dessert around minor league parks." },
  springtraining: { hub: "spring-training-ballparks", crumb: "Spring training ballparks", one: "ballpark", label: "Spring training ballpark", schema: "StadiumOrArena", f: "game",
    t: "Where to Eat Near Spring Training Ballparks", i: "Breakfast before a one o'clock game and early dinner after, around Cactus League and Grapefruit League parks." },
  soccer: { hub: "soccer-stadiums", crumb: "Soccer stadiums", one: "stadium", label: "Soccer stadium", schema: "StadiumOrArena", f: "game",
    t: "Pubs and Food Near MLS and NWSL Stadiums", i: "Where supporters meet before kickoff, and what is open after full time, around MLS and NWSL grounds." },
  arena: { hub: "arenas", crumb: "Arenas", one: "arena", label: "Arena", schema: "StadiumOrArena", f: "game",
    t: "Restaurants Near NBA and NHL Arenas", i: "Food for the hour before doors and the hour after, around NBA and NHL arenas, sorted by who is still serving." },
  collegearena: { hub: "college-arenas", crumb: "College arenas", one: "arena", label: "College arena", schema: "StadiumOrArena", f: "game",
    t: "Fast Dinners Near College Basketball Arenas", i: "Dinner before a weeknight tip-off, around college basketball and hockey arenas from Allen Fieldhouse to Rupp Arena." },
  hockeyarena: { hub: "minor-league-hockey-arenas", crumb: "Minor league hockey arenas", one: "arena", label: "Minor league hockey arena", schema: "StadiumOrArena", f: "game",
    t: "Where to Eat Near AHL and ECHL Arenas", i: "Warm dinners before puck drop and who is open after the horn, around AHL and ECHL arenas." },
  racetrack: { hub: "race-tracks", crumb: "Race tracks", one: "track", label: "Race track", schema: "StadiumOrArena", f: "game",
    t: "Where to Eat Near Speedways and Race Tracks", i: "Early breakfasts before the green flag, brunch before post time and dinner while the traffic clears, around speedways and horse tracks." },
  youth: { hub: "youth-sports-complexes", crumb: "Youth sports complexes", one: "complex", label: "Youth sports complex", schema: "SportsActivityLocation", f: "game",
    t: "Feeding a Team: Food Near Youth Sports Complexes", i: "Something between games, somewhere for the whole roster and breakfast before an 8 AM start, around the big tournament complexes." },
  /* ---- a show or a night out ---- */
  amph: { hub: "amphitheaters", crumb: "Amphitheaters", one: "amphitheater", label: "Amphitheater", schema: "MusicVenue", f: "show",
    t: "Where to Eat Near Outdoor Amphitheaters", i: "Eat before the lot, not in the line: food on the way in and what is open when the lot finally moves." },
  theater: { hub: "theaters", crumb: "Theaters", one: "theater", label: "Theater", schema: "PerformingArtsTheater", f: "show",
    t: "Pre-Show Dinner Near Theaters", i: "Dinner timed to a 7:30 curtain, who takes a reservation and where to talk it over afterwards." },
  concert: { hub: "concert-venues", crumb: "Concert venues", one: "venue", label: "Concert venue", schema: "MusicVenue", f: "show",
    t: "Food Near Concert Venues and Event Centers", i: "Quick dinners before doors, a drink nearby and who is still serving after the encore." },
  casino: { hub: "casinos", crumb: "Casinos", one: "resort", label: "Casino resort", schema: "Casino", f: "show",
    t: "Eating Off the Gaming Floor: Food Near Casinos", i: "Who serves after midnight, cheaper meals off the floor and where to celebrate, from the Strip to Connecticut." },
  /* ---- a day out ---- */
  themepark: { hub: "theme-parks", crumb: "Theme parks", one: "park", label: "Theme park", schema: "AmusementPark", f: "day",
    t: "Where to Eat Outside the Theme Parks", i: "The midday escape, dinner kids will eat and what is open after the fireworks, by drive time from the gates." },
  attraction: { hub: "landmarks", crumb: "Landmarks", one: "landmark", label: "Landmark", schema: "TouristAttraction", f: "day",
    t: "Where to Eat Near Famous US Landmarks", i: "Which way to walk to get past the crowds, around the country's most visited sights." },
  museum: { hub: "museums", crumb: "Museums", one: "museum", label: "Museum", schema: "Museum", f: "day",
    t: "Lunch Near the Big US Museums", i: "A sit-down lunch in the middle of the galleries, coffee before the doors open and dinner after they close." },
  zoo: { hub: "zoos", crumb: "Zoos", one: "zoo", label: "Zoo", schema: "Zoo", f: "day",
    t: "Lunch With Kids Near US Zoos", i: "Lunch small children will eat, breakfast before the zoo opens and the ice cream you promised." },
  aquarium: { hub: "aquariums", crumb: "Aquariums", one: "aquarium", label: "Aquarium", schema: "Aquarium", f: "day",
    t: "Where to Eat Near US Aquariums", i: "Lunch that fits around a timed ticket." },
  garden: { hub: "botanical-gardens", crumb: "Botanical gardens", one: "garden", label: "Botanical garden", schema: "TouristAttraction", f: "day",
    t: "A Slow Lunch Near Botanical Gardens", i: "Independent places, coffee and outdoor tables, before or after a walk through the gardens." },
  board: { hub: "boardwalks", crumb: "Beaches & boardwalks", one: "beach", label: "Beach or boardwalk", schema: "TouristAttraction", f: "day",
    t: "Where to Eat Near Beaches and Boardwalks", i: "Breakfast, seafood and dinner off the sand, checked in the off-season, so the list is what stays open." },
  mall: { hub: "malls", crumb: "Malls", one: "mall", label: "Mall", schema: "ShoppingCenter", f: "day",
    t: "Beyond the Food Court: Food Near US Malls", i: "Sit-down meals, independents and what is open after the stores close, around the big malls." },
  outlet: { hub: "outlet-malls", crumb: "Outlet malls", one: "outlets", label: "Outlet mall", schema: "ShoppingCenter", f: "day",
    t: "Where to Eat Near Outlet Malls", i: "Lunch at a table halfway through the list, and a drive-thru for the way home." },
  fairground: { hub: "fairgrounds", crumb: "Fairgrounds", one: "fairgrounds", label: "Fairgrounds", schema: "EventVenue", f: "day",
    t: "A Real Meal Near the State Fairgrounds", i: "Something that is not on a stick, for fairgoers, exhibitors and anyone at an off-season show." },
  /* ---- on the move ---- */
  airport: { hub: "airports", crumb: "Airports", one: "airport", label: "Airport", schema: "Airport", f: "move",
    t: "Restaurants Near US Airports, by Drive Time", i: "Off-airport food timed from the terminals: landed hungry, bringing the rental back, or up before a 6 AM departure." },
  station: { hub: "train-stations", crumb: "Train stations", one: "station", label: "Train station", schema: "TrainStation", f: "move",
    t: "Food Near Train Stations: 15, 45 or 90 Minutes", i: "What you can reach between trains and still make the next one, around Amtrak and commuter stations." },
  cruiseport: { hub: "cruise-ports", crumb: "Cruise ports", one: "cruise terminal", label: "Cruise port", schema: "BoatTerminal", f: "move",
    t: "Where to Eat Before a Cruise, Port by Port", i: "Breakfast before check-in, a real meal once the bags are dropped and dinner the night before you sail." },
  ferry: { hub: "ferry-terminals", crumb: "Ferry terminals", one: "ferry terminal", label: "Ferry terminal", schema: "BoatTerminal", f: "move",
    t: "Where to Eat Near Ferry Terminals", i: "Somewhere to wait, food for the crossing and who is open after the last boat." },
  bus: { hub: "bus-stations", crumb: "Bus stations", one: "bus station", label: "Bus station", schema: "BusStation", f: "move",
    t: "Layover Food Near Bus Stations", i: "What is open day or night, and the cheapest kinds of meal, around the big city bus terminals." },
  ev: { hub: "ev-charging-stops", crumb: "EV charging stops", one: "charger", label: "Tesla Supercharger", schema: "Place", f: "move",
    t: "Where to Eat While You Charge", i: "Meals that fit inside one fast charge: what you can walk to, how long that leaves to eat and who is open late." },
  exit: { hub: "highway-exits", crumb: "Highway exits", one: "exit", label: "Highway exit", schema: "Place", f: "move",
    t: "Highway Exits With Food: I-75, I-80 and I-95", i: "Food by minutes off the ramp at busy exits on I-75, I-80 and I-95: five-minute stops, thirty-minute stops and who is open at night." },
  border: { hub: "border-crossings", crumb: "Border crossings", one: "crossing", label: "Border crossing", schema: "Place", f: "move",
    t: "Where to Eat on the US Side of the Border", i: "Eat before you queue or after you come through, at busy crossings into Mexico and Canada." },
  /* ---- when you have to be there ---- */
  hospital: { hub: "hospitals", crumb: "Hospitals", one: "hospital", label: "Hospital", schema: "Hospital", f: "must",
    t: "Food Near Major Hospitals, Day and Night", i: "What is open around the clock or late, what is closest on foot and food to take back, for families, visitors and staff." },
  kids: { hub: "childrens-hospitals", crumb: "Children's hospitals", one: "children's hospital", label: "Children's hospital", schema: "Hospital", f: "must",
    t: "Food Near Children's Hospitals", i: "For parents, siblings and long nights: food a brother or sister will eat, and what is open when you finally notice you are hungry." },
  cancer: { hub: "cancer-centers", crumb: "Cancer centers", one: "cancer center", label: "Cancer center", schema: "Hospital", f: "must",
    t: "Eating Near Cancer Centers on Treatment Days", i: "Soup, eggs and plain food close by, early openings and a proper lunch for whoever drove." },
  court: { hub: "courthouses", crumb: "Courthouses", one: "courthouse", label: "Courthouse", schema: "Courthouse", f: "must",
    t: "Lunch Near Courthouses: Back Before Recess Ends", i: "For jurors, witnesses and lawyers: lunch you can finish inside a recess, coffee before court and tables for a private word." },
  capitol: { hub: "state-capitols", crumb: "State capitols", one: "capitol", label: "State capitol", schema: "LegislativeBuilding", f: "must",
    t: "Where to Eat Near the State Capitols", i: "Coffee before hearings, lunch with a legislator and somewhere quick for a fourth-grade field trip." },
  pass: { hub: "passport-agencies", crumb: "Passport agencies", one: "passport agency", label: "Passport agency", schema: "GovernmentBuilding", f: "must",
    t: "Where to Wait and Eat Near Passport Agencies", i: "Coffee, a long lunch and dinner around an urgent-travel appointment." },
  convention: { hub: "convention-centers", crumb: "Convention centers", one: "convention center", label: "Convention center", schema: "EventVenue", f: "must",
    t: "Where to Eat Near Convention Centers", i: "What fits in a break between sessions, who takes a booking for ten and where to take a client." },
  /* ---- a trip away ---- */
  natpark: { hub: "national-parks", crumb: "National parks", one: "park", label: "Park or monument", schema: "TouristAttraction", f: "trip",
    t: "The Last Hot Meal Before the National Parks", i: "Food in the gateway towns, by drive time: breakfast before the gate, lunch to pack and who is open after sunset." },
  trail: { hub: "trailheads", crumb: "Trailheads", one: "trailhead", label: "Trailhead", schema: "Place", f: "trip",
    t: "Post-Hike Food Near Popular Trailheads", i: "Coffee before dawn, a sandwich for the pack and the big meal after, by drive time from the parking lot." },
  ski: { hub: "ski-resorts", crumb: "Ski resorts", one: "resort", label: "Ski resort", schema: "SkiResort", f: "trip",
    t: "Off the Mountain: Food Near Ski Resorts", i: "Breakfast before first chair and dinner that is not the lodge." },
  marina: { hub: "marinas", crumb: "Marinas", one: "marina", label: "Marina", schema: "Place", f: "trip",
    t: "Coming Ashore: Where to Eat Near Marinas", i: "Provisions, lunch ashore and dinner, starting with what you can reach on foot from the docks." },
  hotel: { hub: "hotel-districts", crumb: "Hotel districts", one: "hotel district", label: "Hotel district", schema: "Place", f: "trip",
    t: "Not the Hotel Restaurant: Eating by Hotel District", i: "Dinner past the lobby, breakfast that is not the buffet and what is open after a late check-in." },
  wed: { hub: "wedding-towns", crumb: "Wedding towns", one: "town", label: "Wedding town", schema: "City", f: "trip",
    t: "Feeding a Wedding Weekend, Town by Town", i: "Rehearsal-dinner tables, a getting-ready breakfast, late food after the reception and a farewell brunch." },
};

const FAMILIES = [
  ["game", "Game day", "Before the gates, after the crowd."],
  ["show", "Shows and nights out", "Dinner against a curtain time, and whoever is still serving after."],
  ["day", "Days out", "Lunch in the middle of the thing you came to see."],
  ["move", "On the move", "However many minutes you have before the next leg."],
  ["must", "When you have to be there", "A bedside, a conference, a long wait: close, open and quick."],
  ["trip", "Trips and weekends", "National parks, ski towns and weekends away."],
];
const ORDER = FAMILIES.flatMap(([f]) => Object.keys(KINDS).filter((k) => KINDS[k].f === f));

/* The written guides (data/situations*.js) that fit the visit. */
const GAME = ["watching-the-game", "big-group", "late-night"];
const FOR = { stadium: GAME, college: [...GAME, "hungover"], ballpark: GAME, soccer: GAME, arena: [...GAME, "date-night"], collegearena: ["quick-lunch", ...GAME.slice(1)], hockeyarena: ["cold-rainy-night", ...GAME.slice(1)],
  minorballpark: ["with-picky-eaters", "with-grandparents", "hot-day"], springtraining: ["outdoor-dining", "with-grandparents", "early-morning"], racetrack: ["big-group", "early-morning", "celebrating"],
  youth: ["big-group", "with-picky-eaters", "after-a-workout"], amph: ["big-group", "late-night", "date-night"], theater: ["date-night", "anniversary", "meeting-the-parents"], concert: ["late-night", "date-night", "first-date"],
  casino: ["late-night", "celebrating", "on-a-budget"], themepark: ["with-a-toddler", "with-picky-eaters", "hot-day"], attraction: ["friends-visiting", "with-teenagers", "eating-alone"], museum: ["with-grandparents", "eating-alone", "catching-up"],
  zoo: ["with-a-toddler", "with-picky-eaters", "hot-day"], aquarium: ["with-a-toddler", "with-teenagers", "quick-lunch"], garden: ["with-grandparents", "outdoor-dining", "catching-up"], board: ["hot-day", "outdoor-dining", "with-picky-eaters"],
  mall: ["with-teenagers", "cant-decide", "with-picky-eaters"], outlet: ["cant-decide", "with-teenagers", "quick-lunch"], fairground: ["hot-day", "with-picky-eaters", "big-group"], airport: ["before-a-flight", "late-night", "traveling-for-work"],
  station: ["quick-lunch", "eating-alone", "early-morning"], cruiseport: ["big-group", "early-morning", "celebrating"], ferry: ["quick-lunch", "early-morning", "eating-alone"], bus: ["on-a-budget", "late-night", "eating-alone"],
  ev: ["road-trip", "quick-lunch", "late-night"], exit: ["road-trip", "early-morning", "late-night"], border: ["road-trip", "early-morning", "on-a-budget"], hospital: ["nothing-sounds-good", "stressed", "after-a-shift"],
  kids: ["with-picky-eaters", "stressed", "nothing-sounds-good"], cancer: ["nothing-sounds-good", "somewhere-quiet", "stressed"], court: ["quick-lunch", "stressed", "somewhere-quiet"], capitol: ["breakfast-meeting", "work-team-lunch", "quick-lunch"],
  pass: ["eating-alone", "quick-lunch", "stressed"], convention: ["business-dinner", "work-team-lunch", "traveling-for-work"], natpark: ["road-trip", "early-morning", "with-a-dog"], trail: ["after-a-workout", "early-morning", "with-a-dog"],
  ski: ["cold-rainy-night", "big-group", "after-a-workout"], marina: ["outdoor-dining", "celebrating", "date-night"], hotel: ["traveling-for-work", "eating-alone", "business-dinner"], wed: ["big-group", "celebrating", "hungover"] };

/* The broader list a kind is on while its own list page is held back
   (data/parked.json): the one that has its venues on the live site. */
const BROADER = { theater: "concert", amph: "concert", outlet: "mall", board: "attraction", capitol: "attraction", kids: "hospital", cancer: "hospital" };
module.exports = { KINDS, ORDER, FAMILIES, FOR, BROADER };
