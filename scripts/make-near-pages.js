/* Generates one page per venue at /near/<slug>: the places to eat around the
 * big US stadiums, ballparks, arenas, airports and hospitals. Also writes a hub
 * at /near/ and one hub per kind (/near/stadiums, /near/airports, ...).
 *
 * WHY VENUES
 * Until now every page that earned search traffic was a campus or a city page,
 * so one change in how Google treats either family would hit nearly all of the
 * site's traffic at once. Venues are a separate family with their own searches,
 * and the results for them are mostly directories (Semrush, 28 November 2026,
 * scripts/research/semrush-2026-11-28.md): "restaurants near stadium" has
 * keyword difficulty 12 and 12K monthly searches across its 1.9K keywords, and
 * big venues have search clusters of their own ("truist park food", "target
 * field restaurants", "restaurants near minute maid park"). "Restaurants near
 * airport" is 1.9K a month at KD 31, "restaurants near hospital" KD 23 to 26.
 *
 * WHERE THE DATA COMES FROM
 * The venues are data/near-points.json. Each point comes from the venue's own
 * Overture Maps records: the densest cluster of records that name it (gates,
 * suites, terminals and departments all sit at the real place), with
 * hand-entered points where that cluster was wrong, each checked against a
 * record of the venue within about 200 metres. The places to eat are
 * data/near-places.json, built by fetch-nearby-places.py from the same Overture
 * listings and with the same rules as the campus pages (open, a street address,
 * confidence 0.7 or more, pins that agree with their ZIP code).
 *
 * WHAT THE PAGES DO NOT CLAIM
 * No ratings, prices or opening hours, because the data has none. No claim
 * about which listings are inside a venue or past airport security: the copy
 * says the closest few may be, and to check.
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, dataMonth, isParked, fitTitle } = require("./lib/page");
const STATES = require("./data/states");
const { spotsLd, directoryHtml } = require("./lib/nearby");
const { whereHtml, mapHtml } = require("./lib/map");
const formats = require("./lib/venue-formats");
const { sceneHtml, faq, withFaq, cravingsHtml } = require("./lib/scene");
const { CAMPUSES } = require("./lib/campuses");

const WHO = "make-near-pages";
/* Only venues whose pages are published (data/parked.json): a parked venue is
   not built, listed on a hub or offered as a neighbour. */
const POINTS = require("./data/near-points.json");
const VENUES = POINTS.filter((v) => !isParked(`/near/${v.s}`));
/* Venues whose page is built in its own format (lib/venue-formats.js) rather
   than the shared one below. A parked one is built only for review, into the
   folder REVIVE_PREVIEW names, until its path leaves data/parked.json. */
const REVIVE = new Map(require("./data/revive.json").pages.map((p) => [p.s, p.f]));
/* Their listings: the closest 150 out to a wider radius, and exact counts by
   distance, town and side (from fetch-nearby-places.py). */
const GUIDES_FILE = path.join(__dirname, "data", "venue-guides.json");
const GUIDES = fs.existsSync(GUIDES_FILE) ? JSON.parse(fs.readFileSync(GUIDES_FILE, "utf8")).pages : {};
const PREVIEW = process.env.REVIVE_PREVIEW;
/* Guides in other formats, for choosing the format each venue gets:
   FORMAT_TRY names a JSON file of {slug: [format, ...]} and FORMAT_TRY_OUT a
   folder, and each is built into <folder>/<format>/<slug>.html. They are built
   against what the pages other than the guides list, as the first guide is, so
   no try finds the places of its own live page taken. */
const TRY = process.env.FORMAT_TRY ? JSON.parse(fs.readFileSync(process.env.FORMAT_TRY, "utf8")) : null;
let tryFormat = null;
let beforeGuides = null;
/* Every place a live campus, city or venue page lists, by the query of its map
   link, so a venue guide can list places no other page shows first. The campus
   and city pages are built before this script runs; venue pages are added as
   they are built, the guides last, in revive.json order. */
const ELSEWHERE = new Set();
const MAPQ = /google\.com\/maps\/search\/\?api=1&(?:amp;)?query=([^"&]+)"/g;
const noteLinks = (html) => { for (const m of html.matchAll(MAPQ)) ELSEWHERE.add(m[1]); };
/* Every live campus, cuisine-near-campus and city page; parked ones are not on the site. */
const scanLive = (dir, url) => {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) scanLive(path.join(dir, e.name), `${url}/${e.name}`);
    else if (e.name.endsWith(".html") && e.name !== "index.html" && !isParked(`${url}/${e.name.slice(0, -5)}`)) noteLinks(fs.readFileSync(path.join(dir, e.name), "utf8"));
  }
};
for (const dir of ["campus", "eat"]) scanLive(path.join(BUILD, dir), `/${dir}`);
const REVIVE_ORDER = new Map(require("./data/revive.json").pages.map((p, i) => [p.s, i]));
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "near-places.json"), "utf8"));
const MONTH = dataMonth(DATA.source);
const CITIES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "us-cities.json"), "utf8"));
const shell = shellOrDie(WHO);
const fmt = (n) => n.toLocaleString("en-US");
const milesWord = (r, cap) => (r === 1 ? (cap ? "a Mile" : "a mile") : `${r} ${cap ? "Miles" : "miles"}`);

/* Straight-line distance bands for the list. A venue's are a walk from its
   door; an airport's start at its middle, among the runways, so they are in
   miles and nobody is told to walk; a theme park's start at its middle too
   (Disney's at the castle), so the first half mile is the park itself, and
   so does a race track's. */
const walkBands = (by) => [
  [0.25, `Right by ${by}`, "about a 5-minute walk"],
  [0.5, "About a 10-minute walk", "a quarter to half a mile"],
  [1.0, "A 10- to 20-minute walk", "half a mile to a mile"],
  [2.0, "One to two miles", "a short drive, bus or bike ride"],
  [Infinity, "Two miles or more", "a short drive"],
];
const AIR_BANDS = [
  [1.0, "Within a mile", "on or beside the airport"],
  [2.0, "One to two miles", "from the middle of the airport"],
  [Infinity, "Two miles or more", "from the middle of the airport"],
];
const parkBands = (one) => [
  [0.5, "Within half a mile", `in or right by the ${one}`],
  [1.0, "Half a mile to a mile", "a 10- to 20-minute walk"],
  [2.0, "One to two miles", "a short drive"],
  [Infinity, "Two miles or more", "a drive"],
];

/* Listings that are a supplier, not somewhere to eat ("Sysco Asian Foods").
   Left in the counts, which are counts of listings; kept off the lists. */
const NOT_FOOD = /\bsysco\b|\bfood ?service(s)?\b/i;

