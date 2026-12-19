/* Campus cards: the shareable image every campus page offers.
 *
 * Each card is drawn in the visitor's browser (scripts/card/card.js) from a
 * small JSON file: the campus name, how many places to eat are within a
 * 10-minute walk (half a mile), its national rank among the campuses in the
 * open dataset, the closest spot for a few common cravings, and the dot art:
 * every place to eat within 1.5 miles, so no two campuses look alike.
 *
 * WRITES
 *   build/card/d/<slug>.json   one per campus
 *   build/card/card.js         the drawing code (share card on campus pages)
 *   build/card/frame.html      the embeddable card; /embed/card/<slug> serves it
 *
 * Runs after make-dataset (ranks) and make-embed (closest places).
 */
const fs = require("fs");
const path = require("path");
const { BUILD } = require("./lib/page");
const { CAMPUSES } = require("./lib/campuses");

const WHO = "make-cards";
const ART = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "campus-art.json"), "utf8")).pages;

function csv(text) {
  const rows = [];
  for (const line of text.trim().split("\n")) {
    const out = []; let cur = "", q = false;
    for (const ch of line) {
      if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur); rows.push(out);
  }
  return rows;
}
const rows = csv(fs.readFileSync(path.join(BUILD, "data", "campuses.csv"), "utf8"));
const head = rows.shift();
const col = (n) => head.indexOf(n);
const iRank = col("rank"), iHalf = col("places_half_mile"), iUrl = col("savorscout_url"), iSt = col("state");
const N = rows.length;
const halfs = rows.map((r) => +r[iHalf]);
const RANK = {};
const byState = {};
for (const r of rows) (byState[r[iSt]] = byState[r[iSt]] || []).push(+r[iHalf]);
const STATE_OF = {};
for (const r of rows) {
  const slug = r[iUrl].split("/campus/")[1];
  const h = +r[iHalf];
  RANK[slug] = { rank: +r[iRank], below: Math.floor((100 * halfs.filter((x) => x < h).length) / N) };
  const sh = byState[r[iSt]];
  STATE_OF[slug] = { st: r[iSt], stateRank: 1 + sh.filter((x) => x > h).length, stateN: sh.length };
}

/* The closest spot for each craving, by label first, then by name. */
const CRAVE = [
  ["Coffee", /coffee|caf[eé]|espresso|starbucks|dunkin|bakery|bagel/i],
  ["Pizza", /pizz/i],
  ["Tacos", /taco|mexican|burrito|chipotle|taqueria/i],
  ["Burgers", /burger|mcdonald|wendy|five guys|whataburger|culver/i],
  ["Sushi", /sushi|japanese|ramen/i],
  ["Wings", /wing/i],
  ["Subs", /sandwich|subway|\bsubs?\b|jimmy john|jersey mike|deli/i],
  ["Boba", /boba|bubble tea|\btea\b/i],
  ["Chinese", /chinese|panda express|dumpling/i],
  ["Thai", /thai/i],
];
function cravings(p) {
  const got = [];
  for (const [name, re] of CRAVE) {
    const hit = p.find(([n, label]) => re.test(label || "") || re.test(n));
    if (hit) got.push([name, Math.max(1, Math.round(hit[5] * 20)), hit[0], hit[5]]);
  }
  return got.sort((a, b) => a[3] - b[3]).slice(0, 4).map(([a, b, c]) => [a, b, c]);
}

const CF = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "campus-facts.json"), "utf8")).pages;
const FACTS = require("./lib/card-facts").build(CF);

/* Scout Facts: one numbered food trivia per slide. A slide about a food type
   gets trivia about that food; otherwise it is drawn from the foods this
   campus actually has within a mile, plus the facts that fit anywhere. The
   pick is fixed per campus (hashed from its slug) and never repeats on one card. */
