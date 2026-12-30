/* One count every live venue page has, on the same footing as others of its
 * kind: open places within a 10-minute walk, or, for the kinds nobody walks
 * out of (an airport, a ski resort, a highway exit), within a 10-minute drive.
 * Both come from data/around.json, timed over real streets.
 *
 * Used where venues are compared or listed: the venue pages and hubs
 * (make-near-pages.js) and a campus's list of venues nearby
 * (make-campus-pages.js).
 */
const fs = require("fs");
const path = require("path");
const { isParked } = require("./page");
const { AROUND } = require("./around");
const { KINDS } = require("./kinds");

const CALLED = require("../data/venue-everyday-names");
const POINTS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "near-points.json"), "utf8")).map((v) => {
  const { as, ...e } = CALLED[v.s] || {};
  return CALLED[v.s] ? { ...v, ...e, ...(as ? { aka: [...new Set([...(v.aka || []), ...as])] } : {}) } : v;
});
/* Venue pages that are on the site: every point but the parked ones. */
const LIVE_VENUES = POINTS.filter((v) => !isParked(`/near/${v.s}`));

const DRIVE = new Set(["airport", "themepark", "natpark", "racetrack", "trail", "exit", "ev", "border", "outlet", "youth", "ski", "amph", "fairground", "marina"]);
const metricWords = (k) => (DRIVE.has(k) ? "within a 10-minute drive" : "within a 10-minute walk");
/* Null where the page has no list. */
function metric(v) {
  const a = AROUND.pages[`near/${v.s}`];
  return a ? (DRIVE.has(v.k) ? a.d[1] : a.w[1]) : null;
}

/* What each kind of venue is called in a list ("College stadium"). */
const VENUE_LABEL = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label]));

/* Great-circle miles, so a campus page and a venue page give the same distance
   for each other. */
function milesBetween(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

module.exports = { LIVE_VENUES, metric, metricWords, VENUE_LABEL, milesBetween };