const KINDS = {
  stadium: { hub: "stadiums", crumb: "NFL stadiums", one: "stadium", label: "Stadium", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near NFL Stadiums",
    hubIntro: (n) => `The ${n} stadiums the NFL's 32 teams play in, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near all ${n} NFL stadiums, closest first, with addresses and distances: what is a short walk from each before or after a game.` },
  ballpark: { hub: "ballparks", crumb: "Ballparks", one: "ballpark", label: "Ballpark", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near Baseball Stadiums",
    hubIntro: (n) => `${n} ballparks, the Major League parks across the US plus George M. Steinbrenner Field in Tampa, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} baseball stadiums, from Fenway Park to Petco Park, closest first, with addresses and distances.` },
  arena: { hub: "arenas", crumb: "Arenas", one: "arena", label: "Arena", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near NBA and NHL Arenas",
    hubIntro: (n) => `The ${n} US arenas where NBA and NHL teams play, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near the ${n} US arenas where NBA and NHL teams play, closest first, with addresses and distances.` },
  airport: { hub: "airports", crumb: "Airports", one: "airport", label: "Airport", schema: "Airport",
    hubTitle: "Restaurants Near Major US Airports",
    hubIntro: (n) => `${n} major US airports, each with the places to eat within 3 miles of the middle of the airport, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} major US airports, from LAX to JFK, within 3 miles of each and closest first, with addresses and distances.` },
  hospital: { hub: "hospitals", crumb: "Hospitals", one: "hospital", label: "Hospital", schema: "Hospital",
    hubTitle: "Restaurants Near Major Hospitals",
    hubIntro: (n) => `${n} large hospitals and medical centers, each with the places to eat around it, closest first, for patients' families, visitors and staff.`,
    hubDesc: (n) => `Places to eat near ${n} major US hospitals and medical centers, closest first, with addresses and distances, for visitors, families and staff.` },
  themepark: { hub: "theme-parks", crumb: "Theme parks", one: "park", label: "Theme park", schema: "AmusementPark",
    hubTitle: "Restaurants Near Theme Parks",
    hubIntro: (n) => `${n} US theme and amusement parks, from Disneyland and Walt Disney World to Cedar Point and Dollywood, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} US theme parks, from Disneyland and Magic Kingdom to Cedar Point, closest first, with addresses and distances.` },
  convention: { hub: "convention-centers", crumb: "Convention centers", one: "convention center", label: "Convention center",
    schema: "EventVenue",
    hubTitle: "Restaurants Near Convention Centers",
    hubIntro: (n) => `${n} major US convention centers, each with the places to eat around it, closest first: lunch between sessions, dinner after.`,
    hubDesc: (n) => `Places to eat near ${n} major US convention centers, from McCormick Place to the Las Vegas Convention Center, closest first, with addresses and distances.` },
  attraction: { hub: "landmarks", crumb: "Landmarks", one: "landmark", label: "Landmark", schema: "TouristAttraction",
    hubTitle: "Restaurants Near Famous US Landmarks",
    hubIntro: (n) => `${n} of the most visited US landmarks and sights, from Times Square and the Golden Gate Bridge to the River Walk and Waikiki, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} famous US landmarks, from Times Square to Pike Place Market and the Gateway Arch, closest first, with addresses and distances.` },
  zoo: { hub: "zoos", crumb: "Zoos", one: "zoo", label: "Zoo", schema: "Zoo",
    hubTitle: "Restaurants Near Zoos",
    hubIntro: (n) => `${n} of the biggest US zoos, from the San Diego Zoo to the Bronx Zoo, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} major US zoos, from the San Diego Zoo to the Bronx Zoo and Zoo Atlanta, closest first, with addresses and distances.` },
  aquarium: { hub: "aquariums", crumb: "Aquariums", one: "aquarium", label: "Aquarium", schema: "Aquarium",
    hubTitle: "Restaurants Near Aquariums",
    hubIntro: (n) => `${n} major US aquariums, from the Georgia Aquarium to Monterey Bay, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} major US aquariums, from the Georgia Aquarium to Shedd and Monterey Bay, closest first, with addresses and distances.` },
  mall: { hub: "malls", crumb: "Malls", one: "mall", label: "Mall", schema: "ShoppingCenter",
    hubTitle: "Restaurants Near Shopping Malls",
    hubIntro: (n) => `${n} of the biggest US malls and outlets, from Mall of America to King of Prussia, each with the places to eat in and around it, closest first.`,
    hubDesc: (n) => `Places to eat at and near ${n} big US malls, from Mall of America to King of Prussia and Sawgrass Mills, closest first, with addresses and distances.` },
  museum: { hub: "museums", crumb: "Museums", one: "museum", label: "Museum", schema: "Museum",
    hubTitle: "Restaurants Near Museums",
    hubIntro: (n) => `${n} of the most visited US museums, from the Met and the Smithsonian to the Art Institute of Chicago, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} major US museums, from the Met to the Smithsonian and the Getty, closest first, with addresses and distances.` },
  natpark: { hub: "national-parks", crumb: "National parks", one: "park", label: "Park or monument", schema: "TouristAttraction",
    hubTitle: "Restaurants Near National Parks and Monuments",
    hubIntro: (n) => `${n} national parks, monuments and big outdoor sights, from the Grand Canyon to Mount Rushmore and Niagara Falls, each with the places to eat around its visitor center, closest first. Out here the nearest places can be miles away.`,
    hubDesc: (n) => `Places to eat near ${n} US national parks and monuments, from the Grand Canyon and Zion to Mount Rushmore, closest first, with addresses and distances.` },
  station: { hub: "train-stations", crumb: "Train stations", one: "station", label: "Train station", schema: "TrainStation",
    hubTitle: "Restaurants Near Train Stations",
    hubIntro: (n) => `${n} of the busiest US train stations, from Penn Station and Grand Central to Chicago's and LA's Union Stations, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} major US train stations, from Penn Station to Grand Central and Union Station, closest first, with addresses and distances.` },
  cruiseport: { hub: "cruise-ports", crumb: "Cruise ports", one: "cruise terminal", label: "Cruise port", schema: "BoatTerminal",
    hubTitle: "Restaurants Near Cruise Ports",
    hubIntro: (n) => `${n} US cruise ports and terminals, from PortMiami and Port Canaveral to Galveston and Seattle, each with the places to eat around it, closest first, for before you board or after you get off.`,
    hubDesc: (n) => `Places to eat near ${n} US cruise ports, from PortMiami to Port Canaveral and Galveston, closest first, with addresses and distances.` },
  college: { hub: "college-stadiums", crumb: "College stadiums", one: "stadium", label: "College stadium", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near College Football Stadiums",
    hubIntro: (n) => `${n} college football stadiums, from Michigan Stadium and Ohio Stadium to Kyle Field and the Rose Bowl, each with the places to eat around it, closest first: before kickoff or after the game.`,
    hubDesc: (n) => `Places to eat near ${n} college football stadiums, from the Big House to Kyle Field and Neyland Stadium, closest first, with addresses and distances.` },
  concert: { hub: "concert-venues", crumb: "Concert venues", one: "venue", label: "Concert venue or theater", schema: "MusicVenue",
    hubTitle: "Restaurants Near Concert Venues and Theaters",
    hubIntro: (n) => `${n} US concert venues, amphitheaters and theaters, from the Hollywood Bowl and Carnegie Hall to Sphere and Wolf Trap, each with the places to eat around it, closest first: dinner before the show.`,
    hubDesc: (n) => `Places to eat near ${n} US concert venues and theaters, from the Hollywood Bowl to Carnegie Hall and Sphere, closest first, with addresses and distances.` },
  casino: { hub: "casinos", crumb: "Casinos", one: "resort", label: "Casino resort", schema: "Casino",
    hubTitle: "Restaurants Near Casinos",
    hubIntro: (n) => `${n} big US casino resorts, from the Las Vegas Strip to Atlantic City and Connecticut, each with the places to eat in and around it, closest first.`,
    hubDesc: (n) => `Places to eat at and near ${n} US casino resorts, from Bellagio and Caesars Palace to Mohegan Sun, closest first, with addresses and distances.` },
  racetrack: { hub: "race-tracks", crumb: "Race tracks", one: "track", label: "Race track", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near Race Tracks and Speedways",
    hubIntro: (n) => `${n} US race tracks and speedways, from Daytona and the Indianapolis Motor Speedway to Churchill Downs and Saratoga, each with the places to eat around it, closest first: before the green flag or after the last race. A speedway is measured from its middle, so the first half mile is the track itself.`,
    hubDesc: (n) => `Places to eat near ${n} US race tracks, from Daytona and Talladega to Churchill Downs and Keeneland, closest first, with addresses and distances.` },
  collegearena: { hub: "college-arenas", crumb: "College arenas", one: "arena", label: "College arena", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near College Basketball Arenas",
    hubIntro: (n) => `${n} college basketball and hockey arenas, from Allen Fieldhouse and Cameron Indoor Stadium to Rupp Arena and Hinkle Fieldhouse, each with the places to eat around it, closest first: before tip-off or after the game.`,
    hubDesc: (n) => `Places to eat near ${n} college basketball arenas, from Allen Fieldhouse to Cameron Indoor Stadium and Rupp Arena, closest first, with addresses and distances.` },
  ski: { hub: "ski-resorts", crumb: "Ski resorts", one: "resort", label: "Ski resort", schema: "SkiResort",
    hubTitle: "Restaurants Near Ski Resorts",
    hubIntro: (n) => `${n} US ski resorts, from Vail and Breckenridge to Park City and Stowe, each with the places to eat around its base, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} US ski resorts, from Vail and Breckenridge to Park City and Stowe, closest first, with addresses and distances.` },
  fairground: { hub: "fairgrounds", crumb: "Fairgrounds", one: "fairgrounds", label: "Fairgrounds", schema: "EventVenue",
    hubTitle: "Restaurants Near State Fairgrounds",
    hubIntro: (n) => `${n} US fairgrounds, from the Minnesota State Fairgrounds and Fair Park in Dallas to the Big E, each with the places to eat around it, closest first: for fair days, shows and expos.`,
    hubDesc: (n) => `Places to eat near ${n} US state fairgrounds, from the Minnesota State Fairgrounds to Fair Park, closest first, with addresses and distances.` },
  soccer: { hub: "soccer-stadiums", crumb: "Soccer stadiums", one: "stadium", label: "Soccer stadium", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near MLS and NWSL Soccer Stadiums",
    hubIntro: (n) => `${n} soccer stadiums, the grounds MLS and NWSL clubs play in, from Q2 Stadium and Allianz Field to Providence Park, each with the places to eat around it, closest first: before kickoff or after the final whistle.`,
    hubDesc: (n) => `Places to eat near ${n} MLS and NWSL soccer stadiums, from Q2 Stadium to Providence Park and Audi Field, closest first, with addresses and distances.` },
  minorballpark: { hub: "minor-league-ballparks", crumb: "Minor league ballparks", one: "ballpark", label: "Minor league ballpark", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near Minor League Ballparks",
    hubIntro: (n) => `${n} minor league ballparks, from Triple-A parks like Victory Field and Sahlen Field to Parkview Field in Fort Wayne, each with the places to eat around it, closest first: before first pitch or after the last out.`,
    hubDesc: (n) => `Places to eat near ${n} minor league ballparks, from Sahlen Field to Victory Field and Parkview Field, closest first, with addresses and distances.` },
  springtraining: { hub: "spring-training-ballparks", crumb: "Spring training ballparks", one: "ballpark", label: "Spring training ballpark", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near Spring Training Ballparks",
    hubIntro: (n) => `${n} spring training ballparks in Arizona's Cactus League and Florida's Grapefruit League, from Salt River Fields and Sloan Park to JetBlue Park, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} spring training ballparks in Arizona and Florida, from Salt River Fields to JetBlue Park and Clover Park, closest first, with addresses and distances.` },
  hockeyarena: { hub: "minor-league-hockey-arenas", crumb: "Minor league hockey arenas", one: "arena", label: "Minor league hockey arena", schema: "StadiumOrArena",
    hubTitle: "Restaurants Near Minor League Hockey Arenas",
    hubIntro: (n) => `${n} arenas where AHL and ECHL hockey teams play, from the Giant Center in Hershey to Van Andel Arena in Grand Rapids, each with the places to eat around it, closest first: before puck drop or after the final horn.`,
    hubDesc: (n) => `Places to eat near ${n} minor league hockey arenas, from the Giant Center to Van Andel Arena and the BOK Center, closest first, with addresses and distances.` },
  garden: { hub: "botanical-gardens", crumb: "Botanical gardens", one: "garden", label: "Botanical garden", schema: "TouristAttraction",
    hubTitle: "Restaurants Near Botanical Gardens",
    hubIntro: (n) => `${n} US botanical gardens, arboretums and conservatories, from the New York Botanical Garden to Longwood Gardens and the Missouri Botanical Garden, each with the places to eat around it, closest first.`,
    hubDesc: (n) => `Places to eat near ${n} US botanical gardens, from Longwood Gardens to the New York and Missouri botanical gardens, closest first, with addresses and distances.` },
};
/* Measured from the middle of a big site, so the first half mile is the site itself. */
const WIDE = new Set(["themepark", "natpark", "racetrack"]);
const ORDER = ["themepark", "attraction", "stadium", "college", "ballpark", "soccer", "minorballpark", "springtraining", "arena", "collegearena", "hockeyarena", "racetrack", "concert", "casino", "ski",
  "mall", "zoo", "aquarium", "garden", "museum", "natpark", "fairground", "convention", "airport", "cruiseport", "station", "hospital"];