const TRIVIA = require("./data/food-trivia");
const BY_TAG = {};
for (const [num, tags, text] of TRIVIA) for (const tg of tags) (BY_TAG[tg] = BY_TAG[tg] || []).push([num, text]);
function hash(str) { let h = 2166136261; for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619); } return h >>> 0; }
function triviaFor(slug, facts) {
  const kinds = Object.keys((CF[slug] || {}).k || {});
  const near = new Map();
  for (const tg of [...kinds, "*"]) for (const t of BY_TAG[tg] || []) near.set(t[0], t);
  const used = new Set(), out = [];
  for (let k = 0; k < Math.max(1, facts.length); k++) {
    const l = facts[k] && facts[k].l;
    let pool = (BY_TAG[l] || []).filter((t) => !used.has(t[0]));
    if (!pool.length) pool = [...near.values()].filter((t) => !used.has(t[0]));
    const pick = pool[hash(`${slug}:${k}`) % pool.length];
    used.add(pick[0]); out.push(pick);
  }
  return out;
}
const DS = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "dataset.json"), "utf8")).pages.campus;
const STATES = require("./data/states");
const stateName = (ab) => { for (const [k, v] of Object.entries(STATES)) { if (k.toUpperCase() === ab) return v.name || v; if (v && (v.ab === ab || v.abbr === ab || v.code === ab)) return v.name; } return ab; };
const outDir = path.join(BUILD, "card", "d");
fs.mkdirSync(outDir, { recursive: true });
let n = 0;
const cards = [];
for (const c of CAMPUSES) {
  const f = path.join(BUILD, "embed", "d", "campus", `${c.s}.json`);
  if (!fs.existsSync(f) || !RANK[c.s]) continue;
  const e = JSON.parse(fs.readFileSync(f, "utf8"));
  const d = {
    n: e.n, a: c.short || c.a || e.n, city: e.s, h: e.w, N, ...RANK[c.s],
    u: e.u, cr: cravings(e.p || []), pts: ART[c.s] || [],
  };
  const so = STATE_OF[c.s];
  const facts = FACTS(c.s, { ...so, stateName: stateName(so.st), street: DS[c.s] && DS[c.s].street[0] });
  d.tv = triviaFor(c.s, facts);
  d.facts = facts.map(({ t, hi }) => ({ t, hi }));
  fs.writeFileSync(path.join(outDir, `${c.s}.json`), JSON.stringify(d));
  cards.push([c.s, d]);
  n++;
}
const CARD = path.join(__dirname, "card");
fs.writeFileSync(path.join(BUILD, "card", "card.js"),
  fs.readFileSync(path.join(CARD, "draw.js"), "utf8") + "\n" + fs.readFileSync(path.join(CARD, "card.js"), "utf8"));
fs.copyFileSync(path.join(CARD, "frame.html"), path.join(BUILD, "card", "frame.html"));
if (n < 1700) { console.error(`${WHO}: only ${n} campus cards, expected about 1,735`); process.exit(1); }
console.log(`${WHO}: ${n} campus cards`);

/* Link previews: each campus card as a 1200x630 JPEG, so a campus link pasted
   in a chat unfolds into that campus's card. */
const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
const FONTS = path.dirname(require.resolve("@fontsource/space-grotesk/package.json"));
for (const w of [400, 500, 600, 700]) {
  GlobalFonts.register(fs.readFileSync(path.join(FONTS, "files", `space-grotesk-latin-${w}-normal.woff2`)), "Space Grotesk");
}
const draw = require("./card/draw");
const ogDir = path.join(BUILD, "card", "og");
fs.mkdirSync(ogDir, { recursive: true });
const t0 = Date.now();
let bytes = 0;
for (const [slug, d] of cards) {
  const c = createCanvas(1200, 630);
  draw.wide(c, d);
  const buf = c.toBuffer("image/jpeg", 78);
  bytes += buf.length;
  fs.writeFileSync(path.join(ogDir, `${slug}.jpg`), buf);
}
const html = fs.readdirSync(path.join(BUILD, "campus")).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5)).filter((s) => s.length > 2 && s !== "index");
const missing = html.filter((s) => !fs.existsSync(path.join(ogDir, `${s}.jpg`)));
if (missing.length) { console.error(`${WHO}: campus pages with no card image: ${missing.slice(0, 5).join(", ")}`); process.exit(1); }
console.log(`${WHO}: ${cards.length} link-preview images, ${(bytes / 1e6).toFixed(0)} MB, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
