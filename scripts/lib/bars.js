/* The bars around a page, by kind.
 *
 * data/bars.json (scripts/places/bars-near.py) holds the bars, pubs and breweries near every page: those on the restaurant lists,
 * which serve food, and those that are only bars, which passed the same open check. Until December 29, 2026 a page knew only the
 * first, and "bars near X" is the search most often made after "restaurants near X".
 *
 * What a bar has is only said where a listing says it: its kind, its minutes, its hours where it posts them, and that it serves food
 * where it is on the restaurant lists. No music, no televisions, no view.
 */
const fs = require("fs");
const path = require("path");
const R = require("./around");

const FILE = path.join(__dirname, "..", "data", "bars.json");
const BARS = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { rows: [], pages: {}, cities: {} };

/* v: how much it is asked for, against the others (scripts/places/README.md, "What people search for"). */
const KIND = {
  sports: { one: "sports bar", many: "sports bars", h: "Sports bars", label: "Sports bar", v: 1 },
  brew: { one: "brewery or taproom", many: "breweries and taprooms", h: "Breweries and taprooms", label: "Brewery", v: 0.7 },
  pub: { one: "pub", many: "pubs", h: "Pubs", label: "Pub", v: 0.65 },
  grill: { one: "bar and grill", many: "bar and grills", h: "Bar and grills", label: "Bar & grill", v: 0.5 },
  cocktail: { one: "cocktail bar", many: "cocktail bars", h: "Cocktail bars", label: "Cocktail bar", v: 0.5 },
  wine: { one: "wine bar", many: "wine bars", h: "Wine bars", label: "Wine bar", v: 0.4 },
  bar: { one: "other bar", many: "other bars", h: "Other bars", label: "Bar", v: 0.5 },
};
const ORDER = Object.keys(KIND);

const cache = new Map();
/* A bar that is on the restaurant lists is that place, with what is known of it; its kind goes in `bar`. */
function bar(j) {
  if (!cache.has(j)) {
    const r = BARS.rows[j], own = r.length === 2, k = own ? r[1] : r[18];
    const p = own ? R.place(r[0]) : R.make([r[0], KIND[k].label, ...r.slice(2, 18)], -1000 - j);
    cache.set(j, { ...p, bar: k, eats: own || !!r[19], ...(own ? {} : { c: r[19] ? p.c : KIND[k].label }) });
  }
  return cache.get(j);
}
const val = (v) => (v < 0 ? null : v);
/* { n: { sports: [count, late, with food, no chain], ... }, list } for a campus, venue or city page, or null. */
function around(key, car) {
  const b = BARS.pages[key];
  if (!b) return null;
  const list = b.p.map(([j, mi, wk, ed, dr]) => { const c = val(wk), e = val(ed), p = { ...bar(j), mi: mi / 100, w: e !== null && (c === null || e < c) ? e : c, wc: c, we: e, d: val(dr) }; p.min = car ? p.d : p.w; return p; }).filter((p) => !p.bad && !p.shy && p.min !== null);
  return { n: b.n, list };
}
/* The same over a whole city: { sports: { n, ind, ps }, ... }. */
function inCity(s, city) {
  const c = BARS.cities[s];
  return c ? Object.fromEntries(ORDER.filter((k) => c[k]).map((k) => [k, { n: c[k][0], ind: c[k][1], ps: c[k][2].map((v) => ({ ...R.loose(v, city), bar: k })).filter((p) => !p.bad) }])) : null;
}
const total = (n, i = 0) => Object.values(n).reduce((t, v) => t + v[i], 0);
/* "14 sports bars, 9 pubs, 6 breweries and 4 others", from { sports: [14, ...], ... }. Empty where nothing says what kind they are. */
function kindsLine(n, { num, and }) {
  const ks = ORDER.filter((k) => n[k] && k !== "bar").sort((a, b) => n[b][0] - n[a][0]);
  return ks.length ? and([...ks.map((k) => `${num(n[k][0])} ${n[k][0] === 1 ? KIND[k].one.replace("brewery or taproom", "brewery") : KIND[k].many.replace(" and taprooms", "")}`), ...(n.bar ? [`${num(n.bar[0])} ${n.bar[0] === 1 ? "other" : "others"}`] : [])]) : "";
}

module.exports = { BARS, KIND, ORDER, around, inCity, total, kindsLine };