/* Names these venues had until recently, which people still search by. Each
   was the venue's name before its current one. */
const FORMER = {
  "daikin-park": "Minute Maid Park", "rate-field": "Guaranteed Rate Field", "huntington-bank-field": "FirstEnergy Stadium",
  "northwest-stadium": "FedExField", "everbank-stadium": "TIAA Bank Field", "acrisure-stadium": "Heinz Field",
  "mortgage-matchup-center": "Footprint Center", "xfinity-mobile-arena": "Wells Fargo Center", "lenovo-center": "PNC Arena",
  "grand-casino-arena": "Xcel Energy Center", "benchmark-international-arena": "Amalie Arena",
  "rocket-arena": "Rocket Mortgage FieldHouse", "frost-bank-center": "AT&T Center", "kia-center": "Amway Center",
  "delta-center": "Vivint Arena", "crypto-com-arena": "Staples Center", "amerant-bank-arena": "FLA Live Arena",
  "las-airport": "McCarran International Airport", "venetian-expo": "Sands Expo", "huntington-place": "TCF Center",
  "seattle-convention-center": "Washington State Convention Center",
  "safe-credit-union-convention-center": "Sacramento Convention Center",
};

/* Where the two Disney castle parks are measured from (their points sit on
   the castle records in Overture). */
const CASTLE = { disneyland: "Sleeping Beauty Castle", "magic-kingdom": "Cinderella Castle" };

