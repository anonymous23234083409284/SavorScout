/* Campus x cuisine pages (/campus/<school>/<food>) in 26 formats.
 *
 * WHY (Dec 25, 2026)
 * The 1,731 pages were one template: the same headings, the same four
 * questions and the same sentences with the numbers swapped. Measured on the
 * built pages, each one shared a median 58% of its wording with its closest
 * twin, and the closest pair 97%. A site made mostly of pages like that reads
 * as mass-produced to Google's ranking systems, and the site lost most of its
 * search traffic in December. Each format here reads the same open listings a
 * different way (by distance ring, minutes on foot, compass side, street,
 * cluster, local or chain, a walking route, what is next door, how the campus
 * ranks against others) so each page says things the others do not.
 *
 * Which page gets which format: data/cuisine-formats.json, written by
 * scripts/choose-cuisine-formats.js from each format's fit() below. A page in
 * data/cuisine-keep.json (one with Search Console clicks) keeps the original
 * page from lib/niche.js, and so does any page with no format assigned.
 *
 * Every number comes from data/campus-cuisine.json, data/cuisine-extra.json
 * (each listing's website and what is within 0.05 miles of it, from the same
 * Overture release) and data/food-scene.json. Nothing here claims opening
 * hours, prices, ratings or "best"; distances are straight lines from the
 * campus point, and walking times are those distances at 3 miles an hour.
 */
const fs = require("fs");
const path = require("path");
const { esc, dataMonth, isParked } = require("./page");
const NICHE = require("./niche");
const { listSentence } = require("./scene");
const { mapHtml, chainsWords, chainName, directionWords, xy } = require("./map");

const DATA_DIR = path.join(__dirname, "..", "data");
const readJson = (f, d) => {
  const p = path.join(DATA_DIR, f);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : d;
};
const EXTRA = readJson("cuisine-extra.json", { places: {} }).places;
const NB_FEET = Math.round(readJson("cuisine-extra.json", { radius_mi: 0.05 }).radius_mi * 5280 / 10) * 10;
const ASSIGN = readJson("cuisine-formats.json", { pages: {} }).pages;
const KEEP = new Set(readJson("cuisine-keep.json", { pages: [] }).pages);
const { PAGES, urlPath, label, inSentence, sentenceLabel, shortOf, mapsLink, CAMPUS, DISH, NAME_COUNT, DATA, milesBetween } = NICHE;

/* ---- small helpers ------------------------------------------------------- */

const fmt = (n) => Number(n).toLocaleString("en-US");
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const miles = (d) => (d < 0.1 ? "under 0.1 miles" : `${d} ${d === 1 ? "mile" : "miles"}`);
const milesNum = (d) => (d < 0.1 ? "under 0.1" : `${d}`);
const mis = (d) => `${d} ${d === 1 ? "mile" : "miles"}`;
const r1 = (v) => Math.round(v * 10) / 10;
const mins = (d) => Math.max(1, Math.round(d * 20));            // 3 mph, straight line
const minWord = (m) => `${m} ${m === 1 ? "minute" : "minutes"}`;
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const singular = (noun) => noun.replace(/ies$/, "y").replace(/(shop|place|spot|restaurant|deli|bakery|sandwich shop)s$/, "$1").replace(/s$/, "");
const nn = (x, k) => `${fmt(k)} ${k === 1 ? x.one : x.noun}`;
const isAre = (k) => (k === 1 ? "is" : "are");
const townCase = (t) => (t && (t === t.toUpperCase() || t === t.toLowerCase()) ? t.toLowerCase().replace(/\b[a-z]/g, (ch) => ch.toUpperCase()) : t || "");
const words = (k) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][k] || fmt(k);
const Words = (k) => cap(words(k));
const an = (w) => (/^[aeiou]/i.test(String(w)) ? "an" : "a");
/* "three of the five", "8 of the 25": words when both are small, digits otherwise. */
const kOf = (k, N) => (N <= 12 ? `${words(k)} of the ${words(N)}` : `${fmt(k)} of the ${fmt(N)}`);
/* The independent share: a count when there are few, a percentage when there are many. */
function indieWords(x, { of = "" } = {}) {
  if (x.n <= 12) {
    const k = Math.round((x.loc * x.n) / 100);
    if (k === x.n) return `${x.n === 2 ? "Both" : `All ${words(x.n)}`}${of} are independent`;
    if (k === 0) return `None of the ${words(x.n)}${of} is independent`;
    return `${cap(kOf(k, x.n))}${of} ${k === 1 ? "is" : "are"} independent`;
  }
  return `${x.loc}% of the ${fmt(x.n)}${of} are independent`;
}

/* A stable choice per page: the same page always says the same thing. */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const choose = (x, salt, arr) => arr[hash(`${x.key}#${salt}`) % arr.length];

const COMPASS8 = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const SIDES = ["north", "east", "south", "west"];
const degOf = ([ex, ny]) => ((Math.atan2(ex, ny) * 180) / Math.PI + 360) % 360;
const keyOf = (q) => `${q.n}|${Number(q.lat).toFixed(5)}|${Number(q.lng).toFixed(5)}`;
const between = (a, b) => milesBetween(a, b);

/* "454 W King St, Boone" */
const streetLine = (q) => esc([String(q.st || "").trim(), townCase(q.loc)].filter(Boolean).join(", "));
/* "King St" from "454 W King St Ste 2": the street, without its number, unit or direction word. */
const DIRW = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw", "north", "south", "east", "west", "n.", "s.", "e.", "w."]);
const SUFFIX = { street: "st", avenue: "ave", av: "ave", road: "rd", boulevard: "blvd", drive: "dr", lane: "ln",
  highway: "hwy", parkway: "pkwy", place: "pl", court: "ct", square: "sq", terrace: "ter", circle: "cir" };
function streetOf(addr) {
  const line = String(addr || "").split(/,|\s(?:ste|suite|unit|#|bldg|building|apt|space|sp)\b/i)[0].trim();
  const ws = line.split(/\s+/);
  if (!ws.length || !/^\d/.test(ws[0])) return null;
  const rest = ws.slice(1).filter((w, i) => !(i === 0 && DIRW.has(w.toLowerCase())));
  while (rest.length && DIRW.has(rest[rest.length - 1].toLowerCase())) rest.pop();
  if (!rest.length) return null;
  return rest.join(" ");
}
const streetKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
  .filter((w) => w && !DIRW.has(w)).map((w) => SUFFIX[w] || w).join(" ");
const realStreet = (st) => !!st && st.length >= 4 && !/^(st|ave|rd|blvd|dr|ln|hwy|way|pl|ct|pkwy|cir)\.?$/i.test(st);
const houseNo = (addr) => { const m = /^\s*(\d+)/.exec(String(addr || "")); return m ? Number(m[1]) : null; };
const addrKey = (st) => { const m = /^\s*(\d+[A-Za-z]?)\s+(?:[NSEW]\.?\s+)?([A-Za-z0-9]+)/.exec(st || ""); return m ? `${m[1]} ${m[2].toLowerCase()}` : ""; };

/* A listing's label mid-sentence: "Mexican" and "Middle Eastern" keep their
   capitals, "Fast food" and "Pie Shop" do not. */
const PROPER = new Set(("Afghan African American Arabian Argentine Armenian Asian Australian Austrian Bangladeshi Basque " +
  "Belgian Bolivian Brazilian British Burmese Cajun Creole Cambodian Cantonese Caribbean Chilean Chinese Colombian Cuban " +
  "Czech Dominican European Ecuadorian Egyptian Eritrean Ethiopian Filipino French Georgian German Greek Guatemalan " +
  "Haitian Hawaiian Himalayan Honduran Hunan Iberian Indian Indo Indonesian Irish Israeli Italian Jamaican Japanese " +
  "Jewish Korean Kurdish Laotian Latin Lebanese Malaysian Mediterranean Mexican Mongolian Moroccan Nepalese Nicaraguan " +
  "Nigerian Pakistani Pan-Asian Paraguayan Persian Peruvian Polish Portuguese Puerto Rican Romanian Russian Salvadoran " +
  "Scandinavian Shanghainese Sichuan Singaporean Southern Spanish Swiss Syrian Taiwanese Tex-Mex Thai Tibetan Turkish " +
  "Ukrainian Uruguayan Uzbek Venezuelan Vietnamese").split(" "));
const DIRWORD = new Set(["North", "South", "East", "West", "Southeast", "Eastern", "Middle"]);
function labelWord(l) {
  const ws = String(l || "").split(" ");
  return ws.map((w, i) => (PROPER.has(w) || (DIRWORD.has(w) && (PROPER.has(ws[i + 1]) || ws[i + 1] === "Eastern" || (w === "Eastern" && i > 0)))
    ? w : w.toLowerCase())).join(" ");
}

/* A listing's website, shown only when the domain is plainly its own (it
   carries a word of the name): "gogopokelive.com" for Gogo Poke, not
   "opentable.com" or a directory that lists everyone. */
const GENERIC = new Set(("the and restaurant restaurants cafe grill kitchen bar food foods express house pizza pizzeria sushi " +
  "taco tacos taqueria burrito burritos burger burgers coffee bakery deli thai chinese mexican italian asian japanese korean " +
  "indian noodle noodles ramen pho bbq sandwich sandwiches subs sub bagel bagels donut donuts seafood fish wings chicken " +
  "steak steakhouse cantina trattoria bistro eatery shop company inc llc tea bubble cuisine street new").split(" "));
const NOT_OWN = new Set(["hub.biz", "poi.place", "edan.io", "placeweb.site", "dinehere.us", "groupon.com", "netwaiter.com"]);
function siteOf(q, w) {
  if (!w || NOT_OWN.has(w)) return "";
  const lab = w.toLowerCase().replace(/^www\./, "").replace(/\.[a-z.]+$/, "").replace(/[^a-z0-9]/g, "");
  const toks = String(q.n).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]/g, "")
    .split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !GENERIC.has(t));
  return toks.some((t) => lab.includes(t)) ? w : "";
}

const link = (q, inner) => `<a href="${mapsLink(q)}" rel="nofollow noopener" target="_blank">${inner}</a>`;
const strong = (q) => link(q, `<strong>${esc(q.n)}</strong>`);
const plain = (q) => link(q, esc(q.n));

/* ---- per-food lookups, built once --------------------------------------- */

const BY_FOOD = new Map();
for (const o of PAGES) {
  if (!BY_FOOD.has(o.food)) BY_FOOD.set(o.food, []);
  BY_FOOD.get(o.food).push(o);
}
for (const xs of BY_FOOD.values()) xs.sort((a, b) => b.n - a.n);
const INDIE = new Map([...BY_FOOD].map(([f, xs]) => {
  const t = xs.reduce((a, o) => a + o.n, 0);
  return [f, t ? Math.round(xs.reduce((a, o) => a + o.loc * o.n, 0) / t) : null];
}));
const NEAREST = new Map([...BY_FOOD].map(([f, xs]) => [f, xs.map((o) => (o.places[0] ? o.places[0].mi : 9)).sort((a, b) => a - b)]));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };

/* ---- the page's facts --------------------------------------------------- */

function ctxOf(p, deps) {
  const c = CAMPUS.get(p.campus);
  const dish = DISH.get(p.food);
  const [L, noun] = label(p.food);
  const x = { p, c, dish, L, noun, one: singular(noun), deps, n: p.n, w: p.w, n3: Math.max(p.n3 || 0, p.n), loc: p.loc };
  x.key = `${p.campus}/${p.food}`;
  x.url = `${deps.ORIGIN}${urlPath(p)}`;
  x.short = shortOf(c);
  x.inS = inSentence(dish.n);
  x.SL = sentenceLabel(p.food);
  x.Noun = cap(noun);
  const en = (q) => {
    const v = xy(c, q);
    const deg = degOf(v);
    return { ...q, deg, d8: COMPASS8[Math.round(deg / 45) % 8], s4: SIDES[Math.round(deg / 90) % 4], m: mins(q.mi),
      ex: EXTRA[keyOf(q)] || {}, ex_: v[0], ny: v[1], street: streetOf(q.st), hn: houseNo(q.st),
      site: siteOf(q, (EXTRA[keyOf(q)] || {}).w) };
  };
  x.rows = p.places.map(en);
  x.far = (p.far || []).map(en);
  x.all = [...x.rows, ...x.far];
  x.isFull = x.rows.length >= p.n;
  x.tagsVary = new Set(x.all.map((q) => q.c).filter(Boolean)).size >= 2;
  x.month = dataMonth(DATA.source);
  x.siblings = PAGES.filter((o) => o.campus === p.campus && o.food !== p.food).sort((a, b) => b.n - a.n);
  x.campusLive = !isParked(`/campus/${c.s}`);
  x.sc = deps.sceneFor ? deps.sceneFor(`campus/${c.s}`) : null;
  x.state = deps.STATES[c.r] || c.r;
  x.indie = x.rows.filter((q) => !q.chain);
  x.chains = x.rows.filter((q) => q.chain);
  return x;
}

/* Where one stands among every campus with a page for this food. */
function rankOf(x) {
  const xs = BY_FOOD.get(x.p.food) || [];
  const rank = 1 + xs.filter((o) => o.n > x.n).length;
  const tied = xs.filter((o) => o.n === x.n).length > 1;
  return { xs, rank, tied, N: xs.length, med: median(xs.map((o) => o.n)) };
}
/* The closest other campuses with a page for the same food. */
function nearSame(x, k = 5, within = 40) {
  return (BY_FOOD.get(x.p.food) || []).filter((o) => o.campus !== x.p.campus)
    .map((o) => { const oc = CAMPUS.get(o.campus); return { o, oc, d: r1(between(x.c, oc)) }; })
    .filter((e) => e.d <= within).sort((a, b) => a.d - b.d).slice(0, k);
}
const shared = (x, o) => {
  const mine = new Set(x.rows.map(keyOf));
  return o.places.filter((q) => mine.has(keyOf(q))).length;
};

/* ---- shared pieces --------------------------------------------------------- */

/* What the list is: all of them, or the ones shown out of more. */
function shownNote(x) {
  if (x.isFull) return "";
  return choose(x, "shown", [
    `There are ${fmt(x.n)} within a mile; this page lists ${x.rows.length}, the independents first and then the chains, each name once.`,
    `${fmt(x.n)} are within a mile. ${x.rows.length} are listed here: local places first, then chains, one per name.`,
    `Of the ${fmt(x.n)} within a mile, ${x.rows.length} are listed below, independents ahead of chains and each name only once.`,
  ]);
}
const allWord = (x) => (x.isFull ? `the ${x.rows.length}` : `the ${x.rows.length} listed`);

