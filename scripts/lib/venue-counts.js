/* One count every live venue page has on the same footing: places to eat
 * within a mile (3 miles for airports).
 *
 * A guide (data/revive.json) has it as its own band at that distance
 * (data/venue-guides.json), the number its page shows. Any other venue page
 * has it as its scene count (data/near-places.json) where that count was taken
 * at the same distance, which is most of them; the two agree wherever both
 * exist. A venue counted over another radius has no number here and is left
 * out of anything ranked by it, rather than compared on a different footing.
 *
 * Used by the guides' "how it compares" section (make-near-pages.js) and by
 * the campus pages' list of venues near campus (make-campus-pages.js).
 */
const fs = require("fs");
const path = require("path");
const { isParked } = require("./page");

const DATA = path.join(__dirname, "..", "data");
const read = (f, or) => (fs.existsSync(path.join(DATA, f)) ? JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")) : or);

const POINTS = read("near-points.json", []);
const GUIDES = read("venue-guides.json", { pages: {} }).pages;
const SCENES = read("near-places.json", { pages: {} }).pages;
const REVIVE = new Set(read("revive.json", { pages: [] }).pages.map((p) => p.s));

/* Venue pages that are on the site: every point but the parked ones. */
const LIVE_VENUES = POINTS.filter((v) => !isParked(`/near/${v.s}`));

/* The distance a kind is counted at: airports at 3 miles, the radius nearly
   all of them were measured over; everything else at a mile. */
const RADIUS = { airport: 3 };
const radiusOf = (k) => RADIUS[k] || 1;

const COUNT = new Map();
for (const v of LIVE_VENUES) {
  const r = radiusOf(v.k);
  const G = REVIVE.has(v.s) ? GUIDES[v.s] : null;
  const sc = (SCENES[v.s] || {}).sc;
  const band = G && G.bands ? G.bands[r.toFixed(1)] : undefined;
  const n = typeof band === "number" ? band : sc && sc.r === r ? sc.n : null;
  if (typeof n === "number") COUNT.set(v.s, n);
}

/* Places to eat within radiusOf(kind) of a live venue, or null where there is
   no count at that distance for it. */
const countFor = (v) => (COUNT.has(v.s) ? COUNT.get(v.s) : null);

/* What each kind of venue is called in a list ("College stadium"). */
const VENUE_LABEL = { stadium: "NFL stadium", ballpark: "Ballpark", arena: "Arena", airport: "Airport", hospital: "Hospital",
  themepark: "Theme park", convention: "Convention center", attraction: "Landmark", zoo: "Zoo", aquarium: "Aquarium",
  mall: "Mall", museum: "Museum", natpark: "Park or monument", station: "Train station", cruiseport: "Cruise port",
  college: "College stadium", concert: "Concert venue or theater", casino: "Casino resort", racetrack: "Race track",
  collegearena: "College arena", ski: "Ski resort", fairground: "Fairgrounds", soccer: "Soccer stadium",
  minorballpark: "Minor league ballpark", springtraining: "Spring training ballpark",
  hockeyarena: "Minor league hockey arena", garden: "Botanical garden" };

/* Great-circle miles, the same formula make-near-pages.js uses, so a campus
   page and a venue page give the same distance for each other. */
function milesBetween(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

module.exports = { LIVE_VENUES, countFor, radiusOf, VENUE_LABEL, milesBetween };