function miles(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const round1 = (x) => Math.round(x * 10) / 10;

/* "Peña Blvd" and "Pena Blvd", "American Dream Wy" and "American Dream Way":
   one street each, spelled two ways in the listings. */
function mergeStreets(st) {
  const by = new Map();
  for (const [name, n] of st || []) {
    const shown = name.replace(/\bWy$/, "Way");
    const key = shown.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (by.has(key)) by.get(key)[1] += n;
    else by.set(key, [shown, n]);
  }
  return [...by.values()].sort((a, b) => b[1] - a[1]);
}

function directory(page) {
  const d = page.dir;
  if (!d || d.rows.length < 3) return null;
  return {
    r: d.r, n: d.n, split: d.split || null, nIn: d.n_in || 0,
    rows: d.rows.filter((row) => !NOT_FOOD.test(row[0])).map(([n, c, st, loc, reg, zip, lat, lng, mi, g, chain]) =>
      ({ n: n.split(/\s+[|•]\s+/)[0], c, st, loc, reg, zip, lat, lng, mi, ...(g ? { g } : {}), chain: !!chain })),
  };
}

/* "the hospital" reads wrong for a clinic or a cancer center. A park or a
   landmark is whatever its name says it is: "Camden Hills State Park" is the
   park, "Chelsea Market" the market, "Times Square" the square. A name that
   does not say ("Lava Hot Springs", a town) is used whole. Without this a
   landmark's page named it 19 times in 800 words. */
const LANDMARK_NOUN = new Set(["park", "market", "marketplace", "square", "beach", "pier", "monument", "memorial",
  "wharf", "boardwalk", "plaza", "falls", "canyon", "lake", "forest", "island", "bridge", "garden", "gardens",
  "museum", "village", "seashore", "lakeshore", "preserve", "battlefield", "dam", "caverns", "caves", "tower",
  "lighthouse", "arch", "harbor", "harbour", "landing", "fountain", "cathedral", "capitol", "observatory", "street",
  "building", "hall", "palace", "site", "common", "quarter", "auditorium", "cove"]);
function noun(v) {
  if (v.k === "hospital" && /Clinic|Medical Center|Cancer Center/.test(v.n)) return "the medical center";
  if (v.k === "natpark" || v.k === "attraction") {
    const last = v.n.trim().split(/\s+/).pop().toLowerCase().replace(/[^a-z]/g, "");
    if (LANDMARK_NOUN.has(last)) return `the ${last === "harbour" ? "harbor" : last}`;
    return (v.short && v.short[0]) || v.n;
  }
  return `the ${KINDS[v.k].one}`;
}

/* How the page names the venue in running text and titles: the shortest name
   people use, e.g. "Camden Yards", "Mass General", "LAX". */
function shortName(v) {
  if (v.k === "airport") return v.short[0] === v.code ? v.code : `${v.short[0]} (${v.code})`;
  /* A convention center keeps its own name unless that is a mouthful: people
     search "henry b gonzalez convention center", not "san antonio's". */
  if (v.k === "convention" && v.n.length <= 40) return v.n;
  return (v.short && v.short[0]) || v.n;
}

/* Every name tried with the count before any is tried without it: the count
   is the reason to click, so a shorter name that leaves room for it wins. */
function titleFor(v, dir) {
  /* A convention center's own name beats the count: its short names are
     colloquial ("GRB"), so they are only for a name too long for any title. */
  if (v.k === "convention" && `Restaurants Near ${v.n}`.length <= 60) {
    const n = fmt(dir.n), r = milesWord(dir.r, true);
    return [`Restaurants Near ${v.n}: ${n} Places Within ${r}`, `Restaurants Near ${v.n}: ${n} Within ${r}`,
      `Restaurants Near ${v.n} | Savor Scout`, `Restaurants Near ${v.n}`].find((t) => t.length <= 60);
  }
  const names = v.k === "airport"
    ? [...new Set([shortName(v), v.short[0], `${v.n} (${v.code})`, v.n])]
    : v.k === "themepark" ? [...new Set([...(v.short || []), v.n])]
      : [...new Set([v.n, ...(v.short || [])])];
  const n = fmt(dir.n), r = milesWord(dir.r, true);
  const options = [
    ...(dir.n >= 12 ? names.flatMap((who) => [
      `Restaurants Near ${who}: ${n} Places Within ${r} | Savor Scout`,
      `Restaurants Near ${who}: ${n} Places to Eat Within ${r}`,
      `Restaurants Near ${who}: ${n} Places Within ${r}`,
      `Restaurants Near ${who}: ${n} Within ${r}`,
    ]) : []),
    ...names.flatMap((who) => [`Restaurants Near ${who}: Where to Eat Nearby | Savor Scout`,
      `Restaurants Near ${who} | Savor Scout`, `Restaurants Near ${who}`]),
  ];
  return options.find((t) => t.length <= 60) || options[options.length - 1];
}

/* Names that are part of the venue itself ("The Larder at LAX", "Lumen Field
   Concessions", a hospital cafeteria) are listed on the page but are no reason
   to click from search, and may need a ticket or a boarding pass. */
const IN_VENUE = /\b(concessions?|suite|club level|gate [a-z]?\d+|terminal|concourse|cafeteria|food court|hospital|medical|clinic)\b/i;
/* Never quoted in a search snippet, though they stay on the list. */
const ADULT = /gentlem[ae]n['’]?s['’]? club|strip club|\bcabaret\b|\bhookah\b|\bsmoke shop\b|\badult\b/i;
function descFor(v, dir) {
  const who = shortName(v);
  const words = [v.n, ...(v.short || []), ...(v.code ? [v.code] : []), ...(FORMER[v.s] ? [FORMER[v.s]] : [])]
    .map((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"));
  const minMi = v.k === "airport" ? 1.0 : WIDE.has(v.k) ? 0.5 : v.k === "hospital" ? 0.05 : 0.1;
  const fits = (p) => !IN_VENUE.test(p.n) && !ADULT.test(p.n) && !words.some((w) => w.test(p.n));
  /* In a dense spot (Penn Station, Bryant Park) all of the closest listings
     can sit inside the cut-off; then the closest that pass the rest are named. */
  const far = dir.rows.filter((p) => p.mi >= minMi && fits(p));
  const ok = far.length ? far : dir.rows.filter(fits);
  /* One name per place: "Cafe Herrera" and "Cafe Herrera on Lamar" are not three suggestions. */
  const key = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const names = [];
  for (const p of [...ok.filter((x) => !x.chain), ...ok.filter((x) => x.chain)]) {
    const k = key(p.n);
    if (!names.some((n) => { const m = key(n); return m === k || k.startsWith(`${m} `) || m.startsWith(`${k} `); })) names.push(p.n);
  }
  const head = dir.n <= DATA.max
    ? `Every place to eat within ${milesWord(dir.r)} of ${who}, closest first`
    : `${fmt(dir.n)} places to eat within ${milesWord(dir.r)} of ${who}, closest first`;
  const tries = [];
  for (const k of [3, 2, 1]) {
    if (names.length < k) continue;
    const list = k === 1 ? names[0] : `${names.slice(0, k - 1).join(", ")} and ${names[k - 1]}`;
    tries.push(`${head}, including ${list}. With addresses and distances.`, `${head}, including ${list}.`);
  }
  return tries.find((d) => d.length <= 160) || `${head}.`;
}

const townKey = (name, st) => `${name.toLowerCase().replace(/\./g, "").replace(/^saint /, "st ")}|${st}`;
const CITY_PAGE = new Map(CITIES.map((x) => [townKey(x.c, x.r), x]));
function cityFor(v) {
  const own = CITY_PAGE.get(townKey(v.c, v.r));
  if (own) return { ...own, miles: round1(miles(v, own)) };
  let best = null;
  for (const o of CITIES) {
    const d = miles(v, o);
    if (!best || d < best.miles) best = { ...o, miles: round1(d) };
  }
  return best;
}

/* The newer kinds' ledes: what the list is for, and what the closest listings
   may be (a mall's food court, a casino's own restaurants). */
const LEDE = {
  attraction: { inside: "The very closest listings can be part of the landmark itself." },
  zoo: { inside: "The very closest listings can be inside the zoo, where you need a ticket." },
  aquarium: { inside: "The very closest listings can be inside the aquarium." },
  mall: { inside: "The closest listings are likely in the mall itself, in its food court or among its shops." },
  museum: { inside: "The very closest listings can be inside the museum." },
  station: { why: ", for before or after a train", inside: "The very closest can be inside the station." },
  cruiseport: { why: ", for before you board or after you get off", inside: "The very closest can be inside the terminal." },
  casino: { inside: "The closest listings are likely inside the resort itself." },
  concert: { why: ", for dinner before the show", inside: "The very closest listings can be inside the venue itself." },
  racetrack: { why: ", for before or after the races", inside: "The very closest listings can be inside the track itself." },
  ski: { why: ", for before or after a day on the mountain", inside: "The very closest listings can be at the resort's own lodges." },
  fairground: { why: ", for a fair day, a show or an expo", inside: "The very closest listings can be on the fairgrounds themselves." },
  garden: { why: ", for before or after a walk through the gardens", inside: "The very closest listings can be inside the garden itself." },
};

/* "in Midtown Manhattan", "in the Upper East Side", "on the Las Vegas Strip". */
const ON_THE = /^(Las Vegas Strip|Boardwalk|National Mall|Embarcadero|The Embarcadero|North Shore)$/;
const THE = /^(Upper|Lower) (East|West) Side$|^(West Loop|Meadowlands|Marina District|Seaport|French Quarter|Inner Harbor|Museum Campus|Museum District|Warehouse District|Channel District|Gaslamp Quarter|Pearl District|Arts District|Meatpacking District|Loop|Embarcadero)$/;
const inArea = (a) => {
  const x = a.replace(/^The /, "the ");
  return ON_THE.test(a) ? `on the ${x.replace(/^the /, "")}` : THE.test(a) ? `in the ${x}` : `in ${x}`;
};

/* ---- how a venue compares with the others of its kind -------------------
 *
 * Ranked on what a visitor can use: places within a ten-minute walk, or for
 * an airport, a national park, a theme park, a race track or a ski resort,
 * where nobody walks out to eat, places within 3 miles. */
const WALKLESS = new Set(["airport", "natpark", "themepark", "racetrack", "ski"]);
const median = (xs) => { const v = xs.slice().sort((a, b) => a - b); const m = v.length >> 1; return v.length ? (v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2)) : 0; };
const POOL = {};
for (const v of VENUES) {
  const d = DATA.pages[v.s];
  if (!d) continue;
  (POOL[v.k] = POOL[v.k] || []).push({ v, m: WALKLESS.has(v.k) ? d.sc.n3 || 0 : d.sc.w || 0, loc: d.sc.loc });
}
function compareVenue(v, who) {
  const pool = POOL[v.k] || [];
  const me = pool.find((x) => x.v.s === v.s);
  if (!me || pool.length < 5) return "";
  const K = KINDS[v.k];
  const kinds = K.crumb.toLowerCase().replace(/^nfl/, "NFL");
  const what = WALKLESS.has(v.k) ? "within 3 miles" : "within a ten-minute walk";
  const medM = median(pool.map((x) => x.m)), medLoc = median(pool.map((x) => x.loc));
  const top = pool.slice().sort((a, b) => b.m - a.m)[0];
  const rows = [
    [`#${1 + pool.filter((x) => x.m > me.m).length}`, `of the ${pool.length} ${kinds} on Savor Scout for places to eat ${what}: ${fmt(me.m)}, ${me.m === medM ? "exactly the typical count" : `against ${fmt(medM)} for the typical one`}`],
    [`${me.loc}%`, `independent rather than chains${me.loc > medLoc ? ", more than" : me.loc < medLoc ? ", less than" : ", the same as"} the typical one (${medLoc}%)`],
  ];
  const tail = top.v.s === v.s
    ? `<p>No other ${esc(K.one)} on Savor Scout has more places to eat ${what}.</p>`
    : `<p>The most ${what} of any of them: <a href="/near/${top.v.s}">${esc(top.v.n)}</a>, ${esc(top.v.c)}, ${esc(top.v.r)} (${fmt(top.m)}).</p>`;
  return `
      <h2>How ${esc(who)} compares</h2>
      <ul class="ranks">
        ${rows.map(([b, t]) => `<li><b>${b}</b><span>${esc(t)}</span></li>`).join("\n        ")}
      </ul>
      ${tail}`;
}

const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const HUB = { name: "Stadiums, airports & more", url: `${ORIGIN}/near/` };
const hubNode = (k) => ({ name: KINDS[k].crumb, url: `${ORIGIN}/near/${KINDS[k].hub}` });

function page(v) {
  const data = DATA.pages[v.s];
  const dir = data && directory(data);
  if (!dir) throw new Error(`${WHO}: no listings for ${v.s}`);
  const K = KINDS[v.k];
  const air = v.k === "airport";
  const url = `${ORIGIN}/near/${v.s}`;
  const who = shortName(v);
  const sc = { ...data.sc, st: mergeStreets(data.sc.st) };
  const city = cityFor(v);
  const place = `${v.c}, ${v.r}`;
  /* The search runs near the venue's town, which the app geocodes; the page's
     own list is what is measured from the venue itself. */
  const appLink = `/#near=${encodeURIComponent(place)}`;
  const title = titleFor(v, dir);
  const desc = descFor(v, dir);
  const trail = [HOME, HUB, hubNode(v.k), { name: v.n, url }];
  const former = FORMER[v.s];
  const count = `${fmt(dir.n)} ${dir.n === 1 ? "place" : "places"} to eat within ${milesWord(dir.r)}, closest first, with addresses and distances`;
  /* The caveat about places inside the venue only where the list has some
     that close: a park with nothing within half a mile says nothing of gates. */
  const shown = (p) => Math.round(p.mi * 10) / 10;
  const close = (mi) => dir.rows.some((p) => shown(p) <= mi);
  const lede = air
    ? `${esc(v.n)}: ${count}.${close(1) ? ` The closest are on or beside the airport, and some may be inside the
        terminals and past security, so check before you head there.` : ""}`
    : v.k === "themepark"
      ? `${esc(v.n)}${v.resort ? `, part of ${esc(v.resort)}` : ""}: ${count}.${close(0.5) ? ` The closest are in or right by
        the park, and some may be inside the gates, where you need a ticket.` : ""}`
    : v.k === "natpark"
      ? `${esc(v.n)}${v.area ? `, ${esc(inArea(v.area))}` : ""}: ${count}.${close(0.5) ? ` The closest may be inside the park or
        at its lodges.` : ""}`
    : v.k === "hospital"
      ? `${esc(v.n)}: ${count}, for patients' families, visitors and staff.`
    : LEDE[v.k]
      ? `${esc(v.n)}${v.area ? `, ${esc(inArea(v.area))}` : ""}: ${count}${LEDE[v.k].why || ""}.${close(0.25) && LEDE[v.k].inside
        ? ` ${LEDE[v.k].inside}` : ""}`
      : `${esc(v.n)}${v.teams ? `, home of ${v.k === "soccer" ? "" : "the "}${esc(v.teams)}` : ""}: ${count}.${close(0.25) ? ` The very closest listings
        can be inside the ${esc(KINDS[v.k].one)} itself.` : ""}`;

  /* The other venues near this one (the ballpark beside the stadium, the
     hospital down the road), the town's page, and campuses close by. */
  const others = VENUES.filter((o) => o.s !== v.s).map((o) => ({ o, d: round1(miles(v, o)) }))
    .filter((x) => x.d <= (air ? 12 : 8)).sort((a, b) => a.d - b.d).slice(0, 6);
  /* The nearest venues of the same kind, at any distance (the next ski
     resort, the next zoo), so every venue is reachable from its neighbours. */
  const sameKind = VENUES.filter((o) => o.k === v.k && o.s !== v.s && !others.some((x) => x.o.s === o.s))
    .map((o) => ({ o, d: Math.round(miles(v, o)) })).sort((a, b) => a.d - b.d).slice(0, 3);
  const camps = CAMPUSES.map((c) => ({ c, d: round1(miles(v, c)) })).filter((x) => x.d <= (air ? 6 : 3))
    .sort((a, b) => a.d - b.d).slice(0, 4);
  const mi = (d) => `${d < 0.1 ? "under 0.1" : d} ${d === 1 ? "mile" : "miles"}`;

  const facts = [
    `<li><strong>Location</strong> — ${esc(place)}</li>`,
    ...(v.code ? [`<li><strong>Airport code</strong> — ${esc(v.code)}</li>`] : []),
    ...(v.teams ? [`<li><strong>Home of</strong> — ${esc(v.teams)}</li>`] : []),
    ...(v.resort ? [`<li><strong>Part of</strong> — ${esc(v.resort)}</li>`] : []),
    ...(v.area ? [`<li><strong>Where</strong> — ${esc(v.area)}</li>`] : []),
    ...(former ? [`<li><strong>Former name</strong> — ${esc(former)}</li>`] : []),
    ...((v.aka || []).filter((a) => a !== former).length
      ? [`<li><strong>Other names, current or former</strong> — ${(v.aka || []).filter((a) => a !== former).map(esc).join(", ")}</li>`] : []),
    `<li><strong>Measured from</strong> — ${air ? "the middle of the airport (its reference point among the runways)"
      : v.k === "themepark" ? (CASTLE[v.s] ? `${esc(CASTLE[v.s])}, in the middle of the park` : "the middle of the park")
        : `${noun(v).startsWith("the ") ? noun(v) : esc(v.n)}'s own map point`}</li>`,
  ];

  const spots = (data.spots || []).filter((p) => !NOT_FOOD.test(p.n));
  const qa = faq({ name: who, near: `near ${who}`, near2: noun(v).startsWith("the ") ? `near ${noun(v)}` : `near ${who}`,
    sc: air ? { ...sc, w: 0 } : sc, spots: spots.length ? spots : null });
  /* A list that keeps only a few places from inside the terminals, or the
     park's gates, says so. */
  const inner = dir.rows.filter((p) => Math.round(p.mi * 10) / 10 <= dir.split).length;
  const within = dir.split === 1 ? "within a mile" : "within half a mile";
  /* Only where something was left out; otherwise it is simply the closest places. */
  const split = dir.split && dir.nIn > inner ? {
    heading: air ? `Places to eat around ${who}, on the airport and off it` : `Places to eat around ${who}, from the ${K.one} outward`,
    intro: `The ${inner} closest ${air ? "on or beside the airport" : `in or right by the ${K.one}`}, out of ${fmt(dir.nIn)} ${within}, then the
        ${dir.rows.length - inner} closest beyond it: ${dir.rows.length} of the ${fmt(dir.n)} places within ${milesWord(dir.r)}.`,
  } : {};
  const list = spotsLd(dir.rows, `Places to eat near ${v.n}`);
  /* Where distances are measured from, and how the page refers to the venue
     once its name has been said: "the stadium", "the medical center". */
  const mapFrom = air ? "the middle of the airport" : v.k === "themepark" ? "the middle of the park"
    : v.k === "natpark" ? `${noun(v).startsWith("the ") ? noun(v) : who}'s map point` : noun(v);
  const generic = noun(v).startsWith("the ");

  const around = [
    ...(city ? [`<li class="card"><a href="/eat/${city.s}">Restaurants in ${esc(city.c)}, ${esc(city.r)}</a>` +
      `<span class="meta">City guide</span></li>`] : []),
    ...others.map(({ o, d }) => `<li class="card"><a href="/near/${o.s}">Near ${esc(shortName(o))}</a>` +
      `<span class="meta">${esc(KINDS[o.k].label)} · ${mi(d)} away</span></li>`),
    ...sameKind.map(({ o, d }) => `<li class="card"><a href="/near/${o.s}">Near ${esc(shortName(o))}</a>` +
      `<span class="meta">${esc(KINDS[o.k].label)} · ${esc(o.c)}, ${esc(o.r)} · ${d} ${d === 1 ? "mile" : "miles"} away</span></li>`),
    ...camps.map(({ c, d }) => `<li class="card"><a href="/campus/${c.s}">Near ${esc(c.a && c.a.length <= 24 ? c.a : c.n)}</a>` +
      `<span class="meta">Campus · ${mi(d)} away</span></li>`),
  ];
  const format = tryFormat || REVIVE.get(v.s);
  const G = format && GUIDES[v.s];
  if (format && !G) console.warn(`${WHO}: no venue-guides data for ${v.s}, so it is built in the shared format`);
  if (G) return formatPage(v, format, { K, G, url, who, sc, city, place, appLink, trail, former, mapFrom, generic, around });

  const body = `      ${crumbHtml(trail)}
      <h1>Restaurants near ${esc(v.n)}${v.code ? ` (${esc(v.code)})` : ""}${former ? ` (formerly ${esc(former)})` : ""}</h1>
      <p class="lede">${lede}</p>
      <p><a class="cta" href="${appLink}">Find somewhere to eat near ${esc(who)} &rarr;</a></p>
${directoryHtml(dir, {
  who, from: mapFrom,
  appLink, ctaText: `Ask Savor Scout near ${who}`,
  bands: air ? AIR_BANDS : WIDE.has(v.k) ? parkBands(K.one) : walkBands(noun(v)), max: DATA.max,
  route: air ? "a drive" : WIDE.has(v.k) ? "a walk or drive" : "a walk", ...split, month: MONTH, embed: `near/${v.s}`,
})}
${sceneHtml(sc, { where: generic ? noun(v) : who, around: `around ${generic ? noun(v) : who}`, drive: air })
  .replace(/(<h2>[\s\S]*?<\/h2>)/, (h) => `${h}${whereHtml(v, dir.rows, { from: mapFrom, label: K.label || "Here",
    streets: sc.st || [], title: `Map of the ${dir.rows.length} places to eat closest to ${v.n}` })}`)}
${compareVenue(v, who)}
${cravingsHtml(sc, `near ${who}`)}

      <h2>About ${esc(v.n)}</h2>
      <ul>
        ${facts.join("\n        ")}
      </ul>

      <h2>More places nearby</h2>
      <ul class="cards">
        ${around.join("\n        ")}
      </ul>
${qa ? qa.html : ""}
      <hr>
      <p><a href="/near/${K.hub}">All ${esc(K.crumb.toLowerCase().replace(/^nfl/, "NFL"))}</a> &middot;
         <a href="/near/">Stadiums, airports &amp; more</a> &middot;
         ${city ? `<a href="/eat/${city.s}">${esc(city.c)}</a> &middot;` : ""}
         <a href="/campus/">Campuses</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

  const ld = JSON.stringify(withFaq({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
    description: desc,
    url,
    about: {
      "@type": K.schema,
      name: v.n,
      ...(v.aka || former ? { alternateName: [...new Set([...(former ? [former] : []), ...(v.aka || [])])] } : {}),
      ...(v.code ? { iataCode: v.code } : {}),
      address: { "@type": "PostalAddress", addressLocality: v.c, addressRegion: v.r, addressCountry: "US" },
      geo: { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lng },
    },
    ...(list ? { mainEntity: list } : {}),
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
    breadcrumb: breadcrumb(trail),
  }, qa));

  return { url, title, html: render(shell, { title, desc, url, body, ld, who: WHO }), n: dir.n, r: dir.r };
}


/* A venue page in its own format (lib/venue-formats.js): what the page is
   for decides its sections, so a hospital's page and a ballpark's are
   different pages, not one page with other names. */
/* ---- how a guide compares with the others of its kind ---------------------
 * Places to eat within a mile (3 miles for airports), the one count every
 * venue page has on the same footing (lib/venue-counts.js), ranked among the
 * live pages of the same kind that have it: where this one stands, the pages
 * either side of it in that count, and the nearest one with more. A fact
 * about this venue that no other page states, and links between guides to
 * places like it, for a reader choosing between them. It is a count, and says
 * nothing about the food. */
const { LIVE_VENUES, countFor, radiusOf } = require("./lib/venue-counts");
const ordinal = (n) => { const t = ["th", "st", "nd", "rd"], m = n % 100; return n + (t[(m - 20) % 10] || t[m] || t[0]); };
const POOL_BY_KIND = new Map();
for (const o of LIVE_VENUES) {
  const n = countFor(o);
  if (n == null) continue;
  if (!POOL_BY_KIND.has(o.k)) POOL_BY_KIND.set(o.k, []);
  POOL_BY_KIND.get(o.k).push({ o, n });
}
for (const pool of POOL_BY_KIND.values()) pool.sort((a, b) => b.n - a.n || a.o.n.localeCompare(b.o.n));
function compareSection(v, K) {
  const pool = POOL_BY_KIND.get(v.k) || [];
  const me = (pool.find((x) => x.o.s === v.s) || {}).n;
  if (me == null || pool.length < 12) return "";
  const rank = 1 + pool.filter((x) => x.n > me).length;
  const tied = pool.some((x) => x.n === me && x.o.s !== v.s);
  const vals = pool.map((x) => x.n).sort((a, b) => a - b);
  const med = vals[vals.length >> 1];
  const r = radiusOf(v.k);
  const within = r === 1 ? "within a mile" : `within ${r} miles`;
  const plural = K.crumb.toLowerCase().replace(/^nfl/, "NFL");
  const one = plural === "fairgrounds" ? "fairgrounds" : plural.replace(/s$/, "");
  const name = formats.nameIn(v.n, v.k);
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const link = (x) => `<a href="/near/${x.o.s}">${esc(shortName(x.o))}</a> with ${fmt(x.n)}`;
  const words = (xs) => (xs.length === 2 ? `${link(xs[0])} and ${link(xs[1])}` : link(xs[0]));
  const above = pool.filter((x) => x.n > me).slice(-2);
  const level = pool.filter((x) => x.n === me && x.o.s !== v.s).slice(0, 2);
  const below = pool.filter((x) => x.n < me).slice(0, 2);
  /* The count against the typical one, worded by how far apart they are. */
  const against = me >= med * 2 && med > 0 ? `${Math.round((me / med) * 10) / 10} times the typical ${one}'s ${fmt(med)}`
    : me * 2 <= med ? `under half the typical ${one}'s ${fmt(med)}`
      : Math.abs(me - med) <= Math.max(3, med * 0.15) ? `close to the typical ${one}'s ${fmt(med)}`
        : me > med ? `more than the typical ${one}'s ${fmt(med)}` : `fewer than the typical ${one}'s ${fmt(med)}`;
  /* Three wordings for each sentence, picked per page, so the guides of one
     kind do not all open this section with the same line. */
  const pick = (k) => [...v.s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0) + k) % 9973, 7) % 3;
  const place = `${ordinal(rank)}${tied ? " (tied)" : ""}`;
  const lead = [
    `Savor Scout counts the places to eat ${within} of ${pool.length} ${esc(plural)}. ${Name}, with ${fmt(me)}, is ${place}: ${against}.`,
    `${Name} has ${fmt(me)} places to eat ${within}, which puts it ${place} among the ${pool.length} ${esc(plural)} Savor Scout counts: ${against}.`,
    `Of the ${pool.length} ${esc(plural)} with a Savor Scout count ${within}, ${name} comes ${place}, with ${fmt(me)}: ${against}.`,
  ][pick(1)];
  /* Each phrase takes how many it names, so one venue gets "is". */
  const [up, eq, down, top, bottom] = [
    [(n) => (n === 1 ? "just above it is" : "just above it are"), () => "level with it,", () => "just below,",
      `no other ${esc(one)} counted has more`, "none of them has fewer"],
    [(n) => (n === 1 ? "the next one up is" : "the next ones up are"), (n) => (n === 1 ? "level with it is" : "level with it are"),
      (n) => (n === 1 ? "the next one down," : "the next ones down,"), "none of the others has more", "it has the fewest"],
    [() => "ahead of it:", () => "level:", () => "behind it:", "it leads them all", "every other one has more"],
  ][pick(2)];
  const bits = [
    ...(above.length ? [`${up(above.length)} ${words(above)}`] : [top]),
    ...(level.length ? [`${eq(level.length)} ${words(level)}`] : []),
    ...(below.length ? [`${down(below.length)} ${words(below)}`] : [bottom]),
  ];
  const sides = bits.join("; ").replace(/^./, (c) => c.toUpperCase()) + ".";
  /* The nearest one with more, for anyone weighing a trip to either. */
  const listed = new Set([...above, ...level, ...below].map((x) => x.o.s));
  const more = pool.filter((x) => x.n > me)
    .map((x) => ({ ...x, d: Math.round(miles(v, x.o)) })).sort((a, b) => a.d - b.d)[0];
  const far = more && `${more.d} ${more.d === 1 ? "mile" : "miles"}`;
  const there = more && `<a href="/near/${more.o.s}">${esc(shortName(more.o))}</a>`;
  const near = more && more.d <= 150 && !listed.has(more.o.s) ? [
    ` The nearest ${esc(one)} with more is ${there}, about ${far} away, with ${fmt(more.n)}.`,
    ` For more, the closest ${esc(one)} is ${there}, about ${far} off, with ${fmt(more.n)}.`,
    ` ${there}, about ${far} away, is the nearest ${esc(one)} with more: ${fmt(more.n)}.`,
  ][pick(3)] : "";
  return `
      <h2>${ordinal(rank)} of ${pool.length} ${esc(plural)} for places to eat ${within}</h2>
      <p>${lead} ${sides}${near}</p>`;
}