function nbText(q, x, { short = false } = {}) {
  const e = q.ex;
  if (!e.nb) return "";
  const [nm, ft, lab] = e.nn[0];
  const where = ft <= 30 ? "right beside it" : `about ${ft} feet away`;
  const what = lab ? ` (${esc(labelWord(lab))})` : "";
  if (short) return `next to ${esc(nm)}${what}`;
  const more = e.nb > 1 ? `; ${words(e.nb - 1)} more within ${NB_FEET} feet` : "";
  return `${esc(nm)}${what} is ${where}${more}`;
}
const webText = (q) => (q.site ? esc(q.site) : "");

/* A list item: the name (to the map), the distance, chosen details, the address. */
function item(x, q, details = []) {
  const tag = x.tagsVary && q.c ? ` <span class="pill pill--sm pill--plain">${esc(q.c)}</span>` : "";
  const d = details.filter(Boolean);
  return `<li>${strong(q)}${tag} · ${miles(q.mi)}${d.length ? ` · ${d.join(" · ")}` : ""}` +
    `<br><span class="addr">${streetLine(q)}${q.chain ? " · chain" : ""}</span></li>`;
}
const spots = (lis) => (lis.length ? `
      <ul class="spots">
        ${lis.join("\n        ")}
      </ul>` : "");
const table = (head, rows, cls = "tbl") => `
      <table class="${cls}">
        <thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows.map((r) => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((v, i) =>
            `<td data-label="${head[i + 1].replace(/<[^>]+>/g, "")}">${v}</td>`).join("")}</tr>`).join("\n          ")}
        </tbody>
      </table>`;
const sec = (h, p, body = "") => `
      <h2>${h}</h2>${p ? `
      <p>${p}</p>` : ""}${body}`;
const para = (t) => (t ? `
      <p>${t}</p>` : "");

function mapOf(x, rows, title) {
  const h = mapHtml(x.c, rows, { from: x.short, label: "Campus", streets: x.p.st, title: title || `Map of the ${noun2(x, rows.length)} near ${x.c.n}` });
  const words_ = [
    null,
    [["within a quarter mile", "inside ¼ mile"], ["a quarter to half a mile", "¼ to ½ mile"], ["half a mile to a mile", "½ mile to 1 mile"], ["more than half a mile", "past ½ mile"]],
    [["within a quarter mile", "under a quarter mile"], ["a quarter to half a mile", "quarter to half mile"], ["half a mile to a mile", "half mile to a mile"], ["more than half a mile", "over half a mile"]],
  ][hash(`${x.key}#legend`) % 3];
  return words_ ? words_.reduce((t, [a, b]) => t.replace(`</span>${a}`, `</span>${b}`).replace(new RegExp(`(</span>\\d+ )${a}`), `$1${b}`), h) : h;
}

/* Where the listings come from, said one of four ways. */
function srcNote(x) {
  const ov = `<a href="https://overturemaps.org/" rel="nofollow noopener">Overture Maps</a>`, how = `<a href="/about/data">how we count</a>`;
  return choose(x, "src", [
    x.deps.sourceNote(x.month),
    `<p class="note">
        Source: ${ov} open place data, ${x.month} (${how}). The listings carry no opening hours or prices; confirm those with the place.
      </p>`,
    `<p class="note">
        From ${ov} open data, ${x.month}; ${how}. Hours and prices are not part of it, so check them before heading out.
      </p>`,
    `<p class="note">
        Data: ${ov}, ${x.month} (${how}). Nothing here covers hours or prices; check with each place first.
      </p>`,
  ]);
}
const noun2 = (x, k) => (k === 1 ? x.one : x.noun);

/* Bars from one baseline: [label html, value, highlighted?]. */
function bars(head, rows, max) {
  const top = max || Math.max(...rows.map((r) => r[1]), 1);
  return `
      <table class="rank-tbl">
        <thead><tr><th scope="col">${head[0]}</th><th scope="col">${head[1]}</th></tr></thead>
        <tbody>
          ${rows.map(([l, v, hi]) => `<tr><th scope="row" class="sch">${hi ? `<b>${l}</b>` : l}</th><td class="ct"><span class="bar">${v ? `<i style="width:${((70 * v) / top).toFixed(1)}%"></i>` : ""}<b>${fmt(v)}</b></span></td></tr>`).join("\n          ")}
        </tbody>
      </table>`;
}

/* The way out to the rest of the site. Three shapes, so the closing block is
   not the same on every page; a format that has just shown the same food at
   nearby campuses skips that part. */
