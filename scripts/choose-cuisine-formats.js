/* Gives each campus x cuisine page (/campus/<school>/<food>) one of the
 * formats in lib/cuisine-formats.js, and writes data/cuisine-formats.json.
 *
 *   node scripts/choose-cuisine-formats.js           keep existing choices, fill in new pages
 *   node scripts/choose-cuisine-formats.js --reset   choose again for every page
 *
 * The build reads the file, so a page keeps its format from one build to the
 * next. A choice is only made among the formats the page's own data can carry
 * (each format's fit()), and it spreads them out:
 *   - no two pages for the same campus share a format;
 *   - the same food at campuses within 25 miles avoids sharing one, and
 *     campuses within 10 miles avoid sharing one for any food;
 *   - formats are used about evenly across the whole set.
 * Pages in data/cuisine-keep.json are skipped: they keep the original page.
 */
const fs = require("fs");
const path = require("path");
const NICHE = require("./lib/niche");
const CF = require("./lib/cuisine-formats");
const STATES = require("./data/states");
const { sceneFor } = require("./lib/scene");
const { sourceNote } = require("./lib/nearby");

const FILE = path.join(__dirname, "data", "cuisine-formats.json");
const reset = process.argv.includes("--reset");
const old = !reset && fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")).pages : {};
const { ORIGIN } = require("./lib/page");
const deps = { ORIGIN, STATES, sceneFor, sourceNote };

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const pages = NICHE.PAGES.filter((p) => !CF.KEEP.has(`/campus/${p.campus}/${p.food}`)).map((p) => {
  const x = CF.ctxOf(p, deps);
  const fits = CF.FORMATS.filter((f) => { try { return !!CF.F[f].fit(x); } catch (e) { return false; } });
  return { p, key: `${p.campus}/${p.food}`, c: x.c, fits };
});

/* Neighbours: the same food within 25 miles, any food within 10. */
const near = new Map(pages.map((e) => [e.key, { same: [], any: [] }]));
for (let i = 0; i < pages.length; i++) {
  for (let j = i + 1; j < pages.length; j++) {
    const a = pages[i], b = pages[j];
    if (a.p.campus === b.p.campus) continue;
    const d = NICHE.milesBetween(a.c, b.c);
    if (d <= 25 && a.p.food === b.p.food) { near.get(a.key).same.push(b.key); near.get(b.key).same.push(a.key); }
    if (d <= 10) { near.get(a.key).any.push(b.key); near.get(b.key).any.push(a.key); }
  }
}

const chosen = new Map();
const usage = new Map(CF.FORMATS.map((f) => [f, 0]));
const byCampus = new Map();
const take = (e, f) => {
  chosen.set(e.key, f);
  usage.set(f, usage.get(f) + 1);
  if (!byCampus.has(e.p.campus)) byCampus.set(e.p.campus, new Set());
  byCampus.get(e.p.campus).add(f);
};

/* Earlier choices stay, while the page's data still fits them. */
for (const e of pages) if (old[e.key] && e.fits.includes(old[e.key])) take(e, old[e.key]);

/* The rest, the pages with the fewest fitting formats first. */
const todo = pages.filter((e) => !chosen.has(e.key))
  .sort((a, b) => a.fits.length - b.fits.length || hash(a.key) - hash(b.key));
let none = 0;
for (const e of todo) {
  if (!e.fits.length) { none++; continue; }
  const mine = byCampus.get(e.p.campus) || new Set();
  const nb = near.get(e.key);
  const cost = (f) => (mine.has(f) ? 1000 : 0) +
    200 * nb.same.filter((k) => chosen.get(k) === f).length +
    20 * nb.any.filter((k) => chosen.get(k) === f).length +
    usage.get(f) + (hash(`${e.key}#${f}`) % 1000) / 1000;
  take(e, e.fits.reduce((a, f) => (cost(f) < cost(a) ? f : a)));
}

const counts = Object.fromEntries([...usage].sort((a, b) => b[1] - a[1]));
const out = {
  about: "The format each campus x cuisine page is built in (scripts/lib/cuisine-formats.js), chosen by scripts/choose-cuisine-formats.js. " +
    "Pages missing here, or listed in cuisine-keep.json, are built as the original page in scripts/lib/niche.js.",
  made: new Date().toISOString().slice(0, 10),
  formats: counts,
  pages: Object.fromEntries([...chosen].sort((a, b) => a[0].localeCompare(b[0]))),
};
fs.writeFileSync(FILE, JSON.stringify(out, null, 1) + "\n");

/* A summary: how evenly the formats are spread and how often neighbours clash. */
let campusClash = 0, sameClash = 0;
for (const e of pages) {
  const f = chosen.get(e.key);
  if (!f) continue;
  sameClash += near.get(e.key).same.filter((k) => chosen.get(k) === f).length;
}
for (const [campus, fs_] of byCampus) {
  const n = pages.filter((e) => e.p.campus === campus && chosen.has(e.key)).length;
  if (fs_.size < n) campusClash++;
}
console.log(`${chosen.size} pages given a format (${none} fit none; ${CF.KEEP.size} kept as they are)`);
console.log("per format:", Object.entries(counts).map(([f, n]) => `${f} ${n}`).join(", "));
console.log(`campuses with a repeated format: ${campusClash}; same food within 25 miles in the same format: ${sameClash / 2} pairs`);
