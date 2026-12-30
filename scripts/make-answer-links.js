/* Settles which page's answer links to which (lib/answers.js), over the whole site at once.
 *
 * Run with:  node scripts/make-answer-links.js     (after a build, before committing; then build again)
 * Writes scripts/data/answer-links.json, which is committed and read at build time, like lastmod.json.
 *
 * A page has a section for bars, breakfast or Thai food only where its own places fill one, so the build is read for which sections
 * exist. Two pages can be matched on a thing when both have it. The worth of a link from page i to page j on thing k is
 *
 *     how often j's kind of page is asked for k
 *   x how many of j's places for k are not on i's list already      (from the page-by-place matrix of k)
 *   x how near j is
 *
 * and links are dealt in rounds, the worthiest first: in the first no section gets more than one, in the second no more than two, and
 * so on until the pages have no room. So a famous stadium does not end up with every link and the college beside it with none.
 */
const fs = require("fs");
const path = require("path");
const { isParked, isNoindexed } = require("./lib/page");
const C = require("./lib/compose"), L = require("./lib/longtail"), M = require("./lib/modules"), A = require("./lib/archetypes"), R = require("./lib/around"), NICHE = require("./lib/niche"), SAID = require("./lib/says"), STATES = require("./data/states");
const { ANSWER, idOf } = require("./lib/answers");
const { CAMPUS } = require("./lib/campus-archetypes");
const { LIVE_CAMPUSES, miles } = require("./lib/neighbours");
const { LIVE_VENUES } = require("./lib/venue-counts");
const { LIVE_CITIES, STATS } = require("./lib/city-ranks");

const BUILD = path.join(__dirname, "..", "build"), OUT = path.join(__dirname, "data", "answer-links.json");
const KEYS = Object.keys(ANSWER), BY_ID = new Map(KEYS.map((k) => [idOf(k), k]));
const live = (key) => !isParked(`/${key}`) && !isNoindexed(`/${key}`);
const round1 = (d) => Math.round(d * 10) / 10;
const town = (c, r) => `${c}|${r}`.toLowerCase().replace(/[^a-z|]/g, "");

/* ---- every page: where it is, which sections it has, and the places in each -------- */
function sectionsOf(key) {
  const file = path.join(BUILD, `${key}.html`), have = new Set();
  if (!fs.existsSync(file)) return have;
  for (const m of fs.readFileSync(file, "utf8").matchAll(/\sid="([a-z0-9-]+)"/g)) if (BY_ID.has(m[1])) have.add(BY_ID.get(m[1]));
  return have;
}
const within = (x) => ({ "a 20-minute walk": "20w", "a 10-minute drive": "10d", "a 15-minute drive": "15d", "a 20-minute drive": "20d" }[x.base]);
function placesFor(x, k) {
  const ps = L.FOOD[k] ? L.foodPlaces(x, k) : k === "bar" ? L.barPlaces(x) : k === "best" ? L.bestPlaces(x) : k === "brunch" || k === "patio" ? SAID.places(x, k[0]) : L.NEED[k] && L.NEED[k].q ? M.find(x, { ...L.NEED[k].q, n: 90 }) : [];
  return new Set(ps.map((p) => p.i));
}
const any = Object.values(CAMPUS)[0], pages = [];
const NAME_COUNT = LIVE_CAMPUSES.reduce((m, c) => m.set(c.n, (m.get(c.n) || 0) + 1), new Map());
function add(key, x, label, more) {
  if (!x || !live(key)) return;
  const have = sectionsOf(key), sets = {};
  for (const k of new Set([...have, ...Object.keys(more || {})])) sets[k] = placesFor(x, k);
  pages.push({ key, x, label, have, sets, food: more || {}, lat: x.lat, lng: x.lng, town: town(x.town, x.st), count: (k) => (k === "bar" ? L.barCount(x) : ((x.A.nd || {})[k] || [0])[0]), base: within(x) });
}
for (const v of LIVE_VENUES) { const x = C.venueX(v, A.NEAR[A.archetypeOf(v, R.AROUND.pages[`near/${v.s}`])], { states: STATES }); add(`near/${v.s}`, x, x && L.named(x)); }
for (const c of LIVE_CAMPUSES) {
  const x = C.campusX(c, any, { states: STATES, shared: NAME_COUNT.get(c.n) > 1 }), own = NICHE.pagesFor(c);
  add(`campus/${c.s}`, x, x && L.named(x), Object.fromEntries(Object.entries(own).filter(([, href]) => live(href.slice(1)))));
}
const cities = LIVE_CITIES.filter((c) => live(`eat/${c.s}`) && STATS[c.s]).map((c) => ({ key: `eat/${c.s}`, label: c.c, have: sectionsOf(`eat/${c.s}`), lat: c.lat, lng: c.lng, town: town(c.c, c.r), x: { city: c }, count: (k) => (k === "bar" ? L.barCount({ city: c }) : ((STATS[c.s].nd || {})[k] || [0])[0]) }));

