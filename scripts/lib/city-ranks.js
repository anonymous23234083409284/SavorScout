/* How cities compare on the things a list of restaurants cannot show: how many
 * are independent, how varied the food is, how much is open late, how much is
 * packed into a few blocks. Counted from data/city-stats.json, which holds
 * every confirmed-open place with the city in its address.
 *
 * City pages (lib/city.js) and the city rankings (make-ranking-pages.js) both
 * read from here, so a rank on a city's page is the rank in the table.
 *
 * EVEN COUNTS
 * About a dozen places publish their restaurant inspections (New York, Florida,
 * Chicago, Seattle, Boston...), and those files prove thousands of small places
 * open that we could not prove anywhere else. Counting them would rank those
 * cities up for their paperwork, so every comparison between cities uses the
 * places some other proof covers: `even` below, `ev` in the data.
 */
const fs = require("fs");
const path = require("path");
const { isParked } = require("./page");
const { AROUND } = require("./around");

const STATS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "city-stats.json"), "utf8")).cities;
const EVERY = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "us-cities.json"), "utf8"));
const CITY = new Map(EVERY.map((c) => [c.s, c]));
/* Cities with a page of their own. */
const LIVE_CITIES = EVERY.filter((c) => !isParked(`/eat/${c.s}`));

const even = (c) => ({ n: c.ev[0], ind: c.ev[1], div: c.ev[2], pk: c.epk || c.pk, rl: c.erl || c.rl });
/* The part of a city's list that only an inspection file proves: over a few percent, its own page explains the difference. */
const paper = (c) => (c.n ? 1 - c.ev[0] / c.n : 0);

/* A share means little over a handful of places, so each measure says how many
   a city needs before it is ranked. */
const METRICS = {
  ind: { ok: (c) => even(c).n >= 100, v: (c) => even(c).ind / even(c).n },
  div: { ok: (c) => even(c).n >= 150, v: (c) => even(c).div },
  /* Late-night density: the most places open to 11 PM or later that sit within
     a third of a mile of each other. The share of a city's hours that run late
     is kept too, but over few places it only finds suburbs full of drive-thrus,
     so it needs more of them and has no ranking of its own. */
  late: { ok: (c) => c.hrs >= 60 && !!c.lp, v: (c) => c.lp[1] },
  lateShare: { ok: (c) => c.hrs >= 150, v: (c) => c.late / c.hrs },
  mid: { ok: (c) => c.hrs >= 60, v: (c) => c.mid },
  h24: { ok: (c) => c.hrs >= 60, v: (c) => c.h24 },
  sun: { ok: (c) => c.sunk >= 60, v: (c) => c.sun / c.sunk },
  pocket: { ok: (c) => even(c).pk.length > 0, v: (c) => even(c).pk[0][1] },
  stop: { ok: (c) => even(c).rl.length > 0, v: (c) => even(c).rl[0][2] },
  walk: { ok: (c, s) => !!AROUND.pages[`eat/${s}`], v: (c, s) => AROUND.pages[`eat/${s}`].ev.w[1] },
};
const TABLES = {};
for (const [k, m] of Object.entries(METRICS)) {
  const rows = LIVE_CITIES.filter((c) => STATS[c.s] && m.ok(STATS[c.s], c.s)).map((c) => ({ s: c.s, v: m.v(STATS[c.s], c.s) })).sort((a, b) => b.v - a.v || a.s.localeCompare(b.s));
  rows.forEach((r, i) => { r.rank = i && Math.abs(r.v - rows[i - 1].v) < 1e-9 ? rows[i - 1].rank : i + 1; });
  TABLES[k] = { rows, by: new Map(rows.map((r) => [r.s, r])), median: rows.length ? rows[rows.length >> 1].v : 0 };
}
/* { v, rank, of, median } for one city, or null where it has too few places to rank. */
function rank(k, slug) {
  const t = TABLES[k], r = t.by.get(slug);
  return r ? { v: r.v, rank: r.rank, of: t.rows.length, median: t.median } : null;
}
/* The cities a measure puts first. */
const top = (k, n) => TABLES[k].rows.slice(0, n).map((r) => ({ ...r, city: CITY.get(r.s), stats: STATS[r.s] }));

/* Where each measure has a ranking page of its own (make-ranking-pages.js). */
const PAGE = { ind: "most-independent-cities", div: "most-diverse-food-cities", late: "late-night-cities", pocket: "densest-restaurant-blocks",
  walk: "walkable-food-cities", stop: "transit-food-stops" };
module.exports = { STATS, CITY, EVERY, LIVE_CITIES, TABLES, PAGE, rank, top, even, paper };
