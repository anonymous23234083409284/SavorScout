/* Which campuses are near which, and in one system together.
 *
 * Every campus page links to its neighbours, so no campus is reachable only
 * from its state's list: the six nearest within 60 miles, the campuses that
 * would otherwise be in nobody's six (REMOTE and ALSO below), and the others
 * in its system. City pages take their campuses from here too.
 */
const { isParked, placeCard } = require("./page");
const { CAMPUSES } = require("./campuses");
const { AROUND } = require("./around");

const LIVE_CAMPUSES = CAMPUSES.filter((c) => !isParked(`/campus/${c.s}`));
const BY_SLUG = new Map(LIVE_CAMPUSES.map((c) => [c.s, c]));

function miles(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* "University of California-Davis" and "University of California-Irvine" are
   one system; so are the CUNY and SUNY colleges and "The University of Texas
   at ...". Null for a school that is not obviously part of one. */
function systemOf(survey) {
  const name = survey.replace(/\bA & ([MT])\b/g, "A&$1");
  if (/\bCUNY\b/.test(name)) return "CUNY";
  if (/\bSUNY\b|State University of New York/.test(name)) return "SUNY";
  let m = /^(The University of [A-Z][A-Za-z .&]+?) at [A-Z]/.exec(name) || /^(University of [A-Z][A-Za-z .&]+?) at [A-Z]/.exec(name)
    || /^([A-Z][A-Za-z ]+? University) at [A-Z]/.exec(name);
  if (m) return m[1].replace(/^The /, "");
  m = /^(.+?(?:University|College|System)(?: of [A-Z][A-Za-z .&]+)?)-[A-Z]/.exec(name);
  return m ? m[1].replace(/^The /, "").replace(/ Inc$/, "") : null;
}
const BY_SYSTEM = new Map();
for (const c of LIVE_CAMPUSES) {
  const s = systemOf(c.ipeds || c.n);
  if (s) BY_SYSTEM.set(s, [...(BY_SYSTEM.get(s) || []), c]);
}

function nearest(from, k, maxMiles, skip) {
  return LIVE_CAMPUSES.filter((o) => o.s !== skip && Math.abs(o.lat - from.lat) < maxMiles / 60)
    .map((o) => ({ c: o, d: Math.round(miles(from, o) * 10) / 10 })).filter((x) => x.d <= maxMiles)
    .sort((a, b) => a.d - b.d).slice(0, k);
}

/* A campus with none within 60 miles links to its three nearest whatever the
   distance, and is on their pages; one with neighbours that is in none of
   their six is on the page of the campus nearest to it. */
const EXTRA = new Map();
const give = (to, c, d) => EXTRA.set(to, [...(EXTRA.get(to) || []), { c, d }]);
const REMOTE = new Set(LIVE_CAMPUSES.filter((c) => !nearest(c, 1, 60, c.s).length).map((c) => c.s));
{
  const listed = new Set();
  for (const c of LIVE_CAMPUSES) nearest(c, 6, 60, c.s).forEach((x) => listed.add(x.c.s));
  for (const c of LIVE_CAMPUSES) {
    if (REMOTE.has(c.s)) nearest(c, 3, 600, c.s).forEach((x) => give(x.c.s, c, x.d));
    else if (!listed.has(c.s)) { const x = nearest(c, 1, 60, c.s)[0]; give(x.c.s, c, x.d); }
  }
}

/* { near: [{ c, d }], sisters: [campus], system }: nearest first, no repeats. */
function neighboursOf(c) {
  const near = [...nearest(c, 6, 60, c.s), ...(REMOTE.has(c.s) ? nearest(c, 3, 600, c.s) : []), ...(EXTRA.get(c.s) || [])]
    .filter((x, i, all) => all.findIndex((y) => y.c.s === x.c.s) === i).sort((a, b) => a.d - b.d);
  const system = systemOf(c.ipeds || c.n);
  const sisters = system ? BY_SYSTEM.get(system).filter((o) => o.s !== c.s && !near.some((x) => x.c.s === o.s)).slice(0, 6) : [];
  return { near, sisters, system };
}

/* "36 open within a 10-minute walk", from that campus's own page. */
function walkWords(slug) {
  const a = AROUND.pages[`campus/${slug}`];
  if (!a) return "";
  const f = (n) => n.toLocaleString("en-US");
  return a.w[1] >= 3 || a.how === "w20" ? `${f(a.w[1])} open within a 10-minute walk` : a.d[1] ? `${f(a.d[1])} open within a 10-minute drive` : "";
}
const campusesNear = (place, k = 8, maxMiles = 20) => nearest(place, k, maxMiles, null);

/* A region with a page of its own (make-region-pages.js), for the pages in it or beside it: the nearest of its towns, and how far that is. */
const REGIONS = require("../data/regions.json").filter((g) => !isParked(`/eat/${g.s}`));
const regionCards = (o, r) => REGIONS.filter((g) => g.r === o.r).map((g) => { const [d, a] = g.areas.map((t) => [miles(o, t), t]).sort((p, q) => p[0] - q[0])[0]; return { g, a, d }; }).filter((t) => t.d <= r)
  .map(({ g, a, d }) => placeCard(`/eat/${g.s}`, `${g.n}, ${g.r}`, `${g.areas.length} towns, one by one · ${a.n} is ${d < 1.5 ? "a mile" : `${Math.round(d)} miles`} away`, "Restaurants in"));

module.exports = { LIVE_CAMPUSES, BY_SLUG, regionCards, miles, systemOf, neighboursOf, campusesNear, walkWords };