function formatPage(v, format, { K, G, url, who, sc, city, place, appLink, trail, former, mapFrom, generic, around }) {
  const bare = (n) => n.replace(/^the /i, "").toLowerCase();
  const aka = [...new Set([...(former ? [former] : []), ...(v.aka || [])])].filter((a) => bare(a) !== bare(v.n));
  /* Not places to eat, though the listings file them as food ("United Airlines Cargo"). */
  const rows = G.rows.filter((row) => !NOT_FOOD.test(row[0]) && !/\bcargo\b/i.test(row[0])).map(([n, c, st, loc, reg, zip, lat, lng, mi, g, chain]) =>
    /* A slogan after the name ("Moo Moo's Creamery - The World's Best Ice
       Cream Shop") is the listing's claim, not a name: the page shows the name. */
    ({ n: n.split(/\s+[|•]\s+/)[0].replace(/\s+[-–—]\s+[^-–—]*\b(?:best|famous|award|rated|#1)\b.*$/i, ""), c, st, loc, reg, zip, lat, lng, mi, ...(g ? { g } : {}), chain: !!chain }));
  const g = formats.build(format, {
    v, one: K.one, who, the: generic ? noun(v) : who, mapFrom, rows, G, sc,
    map: (rows) => mapHtml(v, rows, { from: mapFrom, label: K.label || "Here", streets: sc.st || [],
      title: `Map of the ${rows.length} places to eat on this page, around ${v.n}` }),
    aka, around, appLink, month: MONTH, place, elsewhere: tryFormat ? beforeGuides : ELSEWHERE,
    compare: compareSection(v, K),
  });
  if (!tryFormat) for (const k of g.links) ELSEWHERE.add(k);
  const title = fitTitle([...g.titles.map((t) => `${t} | Savor Scout`), ...g.titles]);
  const body = `      ${crumbHtml(trail)}
      <h1>${g.h1}</h1>
${g.body}
      <hr>
      <p><a href="/near/${K.hub}">All ${esc(K.crumb.toLowerCase().replace(/^nfl/, "NFL"))}</a> &middot;
         <a href="/near/">Stadiums, airports &amp; more</a> &middot;
         ${city ? `<a href="/eat/${city.s}">${esc(city.c)}</a> &middot;` : ""}
         <a href="/">Savor Scout home</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
    description: g.desc,
    url,
    about: {
      "@type": K.schema,
      name: v.n,
      ...(aka.length ? { alternateName: aka } : {}),
      ...(v.code ? { iataCode: v.code } : {}),
      address: { "@type": "PostalAddress", addressLocality: v.c, addressRegion: v.r, addressCountry: "US" },
      geo: { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lng },
    },
    ...(g.ld ? { mainEntity: g.ld } : {}),
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
    breadcrumb: breadcrumb(trail),
  });
  return { url, title, html: render(shell, { title, desc: g.desc, url, body, ld, who: WHO }), n: G.n, r: G.r, format };
}

/* ---- write ---------------------------------------------------------------- */

const outDir = path.join(BUILD, "near");
fs.mkdirSync(outDir, { recursive: true });
const urls = [];
/* Pages in their own format get a sitemap of their own, so Search Console
   reports on them apart from the rest. */
const guideUrls = [];
const built = new Map();
/* The shared-format pages first, then the guides in revive.json order, so each
   guide knows what every page built before it lists. */
const isGuide = (v) => REVIVE.has(v.s) && !!GUIDES[v.s];
const inOrder = [...VENUES.filter((v) => !isGuide(v)), ...VENUES.filter(isGuide).sort((a, b) => REVIVE_ORDER.get(a.s) - REVIVE_ORDER.get(b.s))];
for (const v of inOrder) {
  if (TRY && !beforeGuides && isGuide(v)) beforeGuides = new Set(ELSEWHERE);
  const p = page(v);
  fs.writeFileSync(path.join(outDir, `${v.s}.html`), p.html);
  if (!p.format) noteLinks(p.html);
  (p.format ? guideUrls : urls).push({ loc: p.url, pri: "0.7", freq: "monthly" });
  built.set(v.s, p);
}
/* Parked pages in their own format, built where they can be reviewed and
   nowhere near the site. */
if (PREVIEW) {
  fs.mkdirSync(PREVIEW, { recursive: true });
  const held = POINTS.filter((v) => REVIVE.has(v.s) && isParked(`/near/${v.s}`)).sort((a, b) => REVIVE_ORDER.get(a.s) - REVIVE_ORDER.get(b.s));
  for (const v of held) fs.writeFileSync(path.join(PREVIEW, `${v.s}.html`), page(v).html);
  console.log(`${WHO}: ${held.length} parked venue guides built for review in ${PREVIEW}`);
}

if (TRY) {
  beforeGuides = beforeGuides || new Set(ELSEWHERE);
  let n = 0;
  for (const [s, tries] of Object.entries(TRY)) {
    const v = POINTS.find((o) => o.s === s);
    if (!v || !GUIDES[s]) continue;
    for (const f of tries) {
      tryFormat = f;
      const dir = path.join(process.env.FORMAT_TRY_OUT, f);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${s}.html`), page(v).html);
      n++;
    }
  }
  tryFormat = null;
  console.log(`${WHO}: ${n} guides built in other formats in ${process.env.FORMAT_TRY_OUT}`);
}

const card = (v) => {
  const p = built.get(v.s);
  return `<li class="card"><a href="/near/${v.s}">${esc(v.n)}</a>` +
    `<span class="meta">${esc(v.c)}, ${esc(v.r)} · ${fmt(p.n)} ${p.n === 1 ? "place" : "places"} within ${milesWord(p.r)}</span></li>`;
};
const byPlace = (a, b) => (STATES[a.r] || a.r).localeCompare(STATES[b.r] || b.r) || a.c.localeCompare(b.c) || a.n.localeCompare(b.n);

/* One hub per kind, venues grouped by state. */
for (const k of ORDER) {
  const K = KINDS[k];
  const vs = VENUES.filter((v) => v.k === k).sort(byPlace);
  const url = `${ORIGIN}/near/${K.hub}`;
  const trail = [HOME, HUB, { name: K.crumb, url }];
  const title = `${K.hubTitle} | Savor Scout`;
  const desc = K.hubDesc(vs.length);
  const states = [...new Set(vs.map((v) => v.r))];
  const body = `      ${crumbHtml(trail)}
      <h1>${esc(K.hubTitle.replace(/^Restaurants Near/, "Restaurants near"))}</h1>
      <p class="lede">${esc(K.hubIntro(vs.length))} Listings are from open map data, with addresses and straight-line distances.</p>
${states.map((st) => `
      <h2>${esc(STATES[st] || st)}</h2>
      <ul class="cards">
        ${vs.filter((v) => v.r === st).map(card).join("\n        ")}
      </ul>`).join("")}
      <hr>
      <p>${ORDER.filter((o) => o !== k).map((o) => `<a href="/near/${KINDS[o].hub}">${esc(KINDS[o].hubTitle.replace(/^Restaurants Near /, "Near "))}</a>`).join(" &middot; ")} &middot;
         <a href="/near/">All venues</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: title,
    description: desc,
    url,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: vs.length,
      itemListElement: vs.map((v, i) => ({ "@type": "ListItem", position: i + 1, url: `${ORIGIN}/near/${v.s}`, name: `Restaurants near ${v.n}` })),
    },
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
    breadcrumb: breadcrumb(trail),
  });
  fs.writeFileSync(path.join(outDir, `${K.hub}.html`), render(shell, { title, desc, url, body, ld, who: WHO }));
  urls.push({ loc: url, pri: "0.6", freq: "monthly" });
}

/* The hub of hubs: every venue, by kind. */
{
  const url = `${ORIGIN}/near/`;
  const trail = [HOME, HUB];
  const title = "Restaurants Near Stadiums, Theme Parks, Airports and More";
  const desc = `Places to eat near ${fmt(VENUES.length)} US stadiums, theme parks, landmarks, airports, arenas, malls, zoos, ` +
    "museums and more, closest first, with addresses and distances.";
  const body = `      ${crumbHtml(trail)}
      <h1>Restaurants near stadiums, theme parks, airports and more</h1>
      <p class="lede">
        Going to a game, a race, a concert, a theme park, a museum, the fair or the mall, skiing, seeing the sights, catching a flight or a cruise, or visiting someone in hospital: each page below lists the places to
        eat around one venue, closest first, with addresses and straight-line distances. ${fmt(VENUES.length)} venues
        across the US, from open map data. No ratings or hours, because the data has none; the lists say what is there.
      </p>
${ORDER.map((k) => {
    const K = KINDS[k];
    const vs = VENUES.filter((v) => v.k === k).sort(byPlace);
    /* Where the kind has its own hub, the six with the most places to eat
       around them and a link to the rest; where that hub is parked
       (data/parked.json), all of them, so none is left without a way in. */
    const hubLive = !isParked(`/near/${K.hub}`);
    const most = hubLive ? vs.slice().sort((a, b) => built.get(b.s).n - built.get(a.s).n).slice(0, 6) : vs;
    return `
      <h2>${esc(K.hubTitle.replace(/^Restaurants Near/, "Near"))}</h2>
      <p>${esc(K.hubIntro(vs.length))}${hubLive && most.length < vs.length ? ` The ${most.length} with the most places to eat around them; <a href="/near/${K.hub}">all ${vs.length}, by state</a>.` : ""}</p>
      <ul class="cards">
        ${most.map(card).join("\n        ")}
      </ul>`;
  }).join("")}
      <hr>
      <p><a href="/campus/">Restaurants near campus</a> &middot; <a href="/eat/">Cities</a> &middot;
         <a href="/food/">Food guides</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: title,
    description: desc,
    url,
    hasPart: ORDER.map((k) => ({ "@type": "CollectionPage", name: KINDS[k].hubTitle, url: `${ORIGIN}/near/${KINDS[k].hub}` })),
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
    breadcrumb: breadcrumb(trail),
  });
  fs.writeFileSync(path.join(outDir, "index.html"), render(shell, { title, desc, url, body, ld, who: WHO }));
  urls.push({ loc: url, pri: "0.7", freq: "monthly" });
}

emit("near", urls);
emit("venue-guides", guideUrls);
console.log(`${WHO}: ${VENUES.length} venue pages and ${ORDER.length + 1} hubs`);
