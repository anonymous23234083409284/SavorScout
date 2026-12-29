/* Which place pages search engines are asked to keep out, and which new ones
 * are not built at all. Run after travel-times.py:
 *
 *   node scripts/places/gate.js
 *
 * A page earns its place in search with 15 or more places confirmed open within
 * the group its facts describe (a 20-minute walk, or a 10- to 20-minute drive
 * where few walk), or, for a city, anywhere in it. One with fewer still builds and keeps its address and its
 * links, but data/noindex.json gives it a "noindex, follow" tag and the
 * sitemaps leave it out. It comes back by itself on the next run once it has
 * enough. A page already earning impressions (data/priority-pages.json) is held
 * to 8, since visitors have shown it is wanted.
 *
 * A venue added in December 2026 or later ("new": 1 in near-points.json) that
 * does not reach 15 is taken out of near-points.json: it has no address to keep.
 */
const fs = require("fs");
const path = require("path");

const D = path.join(__dirname, "..", "data");
const read = (f) => JSON.parse(fs.readFileSync(path.join(D, f), "utf8"));
const A = read("around.json").pages;
const parked = new Set([...read("parked.json").pages, ...Object.keys(read("merged.json").pages)]);
const wanted = new Set(read("priority-pages.json").pages.map((p) => p.url));
const POINTS = read("near-points.json");
const ENOUGH = 15, WANTED = 8;

/* A city page is about the whole city (data/city-stats.json), not the drive around its center. */
const CITY = read("city-stats.json").cities;
const n = (key) => (key.startsWith("eat/") ? (CITY[key.slice(4)] || { n: 0 }).n : A[key] ? A[key].n : 0);
const drop = POINTS.filter((v) => v.new && n(`near/${v.s}`) < ENOUGH);
if (drop.length) {
  const out = new Set(drop.map((v) => v.s));
  const kept = POINTS.filter((v) => !out.has(v.s));
  fs.writeFileSync(path.join(D, "near-points.json"), `[\n${kept.map((v) => JSON.stringify(v)).join(",\n")}\n]\n`);
  console.log(`gate: ${drop.length} new venues have fewer than ${ENOUGH} confirmed places and are not built: ${drop.map((v) => `${v.s} (${n(`near/${v.s}`)})`).join(", ")}`);
}
const gone = new Set(drop.map((v) => `near/${v.s}`));

const pages = [];
const why = { campus: 0, near: 0, eat: 0 };
const venues = new Set(POINTS.map((v) => `near/${v.s}`));
const keys = new Set([...Object.keys(A), ...venues]);
for (const key of keys) {
  if (gone.has(key) || parked.has(`/${key}`)) continue;
  if (key.startsWith("near/") && !venues.has(key)) continue;
  if (n(key) >= (wanted.has(`/${key}`) ? WANTED : ENOUGH)) continue;
  pages.push(`/${key}`);
  why[key.split("/")[0]]++;
}
fs.writeFileSync(path.join(D, "noindex.json"), `${JSON.stringify({
  why: "Pages that stay on the site but out of search until they have more to offer: each has fewer than 15 places confirmed open (8 for a page that already earns impressions) in the walk or drive its facts describe, or in the whole city for a city page. Each gets a noindex, follow robots tag and is left out of the sitemaps. Written by scripts/places/gate.js; do not edit by hand.",
  source: read("around.json").source,
  made: new Date().toISOString().slice(0, 10),
  pages: pages.sort(),
}, null, 1)}\n`);
console.log(`gate: ${pages.length} pages kept out of search: ${why.campus} campuses, ${why.near} venues, ${why.eat} cities`);
