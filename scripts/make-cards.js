/* Campus cards: the shareable image every campus page offers.
 *
 * Each card is drawn in the visitor's browser (scripts/card/card.js) from a
 * small JSON file: the campus name, how many places to eat are within a
 * 10-minute walk (the number on its page), its national rank in the open
 * dataset (on the counts that hold every campus to the same proof), the
 * closest spot for a few common cravings, and the dot art:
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
const iRank = col("rank"), iWalk = col("places_10_min_walk"), iUrl = col("savorscout_url");
const N = rows.length;
const walks = rows.map((r) => +r[iWalk]);
const RANK = {};
for (const r of rows) {
  const slug = r[iUrl].split("/campus/")[1];
  const h = +r[iWalk];
  RANK[slug] = { rank: +r[iRank], below: Math.floor((100 * walks.filter((x) => x < h).length) / N) };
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
    const hit = p.filter((r) => r[6] >= 0).sort((a, b) => a[6] - b[6]).find(([n, label]) => re.test(label || "") || re.test(n));
    if (hit) got.push([name, Math.max(1, hit[6]), hit[0], hit[6]]);
  }
  return got.sort((a, b) => a[3] - b[3]).slice(0, 4).map(([a, b, c]) => [a, b, c]);
}

const outDir = path.join(BUILD, "card", "d");
fs.mkdirSync(outDir, { recursive: true });
let n = 0;
for (const c of CAMPUSES) {
  const f = path.join(BUILD, "embed", "d", "campus", `${c.s}.json`);
  if (!fs.existsSync(f) || !RANK[c.s]) continue;
  const e = JSON.parse(fs.readFileSync(f, "utf8"));
  const d = {
    n: e.n, a: c.short || c.a || e.n, city: e.s, h: e.w, N, ...RANK[c.s],
    u: e.u, cr: cravings(e.p || []), pts: ART[c.s] || [],
  };
  fs.writeFileSync(path.join(outDir, `${c.s}.json`), JSON.stringify(d));
  n++;
}
for (const f of ["card.js", "frame.html"]) fs.copyFileSync(path.join(__dirname, "card", f), path.join(BUILD, "card", f));
if (n < 1700) { console.error(`${WHO}: only ${n} campus cards, expected about 1,735`); process.exit(1); }
console.log(`${WHO}: ${n} campus cards`);