/* ---- who is near whom ---------------------------------------------------------------- */
const cell = (o) => `${Math.floor(o.lat * 4)},${Math.floor(o.lng * 4)}`, GRID = new Map();
for (const p of pages) { const c = cell(p); if (!GRID.has(c)) GRID.set(c, []); GRID.get(c).push(p); }
function around(o, r) {
  const a = Math.floor(o.lat * 4), b = Math.floor(o.lng * 4), out = [];
  for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) for (const p of GRID.get(`${a + i},${b + j}`) || []) { if (p === o) continue; const d = miles(o, p); if (d <= r) out.push([p, d]); }
  return out;
}

/* ---- the worth of each possible link, then the links ------------------------------------ */
const inTo = new Map(), LINKS = {}, used = new Map();
const target = (j, k) => ((j.food || {})[k] ? `${j.key}|${j.food[k].split("/").pop()}` : j.key);
const often = (x, k) => Math.min(1, Math.sqrt(L.asked(x, k) / 12));
function deal(all, most, room, row) {
  all.sort((a, b) => b.v - a.v);
  for (let r = 1; r <= most; r++) for (const c of all) {
    const t = `${target(c.j, c.k)}#${c.k}`, n = inTo.get(t) || 0, u = used.get(c.i) || used.set(c.i, { all: 0, k: {}, to: {} }).get(c.i);
    if (c.done || n >= r || !room(c, u)) continue;
    c.done = true; inTo.set(t, n + 1);
    u.all++; u.k[c.k] = (u.k[c.k] || 0) + 1; u.to[c.j.key] = (u.to[c.j.key] || 0) + 1;
    const own = (LINKS[c.i.key] = LINKS[c.i.key] || {});
    (own[c.k] = own[c.k] || []).push(row(c));
  }
  used.clear();
}

/* 1. Venue and campus pages, to one another: four links at most, one to a section and one to a page. */
const next = [];
for (const i of pages) {
  const r = i.x.car ? 7 : 3;
  for (const [j, d] of around(i, r)) for (const k of i.have) {
    if (!j.sets[k]) continue;
    let fresh = 0;
    for (const p of j.sets[k]) if (!i.sets[k].has(p)) fresh++;
    if (fresh >= 3) next.push({ i, j, k, d, v: often(j.x, k) * Math.sqrt(Math.min(1, fresh / 6)) * Math.exp(-d / r) * (j.sets[k].size > i.sets[k].size ? 1 : 0.75) });
  }
}
const counted = (k) => !!L.FOOD[k] || k === "bar";
deal(next, 5, (c, u) => u.all < 4 && !u.k[c.k] && !u.to[c.j.key], (c) => [target(c.j, c.k), round1(c.d), counted(c.k) && c.j.count(c.k) >= 4 ? c.j.count(c.k) : 0, c.j.base]);

/* 2. Each of them to its own city, or the nearest one with a page: two at most. */
const BY_TOWN = new Map(cities.map((c) => [c.town, c])), up = [];
for (const i of pages) {
  const own = BY_TOWN.get(i.town), near = own || cities.map((c) => [c, miles(c, i)]).filter((o) => o[1] <= 10).sort((a, b) => a[1] - b[1]).map((o) => o[0])[0];
  if (near) for (const k of i.have) if (near.have.has(k)) up.push({ i, j: near, k, own: !!own, v: often(near.x, k) });
}
deal(up, 60, (c, u) => u.all < 2 && !u.k[c.k], (c) => [c.j.key, c.own ? 0 : 1, counted(c.k) ? c.j.count(c.k) : 0]);

/* 3. Each city's sections, to the pages in and around it with the most of the same: three to a section. */
const down = [];
for (const i of cities) for (const [j, d] of around(i, 10)) for (const k of i.have) {
  if (!j.sets[k] || j.sets[k].size < 3) continue;
  down.push({ i, j, k, d, v: often(j.x, k) * Math.exp(-d / 6) * Math.sqrt(Math.min(1, (counted(k) ? j.count(k) : j.sets[k].size) / 10)) });
}
deal(down, 12, (c, u) => u.all < 15 && !(u.k[c.k] >= 3) && !(u.to[c.j.key] >= 2), (c) => [target(c.j, c.k)]);

/* ---- the file ------------------------------------------------------------------------------ */
const label = new Map([...pages, ...cities].map((p) => [p.key, p.label])), named = new Set();
for (const o of Object.values(LINKS)) for (const rows of Object.values(o)) for (const [t] of rows) named.add(t.split("|")[0]);
const lines = (o) => `{\n${Object.keys(o).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(o[k])}`).join(",\n")}\n }`;
fs.writeFileSync(OUT, `{\n "note": "Which answer links to which: made by scripts/make-answer-links.js, read by scripts/lib/answers.js. [page, miles, how many, within] by section.",\n "pages": ${lines(Object.fromEntries([...named].map((k) => [k, label.get(k)])))},\n "links": ${lines(LINKS)}\n}\n`);

const rows = Object.values(LINKS).flatMap((o) => Object.values(o).flat()), got = new Set(rows.map((r) => r[0].split("|")[0])), per = [...inTo.values()].sort((a, b) => a - b);
console.log(`make-answer-links: ${rows.length.toLocaleString("en-US")} links from ${Object.keys(LINKS).length.toLocaleString("en-US")} pages to ${inTo.size.toLocaleString("en-US")} sections on ${got.size.toLocaleString("en-US")} pages; the middle section gets ${per[per.length >> 1]}, the most ${per[per.length - 1]}`);