function related(x, { skipNear = false, skipSiblings = false } = {}) {
  const near = skipNear ? [] : nearSame(x, 4);
  const sib = skipSiblings ? [] : x.siblings;
  const sibLinks = sib.map((o) => `<a href="${urlPath(o)}">${esc(inSentence(sentenceLabel(o.food)))}</a> (${fmt(o.n)})`);
  const nearLinks = near.map(({ o, oc, d }) => `<a href="${urlPath(o)}">${esc(shortOf(oc))}</a> (${d} mi away, ${fmt(o.n)})`);
  const campus = x.campusLive ? `<a href="/campus/${x.c.s}">every place to eat near ${esc(x.short)}</a>` : "";
  const style = choose(x, "related", ["pills", "prose", "cards"]);
  if (!sib.length && !near.length && !campus) return "";
  if (style === "pills") {
    return `
      <h2>${choose(x, "rh", [`More food near ${esc(x.short)}`, `Other food guides for ${esc(x.short)}`, `Next stops around ${esc(x.short)}`])}</h2>${sib.length ? `
      <p class="pills">
        ${sib.map((o) => `<a class="pill" href="${urlPath(o)}">${esc(label(o.food)[0])} <span class="ct">${fmt(o.n)}</span></a>`).join("\n        ")}
      </p>` : ""}${near.length ? `
      <p>${esc(x.SL)} pages for the closest other campuses: ${listSentence(nearLinks)}.</p>` : ""}${campus ? `
      <p>Or see ${campus}.</p>` : ""}`;
  }
  if (style === "prose") {
    return `
      <h2>${choose(x, "rh", [`Elsewhere around ${esc(x.short)}`, `Beyond ${esc(x.inS)}`, `The rest of ${esc(x.short)}'s food`])}</h2>
      <p>${[sibLinks.length ? `${esc(x.short)}'s other food pages, with their counts within a mile: ${listSentence(sibLinks)}.` : "",
        nearLinks.length ? `The same search at nearby campuses: ${listSentence(nearLinks)}.` : "",
        campus ? `The full list is ${campus}.` : ""].filter(Boolean).join(" ")}</p>`;
  }
  return `${near.length ? `
      <h2>${esc(x.SL)} at campuses near ${esc(x.short)}</h2>
      <ul class="cards">
        ${near.map(({ o, oc, d }) => `<li class="card"><a href="${urlPath(o)}">${esc(label(o.food)[0])} near ${esc(shortOf(oc))}</a>` +
          `<span class="meta">${fmt(o.n)} within a mile · ${d} ${d === 1 ? "mile" : "miles"} away · ${esc(oc.c)}, ${esc(oc.r)}</span></li>`).join("\n        ")}
      </ul>` : ""}${sib.length || campus ? `
      <h2>${choose(x, "rh2", [`Also near ${esc(x.short)}`, `More guides for ${esc(x.short)}`])}</h2>
      <p class="pills">
        ${campus ? `<a class="pill" href="/campus/${x.c.s}">All food near ${esc(x.short)}</a>` : ""}
        ${sib.map((o) => `<a class="pill" href="${urlPath(o)}">${esc(label(o.food)[0])} <span class="ct">${fmt(o.n)}</span></a>`).join("\n        ")}
      </p>` : ""}`;
}

const guideLine = (x) => choose(x, "guide", [
  `What to order, and how to tell a good one: the <a href="/food/${x.p.food}">${esc(x.inS)} guide</a>.`,
  `New to ${esc(x.inS)}, or choosing for a group? The <a href="/food/${x.p.food}">${esc(x.inS)} guide</a> covers what to order.`,
  `The <a href="/food/${x.p.food}">${esc(x.inS)} guide</a> has what to look for once you are there.`,
  "",
]);

/* ---- the formats ---------------------------------------------------------- */
/* Each: fit(x) says whether the page's data can carry it; title(who) options;
   h1; desc options; body(x) -> { hero, main, faq? }. */

const F = {};

/* 1. Rings: a quarter mile, half a mile, a mile, beyond. */
function bandsOf(x) {
  const B = [
    { k: "q", rows: x.rows.filter((q) => q.mi <= 0.25) },
    { k: "h", rows: x.rows.filter((q) => q.mi > 0.25 && q.mi <= 0.5) },
    { k: "m", rows: x.rows.filter((q) => q.mi > 0.5) },
    { k: "f", rows: x.far },
  ];
  return B;
}
F.rings = {
  fit: (x) => bandsOf(x).filter((b) => b.rows.length).length >= 2,
  title: (x, who) => {
    const q = bandsOf(x)[0].rows.length;
    return [q && x.isFull ? `${x.L} Near ${who}: ${q} Within a Quarter Mile` : null, `${x.L} Near ${who}, Ring by Ring`, `${x.L} Near ${who} by Distance`];
  },
  h1: (x, H) => choose(x, "h1", [`${H}, ring by ring`, `${H}, by how far you walk`]),
  desc: (x) => {
    const q = bandsOf(x)[0].rows.length;
    return [`${cap(nn(x, x.n))} within a mile of ${x.c.n}, ${fmt(x.w)} within half a mile${q && x.isFull ? `, ${q} within a quarter` : ""}. Each ring listed with addresses.`,
      `${x.Noun} near ${x.short} in rings: quarter mile, half mile, a mile${x.far.length ? " and beyond" : ""}. ${fmt(x.n)} within a mile.`];
  },
  body(x) {
    const B = bandsOf(x);
    const q = B[0].rows.length;
    const lede = choose(x, "lede", [
      `${cap(nn(x, x.n))} sit within a mile of ${esc(x.c.n)}. ${x.w ? `${cap(words(x.w))} of them ${isAre(x.w)} inside half a mile` : "None is inside half a mile"}${!x.isFull || !x.w ? "" : q === x.w ? (x.w === 1 ? ", inside a quarter mile at that" : `, ${x.w === 2 ? "both" : "every one of them"} inside a quarter mile`) : `, and ${q ? `${words(q)} inside a quarter` : "none inside a quarter"}`}${x.n3 > x.n ? `. Out to three miles the count is ${fmt(x.n3)}` : ""}.`,
      `Count outward from ${esc(x.short)}: ${x.isFull ? `${q} within a quarter mile, ` : ""}${fmt(x.w)} within half a mile, ${fmt(x.n)} within a mile${x.n3 > x.n ? ` and ${fmt(x.n3)} within three` : ""}.`,
    ]);
    const H = {
      q: choose(x, "hq", ["Within a quarter mile", "The first quarter mile", "Inside a five-minute walk"]),
      h: choose(x, "hh", ["A quarter to half a mile", "Five to ten minutes out", "The second quarter mile"]),
      m: choose(x, "hm", ["Half a mile to a mile", "The outer half mile", "Ten to twenty minutes on foot"]),
      f: choose(x, "hf", ["Past the mile: one to three miles", "Beyond walking distance", "A short drive out"]),
    };
    const say = (b) => {
      const k = b.rows.length, first = b.rows[0];
      const onList = x.isFull ? "" : " on this list";
      if (b.k === "q") return `${Words(k)}${onList} ${isAre(k)} within about five minutes on foot; ${k === 1 ? "it is" : `the nearest is ${esc(first.n)},`} ${miles(first.mi)} from campus.`;
      if (b.k === "h") return `${Words(k)} more${onList} by the half-mile mark, the first of them ${esc(first.n)}${realStreet(first.street) ? ` on ${esc(first.street)}` : ""}.`;
      if (b.k === "m") return `${Words(k)} between half a mile and a mile${x.isFull ? "" : " on this list"}, a ten- to twenty-minute walk.`;
      return `Nothing else within a mile, so here ${k === 1 ? "is the next closest" : `are the next ${words(k)}`}, out to three miles.`;
    };
    const main = B.filter((b) => b.rows.length).map((b) => sec(`${H[b.k]} <span class="band">· ${b.rows.length}</span>`, say(b),
      spots(b.rows.map((q) => item(x, q, [b.k === "f" ? q.d8 : null]))))).join("");
    return {
      hero: `
      <p class="lede">${lede}</p>`,
      main: `${main}${para(shownNote(x))}${mapOf(x, x.all, `The ${noun2(x, x.all.length)} by distance from ${x.c.n}`)}
      ${srcNote(x)}${para(guideLine(x))}`,
    };
  },
};

/* 2. Minutes: a timeline of walking time. */
F.minutes = {
  fit: (x) => x.rows.length >= 4,
  title: (x, who) => [`${x.L} Near ${who}: Minutes on Foot`, `${x.L} Near ${who}, Minute by Minute`, `${x.L} Near ${who} by Walking Time`],
  h1: (x, H) => choose(x, "h1", [`${H}, minute by minute on foot`, `${H}: how long the walk is`]),
  desc: (x) => [`How long it takes to walk from ${x.short} to each of ${allWord(x)} ${x.noun}: the first is about ${minWord(x.rows[0].m)} away. Addresses included.`,
    `${x.Noun} near ${x.c.n} by walking time, from ${minWord(x.rows[0].m)} to ${minWord(x.rows[x.rows.length - 1].m)}. ${fmt(x.n)} within a mile.`],
  body(x) {
    const groups = new Map();
    for (const q of x.rows) { if (!groups.has(q.m)) groups.set(q.m, []); groups.get(q.m).push(q); }
    const last = x.rows[x.rows.length - 1];
    const half = x.rows[Math.floor((x.rows.length - 1) / 2)];
    const hero = `
      <div class="stats">
        <div class="stat"><b>${x.rows[0].m} min</b><span>to the nearest</span></div>
        <div class="stat"><b>${half.m} min</b><span>to half of ${x.isFull ? "them" : "this list"}</span></div>
        <div class="stat"><b>${last.m} min</b><span>to the last ${x.isFull ? "one" : "one listed"}</span></div>
      </div>`;
    const tl = `
      <ol class="vf-time">
        ${[...groups].map(([m, qs]) => `<li><b>${minWord(m)}</b> · ${qs.map((q) => `${plain(q)} <span class="addr">${streetLine(q)}</span>`).join("; ")}</li>`).join("\n        ")}
      </ol>`;
    const how = choose(x, "how", [
      `Walking time here is the straight-line distance at 3 miles an hour, so 20 minutes a mile; real streets add a few minutes.`,
      `Times assume a steady 3 mph in a straight line from the middle of campus. Crossings and corners make the real walk a little longer.`,
    ]);
    const main = sec(choose(x, "h2", [`On foot from ${esc(x.short)}`, `The walk, minute by minute`, `How long to each one`]), `${how} ${shownNote(x)}`.trim(), tl) +
      (x.far.length ? sec(choose(x, "h2f", ["Past a twenty-minute walk", "Too far to walk for most"]),
        `The next ${x.far.length === 1 ? "one is" : `${words(x.far.length)} are`} one to three miles out: ${x.far[0].m}+ minutes on foot, or a short drive.`,
        spots(x.far.map((q) => item(x, q, [`about ${minWord(q.m)} on foot`])))) : "") +
      `${mapOf(x, x.all, `Walking distances to the ${x.noun} near ${x.c.n}`)}
      ${srcNote(x)}`;
    return { hero, main };
  },
};

/* 3. Compass: north, east, south and west of campus. */
const sideCounts = (rows) => SIDES.map((s) => [s, rows.filter((q) => q.s4 === s)]);
F.compass = {
  fit: (x) => sideCounts(x.rows).filter(([, qs]) => qs.length).length >= 3 && x.rows.length >= 5,
  title: (x, who) => [`${x.L} Near ${who}: North, South, East, West`, `${x.L} Around ${who}, Side by Side`, `${x.L} on Each Side of ${who}`],
  h1: (x, H) => choose(x, "h1", [`${H}, side by side`, `${H}: which side of campus`]),
  desc: (x) => {
    const top = sideCounts(x.rows).sort((a, b) => b[1].length - a[1].length)[0];
    return [`${x.Noun} on each side of ${x.c.n}: ${top[1].length} of ${allWord(x)} ${isAre(top[1].length)} ${top[0]} of campus. Distances and addresses.`,
      `Which side of ${x.short} has the ${x.noun}? ${cap(top[0])}, with ${top[1].length}. ${fmt(x.n)} within a mile, mapped by direction.`];
  },
  body(x) {
    const sc = sideCounts(x.rows);
    const top = [...sc].sort((a, b) => b[1].length - a[1].length);
    const empty = sc.filter(([, qs]) => !qs.length).map(([s]) => s);
    const most = top.filter(([, qs]) => qs.length === top[0][1].length).map(([sd]) => sd);
    const next = top.filter(([, qs]) => qs.length && qs.length < top[0][1].length);
    const nextSides = next.filter(([, qs]) => qs.length === (next[0] || [0, []])[1].length).map(([sd]) => sd);
    const lede = (most.length > 1
      ? `${cap(listSentence(most))} of campus have the most, ${words(top[0][1].length)} each${next.length ? `; ${listSentence(nextSides)} ${nextSides.length > 1 ? "have" : "has"} ${words(next[0][1].length)}${nextSides.length > 1 ? " each" : ""}` : ""}.`
      : `${cap(top[0][0])} of campus has the most: ${kOf(top[0][1].length, x.rows.length)}${x.isFull ? "" : " listed"}${next.length ? `, then ${listSentence(nextSides)} with ${words(next[0][1].length)}${nextSides.length > 1 ? " each" : ""}` : ""}.`) +
      `${empty.length ? ` ${empty.length === 1 ? `The ${empty[0]} side has` : `The ${listSentence(empty)} sides have`} none ${x.isFull ? "within a mile" : "on the list"}.` : ""}`;
    const grid = `
      <div class="vf-grid">
        ${sc.map(([s, qs]) => `<div class="vf-box"><h3>${cap(s)} <span class="band">· ${qs.length}</span></h3>${qs.length ? `
          <ul>${qs.map((q) => `<li>${plain(q)} · ${miles(q.mi)}<br><span class="addr">${streetLine(q)}</span></li>`).join("")}</ul>` : `
          <p>${choose(x, `none${s}`, ["Nothing listed this side.", "None this way.", "Empty on this side."])}</p>`}</div>`).join("\n        ")}
      </div>`;
    const main = sec(choose(x, "h2", [`Which side of ${esc(x.short)}`, `The four sides of campus`, `${esc(x.Noun)} by direction`]), shownNote(x), grid) +
      (x.far.length ? sec("A mile and more out", `Farther away: ${listSentence(x.far.map((q) => `${plain(q)} (${mis(q.mi)} ${q.d8})`))}.`) : "") +
      `${mapOf(x, x.all, `${x.Noun} around ${x.c.n}, by direction`)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 4. Streets: grouped by the street each is on. */
function streetGroups(rows) {
  const m = new Map();
  for (const q of rows) {
    const k = streetKey(q.street);
    if (!k || !realStreet(q.street)) continue;
    if (!m.has(k)) m.set(k, { name: q.street, rows: [] });
    m.get(k).rows.push(q);
  }
  return [...m.values()].map((g) => ({ ...g, rows: g.rows.sort((a, b) => (a.hn || 0) - (b.hn || 0)) }))
    .sort((a, b) => b.rows.length - a.rows.length || a.rows[0].mi - b.rows[0].mi);
}
F.streets = {
  fit: (x) => streetGroups(x.rows).filter((g) => g.rows.length >= 2).length >= 2,
  title: (x, who) => [`${x.L} Near ${who}, Street by Street`, `${x.L} Near ${who}: The Streets With the Most`, `${x.L} Near ${who} by Street`],
  h1: (x, H) => choose(x, "h1", [`${H}, street by street`, `${H}: the streets to know`]),
  desc: (x) => {
    const g = streetGroups(x.rows);
    return [`${x.Noun} near ${x.c.n}, by street: ${g[0].rows.length} on ${g[0].name}, ${g[1].rows.length} on ${g[1].name}. Addresses and distances for each.`,
      `The streets with ${x.noun} near ${x.short}: ${g[0].name} and ${g[1].name} lead. ${fmt(x.n)} within a mile, listed by street.`];
  },
  body(x) {
    const G = streetGroups(x.rows);
    const multi = G.filter((g) => g.rows.length >= 2), single = G.filter((g) => g.rows.length === 1);
    const exact = x.p.st.length ? `Counting every one within a mile, ${listSentence(x.p.st.map(([s, k], i) => (i ? `${esc(s)} has ${fmt(k)}` : `${esc(s)} has ${fmt(k)} of the ${fmt(x.n)}`)))}.` : "";
    const lede = choose(x, "lede", [
      `${esc(multi[0].name)} has the most on this list (${multi[0].rows.length}), then ${esc(multi[1].name)} (${multi[1].rows.length}). ${exact}`,
      `Two streets carry most of the ${esc(x.noun)} near ${esc(x.short)}: ${esc(multi[0].name)} and ${esc(multi[1].name)}. ${exact}`,
    ]);
    const main = sec(choose(x, "h2", [`${esc(x.Noun)} by street`, `Street by street near ${esc(x.short)}`, `Where on the map`]), shownNote(x),
      multi.map((g) => {
        const near = g.rows.reduce((a, q) => (q.mi < a.mi ? q : a));
        return `
      <h3>${esc(g.name)} <span class="band">· ${g.rows.length}, the nearest ${milesNum(near.mi)} mi ${near.d8}</span></h3>${spots(g.rows.map((q) => item(x, q)))}`;
      }).join("") + (single.length ? `
      <h3>${choose(x, "h3s", ["One each on other streets", "Single spots elsewhere", "Everywhere else"])}</h3>${spots(single.map((g) => item(x, g.rows[0], [g.rows[0].d8])))}` : "")) +
      (x.far.length ? sec("Farther out", `Past a mile: ${listSentence(x.far.map((q) => `${plain(q)}${realStreet(q.street) ? ` on ${esc(q.street)}` : ""} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all, `The streets with ${x.noun} near ${x.c.n}`)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 5. Corridor: one street holds most of them. */
const corridorOf = (x) => { const g = streetGroups(x.rows)[0]; return g && g.rows.length >= 3 && g.rows.length >= x.rows.length / 2 ? g : null; };
F.corridor = {
  fit: (x) => !!corridorOf(x),
  title: (x, who) => { const g = corridorOf(x); return [`${x.L} Near ${who}: ${g.rows.length} on ${g.name}`, `${x.L} Near ${who}, Along ${g.name}`, `${x.L} Near ${who}`]; },
  h1: (x, H) => `${H}: mostly on ${esc(corridorOf(x).name)}`,
  desc: (x) => { const g = corridorOf(x); return [`${g.rows.length} of ${allWord(x)} ${x.noun} near ${x.c.n} are on ${g.name}. Where the strip starts, where it ends, and the ones off it.`,
    `${x.Noun} near ${x.short} line up on ${g.name}: ${g.rows.length} of them, by house number, with the rest nearby.`]; },
  body(x) {
    const g = corridorOf(x);
    const byNo = g.rows.filter((q) => q.hn != null).sort((a, b) => a.hn - b.hn);
    const lo = byNo[0], hi = byNo[byNo.length - 1];
    const span = lo && hi && lo !== hi ? r1(between(lo, hi)) : 0;
    const nearEnd = lo && hi ? (lo.mi <= hi.mi ? lo : hi) : g.rows[0];
    const exactSt = x.p.st.find(([s]) => streetKey(s) === streetKey(g.name));
    const lede = `${g.rows.length} of ${allWord(x)} are on ${esc(g.name)}${exactSt && !x.isFull ? ` (${fmt(exactSt[1])} of the ${fmt(x.n)} within a mile, counting them all)` : ""}.` +
      `${lo && hi && lo !== hi ? ` They run from number ${lo.hn} to ${hi.hn}, ${span < 0.1 ? "under a tenth of a mile" : `about ${miles(span)}`} end to end; the end nearer campus is ${nearEnd === lo ? "the low" : "the high"} numbers, ${miles(nearEnd.mi)} away.` : ""}`;
    const off = x.rows.filter((q) => !g.rows.includes(q));
    const main = sec(choose(x, "h2", [`Along ${esc(g.name)}`, `${esc(g.name)}, by house number`, `The ${esc(g.name)} strip`]), shownNote(x),
      spots(g.rows.map((q) => item(x, q, [q.d8 && q.mi >= 0.1 ? `${q.d8} of campus` : null])))) +
      (off.length ? sec(choose(x, "h2o", [`Off ${esc(g.name)}`, `Not on ${esc(g.name)}`, "On other streets"]),
        `${Words(off.length)} ${isAre(off.length)} elsewhere${off[0] ? `, the closest ${esc(off[0].n)} at ${miles(off[0].mi)}` : ""}.`, spots(off.map((q) => item(x, q)))) : "") +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all, `${x.Noun} along ${g.name} near ${x.c.n}`)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 6. Clusters: where they bunch together. */
function clustersOf(x, cut = 0.15) {
  const rows = x.rows;
  const parent = rows.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    if (between(rows[i], rows[j]) <= cut) parent[find(i)] = find(j);
  }
  const m = new Map();
  rows.forEach((q, i) => { const k = find(i); if (!m.has(k)) m.set(k, []); m.get(k).push(q); });
  return [...m.values()].sort((a, b) => b.length - a.length || a[0].mi - b[0].mi);
}
F.clusters = {
  fit: (x) => { const cs = clustersOf(x).filter((g) => g.length >= 2); return cs.length >= 2 || (cs[0] && cs[0].length >= 3 && cs[0].length < x.rows.length); },
  title: (x, who) => [`${x.L} Near ${who}: Where They Cluster`, `${x.L} Near ${who}, Pocket by Pocket`, `${x.L} Near ${who} in Clusters`],
  h1: (x, H) => choose(x, "h1", [`${H}: where they cluster`, `${H}, pocket by pocket`]),
  desc: (x) => { const cs = clustersOf(x).filter((g) => g.length >= 2); return [`${x.Noun} near ${x.c.n} come in ${words(cs.length)} ${cs.length === 1 ? "cluster" : "clusters"}, the biggest with ${cs[0].length}. Where each one is, and what is in it.`,
    `Where ${x.noun} bunch up near ${x.short}: ${cs.length} pockets of two or more within a few hundred yards of each other. Addresses and distances.`]; },
  body(x) {
    const cs = clustersOf(x);
    const groups = cs.filter((g) => g.length >= 2), solo = cs.filter((g) => g.length === 1).map((g) => g[0]);
    const centre = (g) => { const lat = g.reduce((a, q) => a + q.lat, 0) / g.length, lng = g.reduce((a, q) => a + q.lng, 0) / g.length;
      const v = xy(x.c, { lat, lng }); return { d: r1(Math.hypot(...v)), dir: COMPASS8[Math.round(degOf(v) / 45) % 8] }; };
    const anchor = (g) => { const sg = streetGroups(g)[0]; return sg && sg.rows.length >= 2 ? sg.name : (realStreet(g[0].street) ? g[0].street : g[0].st); };
    const lede = `${Words(groups.length)} ${groups.length === 1 ? "cluster holds" : "clusters hold"} ${groups.reduce((a, g) => a + g.length, 0)} of ${allWord(x)}: places within about 250 yards of another on the list.` +
      `${solo.length ? ` ${Words(solo.length)} ${solo.length === 1 ? "stands" : "stand"} on ${solo.length === 1 ? "its" : "their"} own.` : ""}`;
    const main = sec(choose(x, "h2", ["Where they bunch up", `The pockets near ${esc(x.short)}`, "Clusters on the map"]), shownNote(x),
      groups.map((g, i) => { const ce = centre(g); return `
      <h3>${choose(x, `c${i}`, ["Around", "Near", "On"])} ${esc(anchor(g))} <span class="band">· ${g.length}, ${ce.d < 0.1 ? "at campus" : `${milesNum(ce.d)} mi ${ce.dir}`}</span></h3>${spots(g.map((q) => item(x, q)))}`; }).join("")) +
      (solo.length ? sec(choose(x, "h2s", ["On their own", "The loners", "Standing apart"]), "", spots(solo.map((q) => item(x, q, [q.d8])))) : "") +
      (x.far.length ? sec("A mile and more", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi ${q.d8})`))}.`) : "") +
      `${mapOf(x, x.all, `Clusters of ${x.noun} near ${x.c.n}`)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 7. Local or chain. */
F.chains = {
  fit: (x) => x.indie.length >= 2 && x.chains.length >= 2,
  title: (x, who) => [`${x.L} Near ${who}: Local Spots and Chains`, `${x.L} Near ${who}, Local or Chain`, `Local and Chain ${x.L} Near ${who}`],
  h1: (x, H) => choose(x, "h1", [`${H}: local spots and chains`, `${H}, local or chain`]),
  desc: (x) => [`${indieWords(x, { of: ` ${x.noun} within a mile of ${x.c.n}` })}${INDIE.get(x.p.food) == null ? "" : x.n <= 12 ? ` (${x.loc}%, against ${INDIE.get(x.p.food)}% near campuses overall)` : `, against ${INDIE.get(x.p.food)}% near campuses overall`}. Both lists.`,
    `Local or chain: ${x.noun} near ${x.short}, split in two. ${x.indie.length} independent and ${x.chains.length} chain locations listed.`],
  body(x) {
    const all = INDIE.get(x.p.food);
    const lede = choose(x, "lede", [
      `${indieWords(x, { of: " within a mile" })}.${all != null ? ` Across every campus with ${an(x.inS)} ${esc(x.inS)} page, the share is ${all}%, so ${esc(x.short)} has ${x.loc > all + 5 ? "more local places than most" : x.loc < all - 5 ? "more chains than most" : "about the usual mix"}.` : ""}`,
      `Independent or chain? Near ${esc(x.short)}, ${x.loc}% are independent${all != null ? ` (the figure for campuses overall: ${all}%)` : ""}.`,
    ]);
    const box = (h, qs) => `<div class="vf-box"><h3>${h} <span class="band">· ${qs.length}</span></h3>
          <ul>${qs.map((q) => `<li>${plain(q)} · ${miles(q.mi)}<br><span class="addr">${streetLine(q)}</span></li>`).join("")}</ul></div>`;
    const firstIndie = x.indie[0], firstChain = x.chains[0];
    const main = sec(choose(x, "h2", ["Two lists", `Local and chain near ${esc(x.short)}`, "Split by owner"]),
      `${shownNote(x)} The closest independent is ${esc(firstIndie.n)} (${miles(firstIndie.mi)}); the closest chain, ${esc(chainName(firstChain.n, firstChain.loc))} (${miles(firstChain.mi)}).`.trim(), `
      <div class="vf-grid">
        ${box("Independent", x.indie)}
        ${box("Chains", x.chains)}
      </div>`) +
      sec(choose(x, "h2c", ["Which chains", "The chain names", "Chains by name"]), chainsWords(x.rows)) +
      (x.far.length ? sec("Farther out", `${listSentence(x.far.map((q) => `${plain(q)} (${q.chain ? "chain" : "independent"}, ${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 8. Independents first and foremost. */
F.independents = {
  fit: (x) => x.indie.length >= 4 && x.loc >= 60,
  title: (x, who) => [`Independent ${x.L} Near ${who}`, `Local ${x.L} Near ${who}`, `${x.L} Near ${who}: The Independents`],
  h1: (x, H) => choose(x, "h1", [`Independent ${esc(x.noun)} near ${esc(x.c.n)}`, `${H}: the independents`]),
  desc: (x) => [`The independent ${x.noun} near ${x.c.n}: ${x.indie.length} listed, with what is next door to each. ${indieWords(x, { of: " within a mile" })}.`,
    `${x.indie.length} independent ${x.noun} near ${x.short}, closest first, with addresses and their neighbors. Chains are listed after.`],
  body(x) {
    const lede = `${indieWords(x, { of: ` ${esc(x.noun)} within a mile of ${esc(x.short)}` })}. ${x.indie.length === x.rows.length ? `Every one listed here is.` : `Here are the ${words(x.indie.length)} on this list, then the chains.`}`;
    const main = sec(choose(x, "h2", [`The independents`, `Local ${esc(x.noun)}`, `Not a chain in sight`].slice(0, x.chains.length ? 2 : 3)), shownNote(x),
      spots(x.indie.map((q) => item(x, q, [nbText(q, x, { short: true }), webText(q) ? `site: ${webText(q)}` : null])))) +
      (x.chains.length ? sec(choose(x, "h2c", ["And the chains", "The chain locations", "Chains, for completeness"]), chainsWords(x.rows),
        spots(x.chains.map((q) => item(x, q)))) : "") +
      (x.far.length ? sec("Beyond a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi${q.chain ? ", chain" : ""})`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 9. Styles: grouped by what each listing calls itself. */
function stylesOf(x) {
  const m = new Map();
  for (const q of x.all) { if (!q.c) continue; if (!m.has(q.c)) m.set(q.c, []); m.get(q.c).push(q); }
  return [...m].sort((a, b) => b[1].length - a[1].length || a[1][0].mi - b[1][0].mi);
}
F.styles = {
  fit: (x) => stylesOf(x).filter(([, qs]) => qs.length >= 2).length >= 2,
  title: (x, who) => { const s = stylesOf(x); return [`${x.L} Near ${who}: ${s[0][0]}, ${s[1][0]} and More`, `${x.L} Near ${who}, by Style`, `${x.L} Near ${who} by Kind`]; },
  h1: (x, H) => `${H}, by style`,
  desc: (x) => { const s = stylesOf(x); return [`${x.Noun} near ${x.c.n} by style: ${listSentence(s.slice(0, 4).map(([t, qs]) => `${t} (${qs.length})`))}. Addresses and distances.`,
    `${s.length} styles of ${x.inS} near ${x.short}, from ${s[0][0]} to ${s[s.length - 1][0]}. Each with the places that serve it.`]; },
  body(x) {
    const S = stylesOf(x);
    const lede = `What the listings call themselves: ${listSentence(S.map(([t, qs]) => `${esc(labelWord(t))} (${qs.length})`))}.`;
    const main = S.map(([t, qs]) => sec(`${esc(t)} <span class="band">· ${qs.length}</span>`,
      qs.length > 1 ? `The nearest is ${esc(qs[0].n)}, ${miles(qs[0].mi)} ${qs[0].mi >= 0.1 ? qs[0].d8 : "from campus"}.` : "",
      spots(qs.map((q) => item(x, q))))).join("") +
      `${para(shownNote(x))}${mapOf(x, x.all)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 10. Towns or ZIP codes. */
function placesBy(x) {
  const town = (q) => townCase(q.loc);
  const towns = new Set(x.all.map(town).filter(Boolean));
  const by = towns.size >= 2 ? "town" : "zip";
  const m = new Map();
  for (const q of x.all) { const k = by === "town" ? town(q) : q.zip; if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(q); }
  return { by, groups: [...m].sort((a, b) => b[1].length - a[1].length || a[1][0].mi - b[1][0].mi) };
}
F.towns = {
  fit: (x) => { const { groups } = placesBy(x); return groups.length >= 2 && groups.filter(([, qs]) => qs.length >= 2).length >= 1 && x.all.length >= 5; },
  title: (x, who) => { const { by, groups } = placesBy(x);
    return [by === "town" ? `${x.L} Near ${who}: ${groups[0][0]} and ${groups[1][0]}` : null, `${x.L} Near ${who} by ${by === "town" ? "Town" : "ZIP Code"}`, `${x.L} Near ${who}`]; },
  h1: (x, H) => `${H}, ${placesBy(x).by === "town" ? "town by town" : "by ZIP code"}`,
  desc: (x) => { const { by, groups } = placesBy(x);
    return [`${x.Noun} near ${x.c.n} across ${groups.length} ${by === "town" ? "towns" : "ZIP codes"}: ${listSentence(groups.slice(0, 3).map(([k, qs]) => `${k} (${qs.length})`))}. Addresses included.`,
      `Where the ${x.noun} near ${x.short} are, ${by === "town" ? "town" : "ZIP code"} by ${by === "town" ? "town" : "ZIP code"}, with the nearest in each.`]; },
  body(x) {
    const { by, groups } = placesBy(x);
    const what = by === "town" ? "town" : "ZIP code";
    const lede = `${cap(words(groups.length))} ${what}s share the ${esc(x.noun)} listed for ${esc(x.short)}; ${esc(groups[0][0])} has the most, ${groups[0][1].length}.`;
    const tbl = table([cap(what), "Listed", "Nearest", "Distance"], groups.map(([k, qs]) => [esc(k), qs.length, plain(qs[0]), miles(qs[0].mi)]));
    const main = sec(choose(x, "h2", [`By ${what}`, `${cap(what)} by ${what}`, `Across the ${what} lines`]), shownNote(x), tbl) +
      groups.map(([k, qs]) => `
      <h3>${esc(k)}</h3>${spots(qs.map((q) => item(x, q)))}`).join("") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 11. Route: one walk past them, nearest next each time. */
function routeOf(x) {
  const pool = x.rows.filter((q) => q.mi <= 0.8).slice(0, 8);
  const at = { lat: x.c.lat, lng: x.c.lng };
  const order = [];
  let here = at;
  const left = [...pool];
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((q, i) => { const d = between(here, q); if (d < bd) { bd = d; bi = i; } });
    here = left.splice(bi, 1)[0];
    order.push(here);
  }
  /* Then untangle it (2-opt): reverse any stretch that makes the loop shorter. */
  let pts = [at, ...order, at];
  const len = (ps) => ps.slice(1).reduce((t, q, i) => t + between(ps[i], q), 0);
  for (let pass = 0, better = true; better && pass < 20; pass++) {
    better = false;
    for (let i = 1; i < pts.length - 2; i++) for (let j = i + 1; j < pts.length - 1; j++) {
      const cand = [...pts.slice(0, i), ...pts.slice(i, j + 1).reverse(), ...pts.slice(j + 1)];
      if (len(cand) < len(pts) - 1e-9) { pts = cand; better = true; }
    }
  }
  const stops = pts.slice(1, -1).map((q, i) => {
    const prev = pts[i];
    return { q, leg: r1(between(prev, q)), dir: COMPASS8[Math.round(degOf(xy(prev, q)) / 45) % 8] };
  });
  const back = r1(between(pts[pts.length - 2], at));
  const total = r1(stops.reduce((t, st) => t + st.leg, 0) + back);
  return { stops, back, total };
}
F.route = {
  fit: (x) => x.rows.filter((q) => q.mi <= 0.8).length >= 3,
  title: (x, who) => { const r = routeOf(x); return [`A Walk Past ${r.stops.length} ${x.L} Spots Near ${who}`, `${x.L} Near ${who}: One Walk, ${r.stops.length} Stops`, `${x.L} Near ${who}, on One Walk`]; },
  h1: (x, H) => `${H}: one walk past ${routeOf(x).stops.length}`,
  desc: (x) => { const r = routeOf(x); return [`One walk from ${x.c.n} past ${r.stops.length} ${x.noun}: ${mis(r.total)} there and back, stop by stop, with addresses.`,
    `${r.stops.length} ${x.noun} near ${x.short} on a single ${r.total}-mile loop, in the order that keeps the walk shortest.`]; },
  body(x) {
    const r = routeOf(x);
    const lede = choose(x, "lede", [
      `One loop from campus past ${words(r.stops.length)} of them, in the order that keeps the walk shortest: ${mis(r.total)} back to where you started, about ${minWord(mins(r.total))} on foot without stopping.`,
      `${Words(r.stops.length)} stops, ${mis(r.total)}, about ${minWord(mins(r.total))} of walking: the shortest loop we could find from campus past the ones within 0.8 miles.`,
    ]);
    const ol = `
      <ol class="vf-time">
        ${r.stops.map((s, i) => `<li><b>${i ? `${s.leg < 0.1 ? "A few steps" : `${s.leg} mi`} ${s.leg < 0.1 ? "on" : s.dir}` : `${s.leg < 0.1 ? "Right by campus" : `${s.leg} mi ${s.dir} of campus`}`}</b> · ${plain(s.q)} <span class="addr">${streetLine(s.q)}</span>${s.q.ex.nb ? `<br>${choose(x, `nb${i}`, ["Next to it:", "Beside it:", "Its neighbor:"])} ${nbText(s.q, x, { short: true }).replace(/^next to /, "")}` : ""}</li>`).join("\n        ")}
        <li><b>${r.back} mi back</b> · to campus</li>
      </ol>`;
    const off = x.rows.filter((q) => !r.stops.some((s) => s.q === q));
    const main = sec(choose(x, "h2", ["The walk", "Stop by stop", `A loop from ${esc(x.short)}`]),
      choose(x, "rnote", ["Distances between stops are straight lines; the streets decide the real path.", "Each leg is measured as the crow flies, so allow a little extra."]), ol) +
      (off.length ? sec(choose(x, "h2o", ["Not on the walk", "Farther than the loop", "Also within a mile"]), `${shownNote(x)}`.trim(), spots(off.map((q) => item(x, q, [q.d8])))) : para(shownNote(x))) +
      (x.far.length ? sec("Past the mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all, `The ${noun2(x, x.all.length)} on and off the walk from ${x.c.n}`)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 12. Next door: what else is within a few hundred feet of each. */
F.nextdoor = {
  fit: (x) => x.rows.filter((q) => q.ex.nb).length >= 3,
  title: (x, who) => [`${x.L} Near ${who} and What's Next Door`, `${x.L} Near ${who}: Their Neighbors`, `${x.L} Near ${who}, With Neighbors`],
  h1: (x, H) => `${H}, and what is next door`,
  desc: (x) => { const k = x.rows.filter((q) => q.ex.nb).length; return [`${k} of ${allWord(x)} ${x.noun} near ${x.c.n} have another place to eat within ${NB_FEET} feet. Each one, and what is beside it.`,
    `${x.Noun} near ${x.short} and their neighbors: what else is within ${NB_FEET} feet of each, for when the group wants different things.`]; },
  body(x) {
    const withNb = x.rows.filter((q) => q.ex.nb);
    const busiest = withNb.reduce((a, q) => (q.ex.nb > a.ex.nb ? q : a));
    const lede = `${withNb.length} of ${allWord(x)} have at least one other place to eat within ${NB_FEET} feet. ${esc(busiest.n)} has the most company: ${nn({ one: "other place", noun: "others" }, busiest.ex.nb)} that close${busiest.ex.nk && busiest.ex.nk.length ? `, mostly ${listSentence(busiest.ex.nk.slice(0, 2).map(([l]) => esc(labelWord(l))))}` : ""}.`;
    const main = sec(choose(x, "h2", ["Each one and its neighbors", "Who is next door", `${esc(x.Noun)} with company`]), shownNote(x),
      spots(x.rows.map((q) => item(x, q, [q.ex.nb ? nbText(q, x) : choose(x, `nn${q.n}`, ["nothing else within " + NB_FEET + " feet", "on its own", "no close neighbors"])])))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi${q.ex.nb ? `, ${words(q.ex.nb)} ${q.ex.nb === 1 ? "neighbor" : "neighbors"}` : ""})`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 13. Share of the food scene. */
function shareOf(x) {
  const sc = x.sc;
  if (!sc || sc.r !== 1 || !sc.n || sc.n < x.n || !sc.top || sc.top.length < 5) return null;
  const at = sc.top.findIndex((t) => t[1] === x.p.food);
  if (at >= 0 && sc.top[at][2] !== x.n) return null;
  return { sc, at };
}
F.share = {
  fit: (x) => !!shareOf(x),
  title: (x, who) => { const s = shareOf(x); const pc = pct(x.n, s.sc.n); return [`${x.L} Near ${who}: ${pc}% of the Food`, `${x.L} Near ${who} and the Rest of the Menu`, `${x.L} Near ${who}`]; },
  h1: (x, H) => `${H}: its share of the food`,
  desc: (x) => { const s = shareOf(x); return [`${cap(nn(x, x.n))} out of ${fmt(s.sc.n)} places to eat within a mile of ${x.c.n}: ${pct(x.n, s.sc.n)}%. How that compares with the other kinds.`,
    `How much of the food near ${x.short} is ${x.inS}: ${fmt(x.n)} of ${fmt(s.sc.n)} places within a mile, with the full list.`]; },
  body(x) {
    const { sc, at } = shareOf(x);
    const rows = sc.top.slice(0, 8).map(([l, g, k]) => [esc(l), k, g === x.p.food]);
    if (at < 0 || at >= 8) rows.push([`${esc(x.SL)} (this page)`, x.n, true]);
    const lede = `${cap(nn(x, x.n))} out of ${fmt(sc.n)} places to eat within a mile of ${esc(x.short)}: ${pct(x.n, sc.n)}%.` +
      `${at >= 0 ? ` That makes ${esc(x.inS)} the ${at === 0 ? "most common" : `${ord(at + 1)} most common`} kind listed there.` : ""}`;
    const main = sec(choose(x, "h2", ["Against everything else", "The menu within a mile", "Kinds of food within a mile"]),
      choose(x, "bnote", [`The most common kinds of food listed within a mile of ${esc(x.short)}, by count.`, `What the ${fmt(sc.n)} places within a mile call themselves, most common first.`]),
      bars(["Kind of food", "Places"], rows)) +
      sec(choose(x, "h2l", [`The ${esc(x.noun)}`, `${esc(x.Noun)}, closest first`, "The list"]), shownNote(x), spots(x.rows.map((q) => item(x, q, [q.d8])))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 14. This food against the campus's other food pages. */
F.campusmix = {
  fit: (x) => x.siblings.length >= 2,
  title: (x, who) => [`${x.L} Near ${who}, Against the Other Food`, `${x.L} vs Other Food Near ${who}`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}, next to the other food there`,
  desc: (x) => [`${x.Noun} near ${x.c.n} next to its ${listSentence(x.siblings.map((o) => inSentence(sentenceLabel(o.food))))}: counts within a mile, a short walk and how many are local.`,
    `How ${x.inS} near ${x.short} compares with ${listSentence(x.siblings.map((o) => inSentence(sentenceLabel(o.food))))} there, side by side, with the full list.`],
  body(x) {
    const me = { ...x.p, me: true };
    const list = [me, ...x.siblings].sort((a, b) => b.n - a.n);
    const tbl = table(["Food", "Within a mile", "Within half a mile", "Independent", "Closest"], list.map((o) => [
      o.me ? `<b>${esc(sentenceLabel(o.food))}</b>` : `<a href="${urlPath(o)}">${esc(sentenceLabel(o.food))}</a>`,
      fmt(o.n), fmt(o.w), `${o.loc}%`, o.places[0] ? miles(o.places[0].mi) : "—"]));
    const pos = list.indexOf(me);
    const other = list[pos === 0 ? 1 : 0];
    const lede = `${esc(x.short)} has ${list.length} food pages. ${esc(x.SL)} ${pos === 0 ? "leads" : `is ${ord(pos + 1)} of the ${list.length}`}, with ${fmt(x.n)} within a mile; ` +
      `the ${pos === 0 ? "next" : "top"} count is ${fmt(other.n)}, for ${esc(inSentence(sentenceLabel(other.food)))}.`;
    const main = sec(choose(x, "h2", ["Side by side", `${esc(x.short)}'s food pages compared`, "How the counts line up"]),
      choose(x, "tnote", ["Counts are every listing within the distance, not only the ones shown on each page.", "Each row counts all the listings in range; the closest is the nearest one on that page."]), tbl) +
      sec(choose(x, "h2l", [`The ${esc(x.noun)}`, `${esc(x.Noun)} near ${esc(x.short)}`, "This page's list"]), shownNote(x), spots(x.rows.map((q) => item(x, q)))) +
      (x.far.length ? sec("Farther out", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main, skipSiblings: true };
  },
};

/* 15. National rank among campuses with this food's page. */
F.rank = {
  fit: (x) => (BY_FOOD.get(x.p.food) || []).length >= 25,
  title: (x, who) => { const r = rankOf(x); return [`${x.L} Near ${who}: ${ord(r.rank)} of ${r.N} Campuses`, `${x.L} Near ${who} vs Other Campuses`, `${x.L} Near ${who}`]; },
  h1: (x, H) => `${H}: how it ranks`,
  desc: (x) => { const r = rankOf(x); return [`${x.c.n} ranks ${ord(r.rank)} of ${r.N} campuses for ${x.noun} within a mile, with ${fmt(x.n)}; the typical campus has ${fmt(r.med)}. The list included.`,
    `${fmt(x.n)} ${x.noun} within a mile of ${x.short}, ${ord(r.rank)}${r.tied ? " (tied)" : ""} of ${r.N} campuses Savor Scout counts. Where it sits, and each place.`]; },
  body(x) {
    const r = rankOf(x);
    const i = r.xs.findIndex((o) => o.campus === x.p.campus);
    const pick = [...new Set([0, 1, 2, Math.max(0, i - 2), Math.max(0, i - 1), i, i + 1, i + 2].filter((k) => k >= 0 && k < r.xs.length))].sort((a, b) => a - b);
    const rows = pick.map((k) => { const o = r.xs[k], oc = CAMPUS.get(o.campus);
      const rk = 1 + r.xs.filter((z) => z.n > o.n).length;
      return [`${ord(rk)} · ${k === i ? esc(shortOf(oc)) : `<a href="${urlPath(o)}">${esc(shortOf(oc))}</a>`}<small>${esc(oc.c)}, ${esc(oc.r)}</small>`, o.n, k === i]; });
    const lede = `${esc(x.short)} is ${ord(r.rank)}${r.tied ? " (tied)" : ""} of ${r.N} campuses with a Savor Scout ${esc(x.inS)} page, counting ${esc(x.noun)} within a mile: ${fmt(x.n)}, against ${fmt(r.med)} at the typical one.`;
    const main = sec(choose(x, "h2", ["Where it ranks", `${esc(x.short)} against ${r.N} campuses`, "The ranking around it"]),
      choose(x, "rnote", ["The top three, then the campuses either side of this one.", "The leaders and this campus's neighbors in the count."]),
      bars(["Campus", `${esc(x.Noun)} within a mile`], rows)) +
      sec(choose(x, "h2l", [`The ${fmt(x.n)} near ${esc(x.short)}`, "The list behind the number", `${esc(x.Noun)} here`]), shownNote(x), spots(x.rows.map((q) => item(x, q)))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 16. Against the other campuses in the state. */
const inState = (x) => (BY_FOOD.get(x.p.food) || []).filter((o) => CAMPUS.get(o.campus).r === x.c.r);
F.state = {
  fit: (x) => inState(x).length >= 4,
  title: (x, who) => [`${x.L} Near ${who}: How It Compares in ${x.state}`, `${x.L} Near ${who} and Across ${x.state}`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}, against the rest of ${esc(x.state)}`,
  desc: (x) => { const xs = inState(x); const k = 1 + xs.filter((o) => o.n > x.n).length;
    return [`${x.c.n} is ${ord(k)} of ${xs.length} ${x.state} campuses for ${x.noun} within a mile, with ${fmt(x.n)}. The others, and the list.`,
      `${x.Noun} near ${x.short} against ${xs.length - 1} other ${x.state} campuses: ${ord(k)} by count within a mile, with addresses.`]; },
  body(x) {
    const xs = inState(x);
    const k = 1 + xs.filter((o) => o.n > x.n).length;
    const shown = xs.slice(0, 8);
    if (!shown.some((o) => o.campus === x.p.campus)) shown.push(xs.find((o) => o.campus === x.p.campus));
    const tbl = table(["Campus", "Within a mile", "Within half a mile", "Independent"], shown.map((o) => { const oc = CAMPUS.get(o.campus);
      return [o.campus === x.p.campus ? `<b>${esc(shortOf(oc))}</b>` : `<a href="${urlPath(o)}">${esc(shortOf(oc))}</a>`, fmt(o.n), fmt(o.w), `${o.loc}%`]; }));
    const lede = `Of the ${xs.length} ${esc(x.state)} campuses with ${an(x.inS)} ${esc(x.inS)} page, ${esc(x.short)} is ${ord(k)} by count within a mile (${fmt(x.n)}). ${esc(shortOf(CAMPUS.get(xs[0].campus)))} leads with ${fmt(xs[0].n)}.`;
    const main = sec(choose(x, "h2", [`In ${esc(x.state)}`, `${esc(x.state)} campuses compared`, "Across the state"]),
      xs.length > shown.length ? `The top ${shown.length - (shown.length > 8 ? 1 : 0)} of ${xs.length}${shown.length > 8 ? `, and ${esc(x.short)}` : ""}.` : "", tbl) +
      sec(choose(x, "h2l", [`Near ${esc(x.short)}`, "The list", `${esc(x.Noun)} near ${esc(x.short)}`]), shownNote(x), spots(x.rows.map((q) => item(x, q, [q.d8])))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 17. The same food at the closest campuses, and the places they share. */
F.nearby = {
  fit: (x) => nearSame(x, 5, 20).length >= 2,
  title: (x, who) => { const ns = nearSame(x, 5, 20); return [`${x.L} Near ${who} and ${shortOf(ns[0].oc)}`, `${x.L} Near ${who} and Nearby Campuses`, `${x.L} Near ${who}`]; },
  h1: (x, H) => `${H}, and at the campuses around it`,
  desc: (x) => { const ns = nearSame(x, 5, 20); return [`${x.Noun} near ${x.c.n} next to ${ns.length} nearby campuses, ${shortOf(ns[0].oc)} the closest (${ns[0].d} mi). Counts, and which places they share.`,
    `Compare ${x.inS} near ${x.short} with ${listSentence(ns.slice(0, 3).map((e) => shortOf(e.oc)))}: counts within a mile and the listings in common.`]; },
  body(x) {
    const ns = nearSame(x, 5, 20);
    const tbl = table(["Campus", "Apart", "Within a mile", "Within half a mile", "Listed on both"], [
      [`<b>${esc(x.short)}</b>`, "—", fmt(x.n), fmt(x.w), "—"],
      ...ns.map(({ o, oc, d }) => [`<a href="${urlPath(o)}">${esc(shortOf(oc))}</a>`, `${d} mi`, fmt(o.n), fmt(o.w), fmt(shared(x, o))])]);
    const most = ns.reduce((a, e) => (shared(x, e.o) > shared(x, a.o) ? e : a));
    const sh = shared(x, most.o);
    const lede = `${esc(shortOf(ns[0].oc))} is ${miles(ns[0].d)} away and has ${fmt(ns[0].o.n)} ${esc(noun2(x, ns[0].o.n))} within a mile, against ${fmt(x.n)} here.` +
      (sh ? ` ${esc(shortOf(most.oc))} shares ${words(sh)} of the places listed here.` : ` None of the places listed here is on a nearby campus's list.`);
    const main = sec(choose(x, "h2", ["The campuses around it", `${esc(x.SL)} at nearby campuses`, "Neighboring campuses compared"]),
      choose(x, "nnote", ["Counts within a mile of each campus; \"listed on both\" is how many places on this page are also on that campus's page.", "Each campus counted the same way, within a mile; the last column is the overlap with this page."]), tbl) +
      sec(choose(x, "h2l", [`Near ${esc(x.short)}`, "This campus's list", `${esc(x.Noun)} here`]), shownNote(x), spots(x.rows.map((q) => item(x, q)))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main, skipNear: true };
  },
};

/* 18. One table with everything. */
F.table = {
  fit: (x) => x.rows.length >= 5,
  title: (x, who) => [`${x.L} Near ${who}: Addresses and Distances`, `${x.L} Near ${who}, in One Table`, `${x.L} Near ${who}: The Table`],
  h1: (x, H) => `${H}, in one table`,
  desc: (x) => [`${cap(allWord(x))} ${x.noun} near ${x.c.n} in one table: address, distance, minutes on foot, direction and whether it is a chain.`,
    `Every ${x.one} listed near ${x.short} side by side: where it is, how far, which way and who runs it. ${fmt(x.n)} within a mile.`],
  body(x) {
    const head = ["Place", "Address", "Distance", "On foot", "Direction", "Owner"];
    const row = (q) => [plain(q), streetLine(q), miles(q.mi), `${q.m} min`, q.mi < 0.1 ? "at campus" : q.d8, q.chain ? "chain" : "independent"];
    const sites = x.rows.filter((q) => q.site).length;
    const lede = `${cap(allWord(x))} ${esc(x.noun)} within a mile of ${esc(x.c.n)}, closest first. ${indieWords(x)}; ${sites ? `${kOf(sites, x.rows.length)} listed ${sites === 1 ? "gives" : "give"} a website` : "none listed gives a website"}.`;
    const main = sec(choose(x, "h2", ["The table", `${esc(x.Noun)} near ${esc(x.short)}`, "Everything in one place"]),
      `${shownNote(x)} ${choose(x, "tnote", ["Minutes are a straight line at 3 mph.", "Walking minutes assume 3 mph in a straight line."])}`.trim(),
      table(head, x.rows.map(row))) +
      (x.far.length ? sec("One to three miles out", "", table(head, x.far.map(row))) : "") +
      (sites ? sec(choose(x, "h2w", ["Websites listed", "Where to check before you go"]),
        `${listSentence(x.rows.filter((q) => q.site).map((q) => `${esc(q.n)} (${webText(q)})`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 19. Map first, with a numbered key. */
function numberedMap(x, rows) {
  const pts = rows.filter((q) => q.lat && q.lng);
  if (pts.length < 3) return "";
  const far = Math.max(...pts.map((q) => Math.hypot(q.ex_, q.ny)));
  const RINGS = [0.25, 0.5, 1, 2, 3, 5];
  const R = RINGS.find((v) => v >= far * 1.02) || Math.ceil(far);
  const S = 100 / R;
  const rings = RINGS.filter((v) => v <= R && v >= R / 8);
  const lab = { 0.25: "¼ mi", 0.5: "½ mi" };
  /* Each number beside its dot, on the first side that does not cover another
     number, a dot, the centre or a ring label. */
  const taken = [{ x: -9, y: -6, w: 18, h: 26 }, { x: -110, y: -112, w: 24, h: 10 },
    ...rings.map((v) => ({ x: -12, y: -v * S - 10, w: 24, h: 10 }))];
  const dotsAt = pts.map((q) => ({ x: q.ex_ * S, y: -q.ny * S }));
  const hit = (b) => taken.some((t) => b.x < t.x + t.w && b.x + b.w > t.x && b.y < t.y + t.h && b.y + b.h > t.y) ||
    dotsAt.some((d) => d.x > b.x - 2.6 && d.x < b.x + b.w + 2.6 && d.y > b.y - 2.6 && d.y < b.y + b.h + 2.6);
  const marks = pts.map((q, i) => {
    const px = r1(q.ex_ * S), py = r1(-q.ny * S);
    const w = String(i + 1).length * 5 + 1, h = 8;
    const tries = [[4, -4], [-4 - w, -4], [-w / 2, -12], [-w / 2, 4], [4, 4], [-4 - w, 4], [4, -12], [-4 - w, -12]]
      .map(([dx, dy]) => ({ x: Math.max(-118, Math.min(118 - w, px + dx)), y: Math.max(-118, Math.min(110, py + dy)), w, h }));
    const spot = tries.find((t) => !hit(t)) || tries[0];
    taken.push(spot);
    return `<path class="d${q.mi <= 0.25 ? 1 : q.mi <= 0.5 ? 2 : 3}" d="M${px} ${py}h0"/><text class="nn" x="${r1(spot.x)}" y="${r1(spot.y + 7)}">${i + 1}</text>`;
  }).join("");
  const k = [pts.filter((q) => q.mi <= 0.25).length, pts.filter((q) => q.mi > 0.25 && q.mi <= 0.5).length, pts.filter((q) => q.mi > 0.5).length];
  return `
      <figure class="map">
        <svg viewBox="-120 -120 240 240" role="img" aria-labelledby="nmap-t nmap-d" xmlns="http://www.w3.org/2000/svg">
          <title id="nmap-t">${esc(`Numbered map of the ${pts.length} ${noun2(x, pts.length)} near ${x.c.n}`)}</title>
          <desc id="nmap-d">${esc(`Each place is numbered by distance from campus, closest first; the key below gives the name and address for each number.`)}</desc>
          ${rings.map((v) => `<circle class="rg" r="${r1(v * S)}"/><text class="rl" x="0" y="${r1(-v * S - 2)}">${lab[v] || `${v} mi`}</text>`).join("")}
          ${marks}
          <path class="ctr" d="M0 -5L5 0L0 5L-5 0Z"/><text class="cl" x="0" y="15">Campus</text>
          <text class="nn" x="-108" y="-104">N ↑</text>
        </svg>
        <figcaption>Numbers match the key below.
          ${[[k[0], "within a quarter mile"], [k[1], "a quarter to half a mile"], [k[2], "farther"]]
            .map(([n, w], i) => (n ? `<span class="k k${i + 1}"></span>${n} ${w}` : "")).filter(Boolean).join("\n          ")}
        </figcaption>
      </figure>`;
}
F.mapkey = {
  fit: (x) => x.all.length >= 5,
  title: (x, who) => [`Map of ${x.L} Near ${who}`, `${x.L} Near ${who}: A Numbered Map`, `${x.L} Near ${who}, Mapped`],
  h1: (x, H) => `${H}, mapped`,
  desc: (x) => [`A numbered map of ${x.all.length} ${x.noun} around ${x.c.n}, with a key: name, distance and direction for each. ${fmt(x.n)} within a mile.`,
    `${x.Noun} near ${x.short} on one map, numbered closest first, with the address and direction of each.`],
  body(x) {
    const lede = choose(x, "lede", [
      `Numbered from the closest out: ${esc(x.all[0].n)} is number one, ${miles(x.all[0].mi)} from campus; number ${x.all.length} is ${miles(x.all[x.all.length - 1].mi)} out.`,
      `${x.all.length} on the map, numbered by distance. The first ${Math.min(3, x.all.length)} are within ${miles(x.all[Math.min(2, x.all.length - 1)].mi)}.`,
    ]);
    const key = `
      <ol>
        ${x.all.map((q) => `<li>${plain(q)} · ${miles(q.mi)}${q.mi >= 0.1 ? ` ${q.d8}` : ""} · <span class="addr">${streetLine(q)}</span>${q.chain ? " · chain" : ""}</li>`).join("\n        ")}
      </ol>`;
    const main = sec(choose(x, "h2", ["The map", `${esc(x.Noun)} on the map`, "Where each one is"]), shownNote(x), numberedMap(x, x.all)) +
      sec(choose(x, "h2k", ["Key", "The key", "By number"]), "", key) + `
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 20. Beyond walking: a page whose answer is mostly a drive or a bus. */
F.beyond = {
  fit: (x) => x.far.length >= 3,
  title: (x, who) => [`${x.L} Near ${who}: Walk, Bus or Drive`, `${x.L} Near ${who}, on Foot and by Car`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}: on foot, and a short drive out`,
  desc: (x) => [`${fmt(x.w)} ${noun2(x, x.w)} within a ten-minute walk of ${x.c.n}, ${fmt(x.n)} within a mile and ${fmt(x.n3)} within three. Which to walk to, which to drive to.`,
    `Near ${x.short}, ${fmt(x.n)} ${x.noun} are within a mile and ${fmt(x.n3)} within three miles. Both lists, with directions.`],
  body(x) {
    const lede = `On foot, ${x.w ? `${fmt(x.w)} ${isAre(x.w)} within ten minutes` : "nothing is within ten minutes"} and ${fmt(x.n)} within a mile. With a car, a bike or a bus, three miles brings ${fmt(x.n3)}.`;
    const dirs = [...new Set(x.far.map((q) => q.d8))];
    const towns = [...new Set(x.far.map((q) => townCase(q.loc)).filter(Boolean))];
    const main = sec(choose(x, "h2", ["Walking distance", "Within a mile", "On foot"]), shownNote(x), spots(x.rows.map((q) => item(x, q, [`${q.m} min walk`])))) +
      sec(choose(x, "h2f", ["A short drive or bus ride", "One to three miles out", "With wheels"]),
        `The next ${words(x.far.length)}, ${x.far[0].mi} to ${x.far[x.far.length - 1].mi} miles away${dirs.length <= 2 ? `, ${listSentence(dirs)} of campus` : ""}${towns.length ? `, in ${listSentence(towns.map(esc))}` : ""}.`,
        spots(x.far.map((q) => item(x, q, [q.d8])))) +
      `${mapOf(x, x.all, `Walkable and drivable ${x.noun} near ${x.c.n}`)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 21. The three closest, in detail. */
F.closest3 = {
  fit: (x) => x.rows.length >= 5,
  title: (x, who) => [`The 3 Closest ${x.L} Spots to ${who}`, `${x.L} Near ${who}: The 3 Closest`, `${x.L} Closest to ${who}`],
  h1: (x, H) => `${H}: the three closest, up close`,
  desc: (x) => [`The three ${x.noun} closest to ${x.c.n} in detail: ${listSentence(x.rows.slice(0, 3).map((q) => q.n))}. Then the rest of the ${fmt(x.n)}.`,
    `${x.rows[0].n} is the closest ${x.one} to ${x.short}, ${miles(x.rows[0].mi)} away. The top three in detail, and the others listed.`],
  body(x) {
    const box = (q, i) => `<div class="vf-box"><h3>${i + 1}. ${plain(q)}</h3>
          <p>${miles(q.mi)}${q.mi >= 0.1 ? ` ${q.d8}` : ""}, about ${minWord(q.m)} on foot.<br><span class="addr">${streetLine(q)}</span></p>
          <p>${q.chain ? (chainName(q.n, q.loc) === q.n ? "A chain location." : `A chain location (${esc(chainName(q.n, q.loc))}).`) : "Independent."}${q.site ? ` Website: ${webText(q)}.` : ""}${q.ex.nb ? ` ${cap(nbText(q, x))}.` : ""}</p></div>`;
    const rest = x.rows.slice(3);
    const lede = `${esc(x.rows[0].n)} is the closest, ${miles(x.rows[0].mi)} from campus; ${esc(x.rows[1].n)} and ${esc(x.rows[2].n)} follow at ${milesNum(x.rows[1].mi)} and ${milesNum(x.rows[2].mi)} miles.`;
    const main = sec(choose(x, "h2", ["The three closest", "Up close", "First three"]), "", `
      <div class="vf-grid">
        ${x.rows.slice(0, 3).map(box).join("\n        ")}
      </div>`) +
      sec(choose(x, "h2r", ["The rest of the list", "After those", "Then"]), shownNote(x),
        spots(rest.map((q) => item(x, q)))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 22. Spread: where the middle of them is, and how far apart they are. */
function spreadOf(x) {
  const rows = x.rows;
  const cx = rows.reduce((a, q) => a + q.ex_, 0) / rows.length, cy = rows.reduce((a, q) => a + q.ny, 0) / rows.length;
  let span = 0, pair = null;
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const d = between(rows[i], rows[j]); if (d > span) { span = d; pair = [rows[i], rows[j]]; }
  }
  return { d: r1(Math.hypot(cx, cy)), dir: COMPASS8[Math.round(degOf([cx, cy]) / 45) % 8], span: r1(span), pair };
}
F.spread = {
  fit: (x) => x.rows.length >= 6,
  title: (x, who) => [`${x.L} Around ${who}: Where They Sit`, `${x.L} Near ${who}, Spread Out`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}: where they sit`,
  desc: (x) => { const s = spreadOf(x); return [`The ${x.noun} near ${x.c.n} center ${s.d < 0.1 ? "on campus itself" : `${s.d} miles ${s.dir} of campus`} and spread ${s.span} miles end to end. Every one, with directions.`,
    `How the ${x.noun} near ${x.short} are spread: their middle is ${s.d < 0.1 ? "at campus" : `${s.d} miles ${s.dir}`}, ${s.span} miles between the two farthest apart.`]; },
  body(x) {
    const s = spreadOf(x);
    const sc = sideCounts(x.rows);
    const lede = `Average their positions and the middle of the ${esc(x.noun)} ${x.isFull ? "" : "listed "}${s.d < 0.1 ? "lands on campus itself" : `is ${miles(s.d)} ${s.dir} of campus`}. The two farthest apart, ${esc(s.pair[0].n)} and ${esc(s.pair[1].n)}, are ${miles(s.span)} from each other.`;
    const tbl = table(["Side", "Listed", "Nearest", "Farthest"], sc.map(([sd, qs]) => [cap(sd), qs.length, qs.length ? `${plain(qs[0])} (${milesNum(qs[0].mi)} mi)` : "—", qs.length > 1 ? `${milesNum(qs[qs.length - 1].mi)} mi` : "—"]));
    const main = sec(choose(x, "h2", ["How they are spread", "The four quarters", "Near and far, by side"]), shownNote(x), tbl) +
      sec(choose(x, "h2l", ["Every one", "The list", `${esc(x.Noun)}, closest first`]), "", spots(x.rows.map((q) => item(x, q, [q.mi >= 0.1 ? q.d8 : null])))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi ${q.d8})`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 23. Questions, answered from the counts. */
function qaOf(x) {
  const r = rankOf(x);
  const quarter = x.rows.filter((q) => q.mi <= 0.25);
  const sc = sideCounts(x.rows).sort((a, b) => b[1].length - a[1].length);
  const ns = nearSame(x, 1, 25);
  const nb = x.rows.filter((q) => q.ex.nb);
  const pool = [
    [`Is there one within a five-minute walk of ${x.short}?`, quarter.length
      ? `Yes: ${listSentence(quarter.slice(0, 4).map((q) => `${q.n} (${milesNum(q.mi)} mi)`))}${quarter.length > 4 ? ` and ${quarter.length - 4} more` : ""}.`
      : `No. The nearest is ${x.rows[0].n}, ${miles(x.rows[0].mi)} away, about ${minWord(x.rows[0].m)} on foot.`],
    [`How many ${x.noun} can I walk to from ${x.short}?`, `${fmt(x.w)} within half a mile, about ten minutes on foot, and ${fmt(x.n)} within a mile.${x.n3 > x.n ? ` ${fmt(x.n3)} are within three miles.` : ""}`],
    [`Which side of campus has the most?`, `${cap(sc[0][0])}, with ${sc[0][1].length} of ${allWord(x)}${sc[1][1].length ? `; ${sc[1][0]} has ${sc[1][1].length}` : ""}.`],
    ...(x.indie.length ? [[`What is the closest independent ${x.one}?`, `${x.indie[0].n}, ${miles(x.indie[0].mi)} from campus at ${x.indie[0].st}.`]] : []),
    ...(x.chains.length ? [[`Which chains have a location near ${x.short}?`, chainsWords(x.rows).replace(/<[^>]+>/g, "")]] : []),
    ...(x.p.st.length ? [[`Which street has the most?`, `${x.p.st[0][0]}, with ${fmt(x.p.st[0][1])} of the ${fmt(x.n)} within a mile${x.p.st[1] ? `; ${x.p.st[1][0]} has ${fmt(x.p.st[1][1])}` : ""}.`]] : []),
    ...(nb.length ? [[`Are any of them next to other places to eat?`, `${nb.length} of ${allWord(x)} have another place to eat within ${NB_FEET} feet. ${nbText(nb[0], x).replace(/<[^>]+>/g, "")}, by ${nb[0].n}.`]] : []),
    ...(r.N >= 25 ? [[`How does ${x.short} compare with other campuses?`, `It is ${ord(r.rank)}${r.tied ? " (tied)" : ""} of ${r.N} campuses with a Savor Scout ${x.inS} page, by count within a mile; the typical campus has ${fmt(r.med)}.`]] : []),
    ...(ns.length ? [[`Is there ${an(x.inS)} ${x.inS} page for a campus nearby?`, `${shortOf(ns[0].oc)}, ${miles(ns[0].d)} away, has ${fmt(ns[0].o.n)} within a mile.`]] : []),
    [`How far is the farthest one on this list?`, `${x.rows[x.rows.length - 1].n}, ${miles(x.rows[x.rows.length - 1].mi)} ${x.rows[x.rows.length - 1].d8} of campus${x.far.length ? `; past a mile, ${x.far.length} more are listed out to ${mis(x.far[x.far.length - 1].mi)}` : ""}.`],
  ];
  const k = 6 + (hash(x.key) % 2);
  const first = pool.slice(0, 2);
  const rest = pool.slice(2).sort((a, b) => hash(x.key + a[0]) - hash(x.key + b[0])).slice(0, k - 2);
  return [...first, ...rest];
}
F.questions = {
  fit: (x) => x.rows.length >= 4,
  title: (x, who) => [`${x.L} Near ${who}: Questions, Answered`, `${x.L} Near ${who}: What to Know`, `${x.L} Near ${who}, Q&A`],
  h1: (x, H) => `${H}: questions, answered from the map`,
  desc: (x) => [`Can you walk to ${x.inS} from ${x.c.n}? ${fmt(x.w)} within half a mile and ${fmt(x.n)} within a mile. Which side, which street, which chains.`,
    `${x.Noun} near ${x.short}, as questions: how close, how many, which side of campus, which are local. Answered from the listings.`],
  body(x) {
    const qa = qaOf(x);
    const main = sec(choose(x, "h2", ["Questions", `Asked about ${esc(x.short)}`, "Quick answers"]), "", `
      <dl class="faq">
        ${qa.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join("\n        ")}
      </dl>`) +
      sec(choose(x, "h2l", ["The places", "Where they are", `${esc(x.Noun)} listed`]), shownNote(x), spots(x.rows.map((q) => item(x, q)))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    const lede = choose(x, "qlede", [
      `${cap(nn(x, x.n))} within a mile of ${esc(x.c.n)}, the nearest ${miles(x.rows[0].mi)} away. The questions below are answered from those listings.`,
      `Short answers about ${esc(x.noun)} near ${esc(x.short)}, worked out from the ${fmt(x.n)} listings within a mile${x.far.length ? ` and the next ${words(x.far.length)} beyond it` : ""}.`,
      `${esc(x.short)} has ${nn(x, x.n)} within a mile and ${fmt(x.w)} within half a mile. The rest of what is worth knowing, as questions:`,
    ]);
    return { hero: `
      <p class="lede">${lede}</p>`, main, faq: qa };
  },
};

/* 24. Side by side: places at the same address or a few steps apart. */
function pairsOf(x) {
  const used = new Set(), out = [];
  for (let i = 0; i < x.rows.length; i++) {
    if (used.has(i)) continue;
    const g = [x.rows[i]];
    for (let j = i + 1; j < x.rows.length; j++) {
      if (used.has(j)) continue;
      const a = x.rows[i], b = x.rows[j];
      if ((addrKey(a.st) && addrKey(a.st) === addrKey(b.st)) || between(a, b) <= 0.03) { g.push(b); used.add(j); }
    }
    if (g.length >= 2) { used.add(i); out.push(g); }
  }
  return out;
}
F.pairs = {
  fit: (x) => pairsOf(x).length >= 1 && x.rows.length >= 5,
  title: (x, who) => [`${x.L} Near ${who}: Side by Side`, `${x.L} Near ${who}, Next to Each Other`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}: the ones side by side`,
  desc: (x) => { const g = pairsOf(x); return [`${g.reduce((a, gg) => a + gg.length, 0)} of the ${x.noun} near ${x.c.n} share an address or a doorstep with another, so you can see two in one stop. All of them listed.`,
    `Where ${x.noun} near ${x.short} sit side by side: ${listSentence(g.slice(0, 2).map((gg) => gg.map((q) => q.n).join(" and ")))}. The full list too.`]; },
  body(x) {
    const G = pairsOf(x);
    const inG = new Set(G.flat());
    const solo = x.rows.filter((q) => !inG.has(q));
    const lede = `${G.length === 1 ? "One spot has" : `${Words(G.length)} spots have`} more than one ${esc(x.one)} within about 150 feet of each other: ${listSentence(G.map((g) => g.map((q) => esc(q.n)).join(" and ")))}.`;
    const main = sec(choose(x, "h2", ["Side by side", "Two in one stop", "Neighbors"]), shownNote(x),
      G.map((g) => `
      <h3>${esc(addrKey(g[0].st) && addrKey(g[0].st) === addrKey(g[1].st) ? g[0].st : (realStreet(g[0].street) ? g[0].street : g[0].st))} <span class="band">· ${g.length}, ${miles(g[0].mi)}${g[0].mi >= 0.1 ? ` ${g[0].d8}` : ""}</span></h3>${spots(g.map((q) => item(x, q)))}`).join("")) +
      (solo.length ? sec(choose(x, "h2s", ["On their own", "The rest", "Single spots"]), "", spots(solo.map((q) => item(x, q, [q.d8])))) : "") +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* 25. The gap: how close the nearest one is, against other campuses. */
F.gap = {
  fit: (x) => (NEAREST.get(x.p.food) || []).length >= 25 && x.rows.length >= 4,
  title: (x, who) => [`How Far Is the Nearest ${x.L} Spot From ${who}?`, `${x.L} Near ${who}: The Nearest Is ${milesNum(x.rows[0].mi)} Mi`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}: how close the first one is`,
  desc: (x) => { const ds = NEAREST.get(x.p.food); const closer = pct(ds.filter((d) => d > x.rows[0].mi).length, ds.length);
    return [`The nearest ${x.one} to ${x.c.n} is ${miles(x.rows[0].mi)} away: closer than at ${closer}% of campuses with ${an(x.inS)} ${x.inS} page. Then the next ones.`,
      `${x.rows[0].n} is ${miles(x.rows[0].mi)} from ${x.short}. How that compares, and how far each of the next ones adds.`]; },
  body(x) {
    const ds = NEAREST.get(x.p.food);
    const closer = pct(ds.filter((d) => d > x.rows[0].mi).length, ds.length);
    const lede = `The nearest is ${esc(x.rows[0].n)}, ${miles(x.rows[0].mi)} from campus, about ${minWord(x.rows[0].m)} on foot. At ${closer}% of the ${ds.length} campuses with ${an(x.inS)} ${esc(x.inS)} page, the nearest is farther than that.`;
    const steps = x.rows.map((q, i) => item(x, q, [i ? (q.mi - x.rows[i - 1].mi >= 0.1 ? `${r1(q.mi - x.rows[i - 1].mi)} mi past the one before` : "about as far as the one before") : "the nearest"]));
    const ns = nearSame(x, 3, 30);
    const main = sec(choose(x, "h2", ["One after another", "Each one farther out", "The next ones"]), shownNote(x), spots(steps)) +
      (ns.length ? sec(choose(x, "h2n", ["The nearest one at nearby campuses", "Nearby campuses, by their nearest"]), "",
        table(["Campus", "Apart", "Its nearest"], ns.map(({ o, oc, d }) => [`<a href="${urlPath(o)}">${esc(shortOf(oc))}</a>`, `${d} mi`, o.places[0] ? miles(o.places[0].mi) : "—"]))) : "") +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main, skipNear: ns.length > 0 };
  },
};

/* 26. The curve: how the count grows with distance. Only where every
   place within the mile is on the list, so the counts are exact. */
F.curve = {
  fit: (x) => x.isFull && x.rows.length >= 6,
  title: (x, who) => [`${x.L} Near ${who}: The Count Mile by Tenth`, `${x.L} Near ${who}, by Distance`, `${x.L} Near ${who}`],
  h1: (x, H) => `${H}: how the count grows`,
  desc: (x) => { const half = x.rows[Math.floor((x.rows.length - 1) / 2)].mi;
    return [`How many ${x.noun} are within each tenth of a mile of ${x.c.n}: half of the ${fmt(x.n)} are within ${milesNum(half)} miles. Every one listed.`,
      `${x.Noun} near ${x.short}, counted tenth of a mile by tenth: ${fmt(x.n)} by the mile mark, half by ${milesNum(half)}.`]; },
  body(x) {
    const steps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
    const counts = steps.map((d) => [d, x.rows.filter((q) => q.mi <= d + 1e-9).length]);
    const firstNon = counts.find(([, k]) => k > 0);
    const shown = counts.filter(([d, k], i) => k > 0 && (i === 0 || k !== counts[i - 1][1] || d === 1.0));
    const half = x.rows[Math.floor((x.rows.length - 1) / 2)].mi;
    const lede = `The first ${firstNon[1] === 1 ? "one appears" : `${words(firstNon[1])} appear`} by ${firstNon[0]} miles; half of the ${fmt(x.n)} are within ${milesNum(half)}; the last is at ${milesNum(x.rows[x.rows.length - 1].mi)}.`;
    const main = sec(choose(x, "h2", ["The count by distance", "Tenth of a mile by tenth", "How it adds up"]),
      choose(x, "cnote", ["Each bar is every place within that distance of campus.", "Running totals: each row counts everything up to that distance."]),
      bars(["Within", `${esc(x.Noun)}`], shown.map(([d, k]) => [`${d === 1 ? "1 mile" : `${d} mi`}`, k, false]), x.n)) +
      sec(choose(x, "h2l", ["The places", "Every one", "In order"]), "", spots(x.rows.map((q) => item(x, q, [q.mi >= 0.1 ? q.d8 : null])))) +
      (x.far.length ? sec("Past a mile", `${listSentence(x.far.map((q) => `${plain(q)} (${q.mi} mi)`))}.`) : "") +
      `${mapOf(x, x.all)}
      ${srcNote(x)}${para(guideLine(x))}`;
    return { hero: `
      <p class="lede">${lede}</p>`, main };
  },
};

/* ---- second looks ---------------------------------------------------------- */
/* Short sections from a shared pool. Each page adds two or three, picked for
   that page from the ones its data supports and its format does not already
   cover, so two pages in the same format still differ in what else they say. */

const nbList = (q) => `${listSentence(q.ex.nn.slice(0, 3).map(([nm, , lab]) => `${esc(nm)}${lab ? ` (${esc(labelWord(lab))})` : ""}`))}` +
  `${q.ex.nb > 3 ? `; ${q.ex.nb} in all` : ""}`;

const X = {};
X.nextdoor = {
  fit: (x) => x.rows.slice(0, 6).filter((q) => q.ex.nb).length >= 2,
  html(x) {
    const qs = x.rows.slice(0, 6).filter((q) => q.ex.nb).slice(0, 4);
    return sec(choose(x, "xnd", ["What is next door", "Next to the nearest ones", "Their closest neighbors"]),
      choose(x, "xndp", [`What else is within ${NB_FEET} feet of the nearest ones, for a group that wants different things:`,
        `If someone in the group wants something else, this is what sits within ${NB_FEET} feet:`,
        `Other places to eat within ${NB_FEET} feet of these:`]), `
      <ul>
        ${qs.map((q) => `<li><b>${esc(q.n)}</b>: ${nbList(q)}</li>`).join("\n        ")}
      </ul>`);
  },
};
X.streets = {
  fit: (x) => x.p.st.length >= 1,
  html(x) {
    const [s0, k0] = x.p.st[0], s1 = x.p.st[1];
    const first = x.rows.find((q) => streetKey(q.street) === streetKey(s0));
    return sec(choose(x, "xst", ["The busiest street", `Where the ${esc(x.noun)} line up`, "One street to know"]),
      choose(x, "xstp", [
        `${esc(s0)} has ${fmt(k0)} of the ${fmt(x.n)} within a mile${s1 ? `, and ${esc(s1[0])} ${fmt(s1[1])}` : ""}.`,
        `Counting every listing within a mile, ${fmt(k0)} are on ${esc(s0)}${s1 ? ` and ${fmt(s1[1])} on ${esc(s1[0])}` : ""}.`,
      ]) + (first ? ` ${choose(x, "xstq", [`The nearest there is ${esc(first.n)}, ${miles(first.mi)} from campus.`,
        `${esc(first.n)} is the closest of them, at ${miles(first.mi)}.`])}` : ""));
  },
};
X.chains = {
  fit: (x) => x.rows.length >= 3,
  html(x) {
    const all = INDIE.get(x.p.food);
    const how = all == null ? "" : x.loc > all + 5 ? "more than" : x.loc < all - 5 ? "fewer than" : "close to";
    const cmp = !how ? "" : x.n <= 12 ? ` (${x.loc}%, ${how} the ${all}% across campuses with this page)` : `, ${how} the ${all}% across campuses with this page`;
    return sec(choose(x, "xch", ["Local or chain", "Who runs them", "Chains and independents"]),
      `${indieWords(x, { of: " within a mile" })}${cmp}. ${chainsWords(x.rows)}`);
  },
};
X.nearby = {
  fit: (x) => nearSame(x, 1, 30).length >= 1,
  skipNear: true,
  html(x) {
    const { o, oc, d } = nearSame(x, 1, 30)[0];
    const sh = shared(x, o);
    return sec(choose(x, "xnb", ["The next campus over", `The nearest campus with ${an(x.inS)} ${esc(x.inS)} page`, "Against the closest campus"]),
      `<a href="${urlPath(o)}">${esc(shortOf(oc))}</a>, ${miles(d)} away, has ${nn(x, o.n)} within a mile, against ${fmt(x.n)} here` +
      `${sh ? `; ${words(sh)} of the places listed here ${sh === 1 ? "is" : "are"} on its list too` : ""}.`);
  },
};
X.rank = {
  fit: (x) => (BY_FOOD.get(x.p.food) || []).length >= 25,
  html(x) {
    const r = rankOf(x);
    const ahead = pct(r.xs.filter((o) => o.n < x.n).length, r.N);
    return sec(choose(x, "xrk", ["Against other campuses", "How the count compares", `${esc(x.short)} in the national count`]),
      ahead >= 10 && hash(`${x.key}#xrkp`) % 2
        ? `${fmt(x.n)} within a mile puts ${esc(x.short)} ahead of ${ahead}% of the ${r.N} campuses with a Savor Scout ${esc(x.inS)} page; the median is ${fmt(r.med)}.`
        : `By count within a mile, ${esc(x.short)} is ${ord(r.rank)}${r.tied ? " (tied)" : ""} of ${r.N} campuses with a Savor Scout ${esc(x.inS)} page; the typical one has ${fmt(r.med)}.`);
  },
};
X.mix = {
  fit: (x) => x.siblings.length >= 1,
  skipSiblings: true,
  html(x) {
    const list = [x.p, ...x.siblings].sort((a, b) => b.n - a.n);
    const pos = list.indexOf(x.p);
    const nm = (o) => esc(inSentence(sentenceLabel(o.food)));
    return sec(choose(x, "xmx", [`Next to ${esc(x.short)}'s other food`, "Against the other food pages here", `${esc(x.short)}'s food pages`]),
      `${esc(x.SL)} ${pos === 0 ? "has the most" : `is ${ord(pos + 1)}`} of ${esc(x.short)}'s ${list.length} food pages, by count within a mile: ` +
      `${listSentence(list.map((o) => (o === x.p ? `${nm(o)} ${fmt(o.n)}` : `<a href="${urlPath(o)}">${nm(o)}</a> ${fmt(o.n)}`)))}.`);
  },
};
X.share = {
  fit: (x) => !!shareOf(x),
  html(x) {
    const { sc, at } = shareOf(x);
    const top = sc.top[0];
    return sec(choose(x, "xsh", ["Its share of the food", "Out of everything to eat", "In the whole food count"]),
      `${pct(x.n, sc.n)}% of the ${fmt(sc.n)} places to eat within a mile of ${esc(x.short)} are ${esc(x.noun)}` +
      `${at === 0 ? ", more than any other kind" : `; the most common kind there is ${esc(labelWord(top[0]))}, with ${fmt(top[2])}`}.`);
  },
};
X.sites = {
  fit: (x) => x.rows.filter((q) => q.site).length >= 2,
  html(x) {
    const qs = x.rows.filter((q) => q.site);
    return sec(choose(x, "xws", ["Websites to check", "Before you go", "Their own websites"]),
      `${choose(x, "xwsp", ["The listings give a website of its own for", "A website of their own is listed for", "Own websites are on file for"])} ` +
      `${kOf(qs.length, x.rows.length)}: ${listSentence(qs.slice(0, 8).map((q) => `${esc(q.n)} (${esc(q.site)})`))}` +
      `${qs.length > 8 ? `, and ${qs.length - 8} more` : ""}. ${choose(x, "xwsq", ["Hours are worth checking there.", "That is the place to confirm hours.", "Check there before you set off."])}`);
  },
};
X.walk = {
  fit: (x) => x.rows.length >= 3,
  html(x) {
    const a = x.rows[0], z = x.rows[x.rows.length - 1];
    return sec(choose(x, "xwk", ["On foot", "Walking times", "How long the walk is"]),
      hash(`${x.key}#xwkp`) % 2
        ? `The nearest is about ${minWord(a.m)} away at a steady walk; ${x.w ? `${words(x.w)} ${isAre(x.w)} inside ten minutes` : "none is inside ten minutes"}, and the farthest ${x.isFull ? "" : "listed "}takes about ${minWord(z.m)}.`
        : `At 3 miles an hour in a straight line: ${minWord(a.m)} to ${esc(a.n)}, ${minWord(z.m)} to ${esc(z.n)}${x.w ? `, and ${fmt(x.w)} within ten minutes` : ""}.`);
  },
};
X.sides = {
  fit: (x) => !!directionWords(x.c, x.rows, { from: "campus", streets: [] }),
  html(x) {
    return sec(choose(x, "xsd", ["Which way to walk", "The direction to head", "Which side of campus"]),
      directionWords(x.c, x.rows, { from: esc(x.short), streets: x.p.st }));
  },
};
X.state = {
  fit: (x) => inState(x).length >= 3,
  html(x) {
    const xs = inState(x);
    const k = 1 + xs.filter((o) => o.n > x.n).length;
    const med = median(xs.map((o) => o.n));
    const lead = xs[0].campus === x.p.campus ? xs[1] : xs[0];
    const ln = `<a href="${urlPath(lead)}">${esc(shortOf(CAMPUS.get(lead.campus)))}</a>`;
    return sec(choose(x, "xsa", [`Across ${esc(x.state)}`, `In the rest of ${esc(x.state)}`, "Within the state"]),
      `${xs.length} ${esc(x.state)} campuses have ${an(x.inS)} ${esc(x.inS)} page here; ${esc(x.short)} is ${ord(k)} by count within a mile, against a state median of ${fmt(med)}. ` +
      (xs[0].campus === x.p.campus ? `The next is ${ln}, with ${fmt(lead.n)}.` : `${ln} has the most, ${fmt(lead.n)}.`));
  },
};
X.pairs = {
  fit: (x) => pairsOf(x).length >= 1,
  html(x) {
    const G = pairsOf(x);
    return sec(choose(x, "xpr", ["Two in one stop", "Side by side", "Doorstep neighbors"]),
      `Within about 150 feet of each other, so both can be looked at in one stop: ` +
      `${G.slice(0, 3).map((g) => `${listSentence(g.map((q) => esc(q.n)))} (${milesNum(g[0].mi)} mi out)`).join("; ")}.`);
  },
};
X.styles = {
  fit: (x) => x.tagsVary && stylesOf(x).filter(([, qs]) => qs.length >= 2).length >= 2,
  html(x) {
    const S = stylesOf(x);
    return sec(choose(x, "xsy", ["By style", "What kinds", "The styles listed"]),
      `What the listings here call themselves: ${listSentence(S.slice(0, 6).map(([t, qs]) => `${esc(labelWord(t))} (${qs.length})`))}${S.length > 6 ? `, and ${S.length - 6} more` : ""}.`);
  },
};
X.gap = {
  fit: (x) => (NEAREST.get(x.p.food) || []).length >= 25,
  html(x) {
    const ds = NEAREST.get(x.p.food);
    const closer = pct(ds.filter((d) => d > x.rows[0].mi).length, ds.length);
    return sec(choose(x, "xgp", ["How close the first one is", "The first one, compared", "Distance to the nearest"]),
      `The nearest, ${esc(x.rows[0].n)}, is ${miles(x.rows[0].mi)} away. At ${closer}% of the ${ds.length} campuses with ${an(x.inS)} ${esc(x.inS)} page, the nearest is farther than that.`);
  },
};
X.clusters = {
  fit: (x) => { const g = clustersOf(x)[0]; return !!g && g.length >= 3 && g.length < x.rows.length; },
  html(x) {
    const g = clustersOf(x)[0];
    const sg = streetGroups(g)[0];
    const anchor = sg && sg.rows.length >= 2 ? sg.name : (realStreet(g[0].street) ? g[0].street : null);
    return sec(choose(x, "xcl", ["The biggest cluster", "Where they bunch up", "Several in one spot"]),
      `${cap(kOf(g.length, x.rows.length))}${x.isFull ? "" : " listed"} are within about 250 yards of one another${anchor ? ` around ${esc(anchor)}` : ""}, ` +
      `the nearest of them ${miles(g[0].mi)} from campus: ${listSentence(g.map((q) => esc(q.n)))}.`);
  },
};
X.route = {
  fit: (x) => x.rows.filter((q) => q.mi <= 0.8).length >= 3,
  html(x) {
    const r = routeOf(x);
    return sec(choose(x, "xrt", ["One walk past several", "A loop on foot", "A few on one walk"]),
      `The shortest loop from campus past the ${words(r.stops.length)} within 0.8 miles is about ${mis(r.total)} there and back: ` +
      `${r.stops.map((st) => esc(st.q.n)).join(", then ")}.`);
  },
};
X.indie = {
  fit: (x) => x.indie.length >= 3 && x.chains.length >= 1,
  html(x) {
    return sec(choose(x, "xin", ["The closest independents", "Not a chain", "Local first"]),
      `The nearest ones that are not chains: ${listSentence(x.indie.slice(0, 4).map((q) => `${esc(q.n)} (${milesNum(q.mi)} mi)`))}.`);
  },
};

const NO_X = {
  rings: [], minutes: ["walk", "route"], compass: ["sides"], streets: ["streets"], corridor: ["streets"],
  clusters: ["clusters", "pairs"], chains: ["chains", "indie"], independents: ["chains", "indie", "sites", "nextdoor"],
  styles: ["styles"], towns: [], route: ["route", "walk", "nextdoor"], nextdoor: ["nextdoor", "pairs"], share: ["share"],
  campusmix: ["mix", "share"], rank: ["rank", "gap", "state"], state: ["state", "rank"], nearby: ["nearby", "gap"],
  table: ["sites", "walk", "chains"], mapkey: ["sides"], beyond: ["walk"], closest3: ["sites", "nextdoor", "walk"],
  spread: ["sides"], questions: ["walk", "sides", "indie", "chains", "streets", "nextdoor", "rank", "nearby"],
  pairs: ["pairs", "clusters"], gap: ["gap", "nearby", "rank"], curve: ["walk"],
};
function extrasFor(x, format) {
  const k = 2 + (hash(`${x.key}#xn`) % 2);
  return Object.keys(X).filter((id) => !(NO_X[format] || []).includes(id) && X[id].fit(x))
    .sort((a, b) => hash(`${x.key}#x#${a}`) - hash(`${x.key}#x#${b}`)).slice(0, k);
}

/* ---- assembling a page ---------------------------------------------------- */

const titleCase = (s) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
function whoNames(c) {
  const plainName = c.n.replace(/[- ]Main Campus$/, "").replace(/^City Colleges of Chicago-/, "");
  const sh = shortOf(c);
  return [...new Set([c.t, plainName, c.t || sh === plainName ? null : sh].filter(Boolean))];
}
function titleOf(x, f) {
  const names = whoNames(x.c);
  const opts = names.flatMap((who) => f.title(x, who).filter(Boolean));
  const plainT = names.map((who) => `${x.L} Near ${who}`);
  return opts.find((t) => t.length <= 60) || opts.find((t) => t.length <= 65) ||
    plainT.find((t) => t.length <= 65) || plainT.reduce((a, b) => (b.length < a.length ? b : a));
}
function descOf(x, f) {
  const opts = f.desc(x).map((s) => s.replace(/\s+/g, " ").trim());
  return opts.find((s) => s.length >= 70 && s.length <= 160) || opts.find((s) => s.length <= 160) || opts[0].slice(0, 157).replace(/\s+\S*$/, "") + "…";
}

function build(format, p, deps) {
  const f = F[format];
  const x = ctxOf(p, deps);
  const c = x.c;
  const { ORIGIN, HOME, HUB, breadcrumb, crumbHtml } = deps;
  const trail = [HOME, HUB, { name: x.state, url: `${ORIGIN}/campus/${c.r.toLowerCase()}` },
    { name: x.short, url: `${ORIGIN}/campus/${c.s}` }, { name: x.L, url: x.url }];
  const H = `${esc(x.SL)} near ${esc(c.n)}${x.short !== c.n && /^[A-Z&]{2,6}$/.test(x.short) ? ` (${esc(x.short)})` : ""}${NAME_COUNT.get(c.n) > 1 ? ` in ${esc(c.c)}, ${esc(c.r)}` : ""}`;
  const app = `/#near=${encodeURIComponent(`${c.c}, ${c.r}`)}&craving=${encodeURIComponent(x.inS)}`;
  const parts = f.body(x);
  const xs = extrasFor(x, format);
  const more = xs.map((id) => X[id].html(x)).join("");
  const title = titleOf(x, f);
  const desc = descOf(x, f);
  const body = `      ${crumbHtml(trail)}
      <h1>${f.h1(x, H)}</h1>
      <p><a class="cta" href="${app}">Find ${esc(x.inS)} near ${esc(x.short)} &rarr;</a></p>${parts.hero}
${parts.main}${more}
${related(x, { skipNear: parts.skipNear || xs.some((id) => X[id].skipNear), skipSiblings: parts.skipSiblings || xs.some((id) => X[id].skipSiblings) })}
      <hr>
      <p>${x.campusLive ? `<a href="/campus/${c.s}">${esc(c.n)}</a> &middot; ` : ""}<a href="/food/${p.food}">${esc(x.dish.n)} guide</a> &middot;
         <a href="/campus/${c.r.toLowerCase()}">${esc(x.state)} campuses</a></p>`;
  const graph = [{
    "@type": "WebPage", name: title, description: desc, url: x.url,
    about: { "@type": "CollegeOrUniversity", name: c.n,
      address: { "@type": "PostalAddress", addressLocality: c.c, addressRegion: c.r, addressCountry: "US" } },
    mainEntity: {
      "@type": "ItemList", name: `${x.L} near ${c.n}`, numberOfItems: x.all.length,
      itemListElement: x.all.map((q, i) => ({
        "@type": "ListItem", position: i + 1,
        item: { "@type": p.food === "coffee" ? "CafeOrCoffeeShop" : p.food === "bakery" ? "Bakery" : "Restaurant",
          name: q.n,
          address: { "@type": "PostalAddress", streetAddress: q.st, ...(q.loc ? { addressLocality: q.loc } : {}),
            ...(q.reg ? { addressRegion: q.reg } : {}), ...(q.zip ? { postalCode: q.zip } : {}), addressCountry: "US" },
          geo: { "@type": "GeoCoordinates", latitude: q.lat, longitude: q.lng } },
      })),
    },
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
    breadcrumb: breadcrumb(trail),
  }];
  if (parts.faq) graph.push({ "@type": "FAQPage", mainEntity: parts.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
  return { url: x.url, title, desc, body, ld: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }), format };
}

/* The format a page is built in, or null for the original page. A stored
   choice the page's data no longer fits (after a data refresh) gives way to
   the first general format that does. */
function formatFor(p, deps) {
  const k = `${p.campus}/${p.food}`;
  if (KEEP.has(`/campus/${k}`)) return null;
  const f = ASSIGN[k];
  if (!f || !F[f]) return null;
  if (!deps) return f;
  const x = ctxOf(p, deps);
  if (F[f].fit(x)) return f;
  return ["table", "questions", "minutes", "rings"].find((g) => F[g].fit(x)) || null;
}

module.exports = { F, X, FORMATS: Object.keys(F), build, formatFor, ctxOf, extrasFor, KEEP };
