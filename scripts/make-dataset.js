/* /data/ — the SavorScout open dataset: how many places to eat are within
 * walking distance of every US college campus, and of 2,225 stadiums,
 * airports, hospitals and other venues, plus the county restaurant counts
 * behind the city pages.
 *
 * WHY THIS EXISTS
 * Reporters, researchers and students cite data they can download. A page of
 * restaurants near one campus gets read; a table of every campus, with a
 * method and a license, gets linked. So the numbers the site already shows,
 * page by page, are also published here as files: free to reuse under
 * CC BY 4.0 with credit to SavorScout, and counted the same way for every
 * row so any two campuses can be compared.
 *
 * WHAT IT WRITES
 *   build/data/index.html            the dataset page: findings, downloads, method, license
 *   build/data/campus-ranking.html   every campus, ranked, each linked to its page
 *   build/data/campuses.csv          one row per campus
 *   build/data/venues.csv            one row per venue
 *   build/data/cities.csv            one row per city (1,000 largest)
 *   build/data/README.md             the data dictionary
 *   build/data/datapackage.json      Frictionless Data descriptor
 *
 * The counts come from data/dataset.json (fetch-nearby-places.py --only
 * dataset), which uses the same Overture release as the pages. The build stops
 * if a campus's half-mile count here differs from the one on its page: a
 * dataset that disagrees with the site it credits would be worse than none.
 */
const fs = require("fs");
const path = require("path");
const {
  BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, dataMonth, isParked,
} = require("./lib/page");
const { CAMPUSES } = require("./lib/campuses");

const WHO = "make-dataset";
const DATA = path.join(__dirname, "data");
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
const DS = read("dataset.json");
const SCENE = read("food-scene.json");
const DINING = read("city-dining.json");
const CITIES = read("us-cities.json");
const UNITIDS = read("campus-unitids.json");
const VENUES = read("near-points.json");
const STATES = require("./data/states");

/* The venue kinds' labels live in make-near-pages.js, which runs as a script
   and exports nothing; read them from its source rather than keep a copy. */
const KIND = {};
for (const m of fs.readFileSync(path.join(__dirname, "make-near-pages.js"), "utf8")
  .matchAll(/^ {2}(\w+): \{ hub: "([^"]+)", crumb: "[^"]*", one: "[^"]*", label: "([^"]+)"/gm)) {
  KIND[m[1]] = { hub: m[2], label: m[3] };
}

const shell = shellOrDie(WHO);
const OUT = path.join(BUILD, "data");
fs.mkdirSync(OUT, { recursive: true });

const RELEASE = DS.source.replace(/^.*release /, "");
const MONTH = dataMonth(DS.source);
const VERSION = "2026.12";
const PUBLISHED = "2026-12-17";
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const HUB = { name: "Open data", url: `${ORIGIN}/data/` };
const fmt = (n) => n.toLocaleString("en-US");
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const SIZE = { 1: "Under 1,000", 2: "1,000-4,999", 3: "5,000-9,999", 4: "10,000-19,999", 5: "20,000 and above" };
const LOCALE = {
  11: "City: large", 12: "City: midsize", 13: "City: small",
  21: "Suburb: large", 22: "Suburb: midsize", 23: "Suburb: small",
  31: "Town: fringe", 32: "Town: distant", 33: "Town: remote",
  41: "Rural: fringe", 42: "Rural: distant", 43: "Rural: remote",
};
const LOCALE_GROUP = { 1: "City", 2: "Suburb", 3: "Town", 4: "Rural" };

/* ---------- rows ---------- */

function die(msg) { console.error(`${WHO}: ${msg}`); process.exit(1); }

const topText = (top) => (top || []).map(([l, n]) => `${l} (${n})`).join("; ");

/* Every campus with a page, including the few too isolated for the page to
   show a food scene (no more than a couple of places within 3 miles): those
   are the answer to "which campus is farthest from food", so leaving them out
   would bias every figure below. */
const campusRows = CAMPUSES.map((c) => {
  const d = DS.pages.campus[c.s];
  const sc = SCENE.pages[`campus/${c.s}`] || { w: d && d.h };
  if (!d) die(`no dataset row for campus ${c.s}`);
  if (d.h !== sc.w) die(`${c.s}: half-mile count ${d.h} differs from its page (${sc.w})`);
  const unitid = c.id || UNITIDS[c.s] || "";
  /* The page's street list is merged across directions ("King St" for W and E
     King St) and is what a reader sees there; use it when it was counted
     within a mile, the dataset's own one-mile street otherwise. */
  const street = sc.r === 1 && sc.st && sc.st[0] ? sc.st[0][0] : d.street && d.street[0] ? d.street[0][0] : "";
  return {
    s: c.s, name: c.n, unitid, city: c.c, state: c.r, lat: c.lat, lng: c.lng,
    sz: c.sz, size: SIZE[c.sz] || "", control: c.pub ? "Public" : "Private", lc: c.lc, locale: LOCALE[c.lc] || "",
    q: d.q, h: d.h, m: d.m, t: d.t, near: d.near < 0 ? "" : d.near,
    chain: d.chain == null ? "" : d.chain, ff: d.ff, cafe: d.cafe, kinds: d.kinds, top: topText(d.top), street,
    url: isParked(`/campus/${c.s}`) ? "" : `${ORIGIN}/campus/${c.s}`,   // no link to a parked page
  };
}).sort((a, b) => b.h - a.h || b.m - a.m || a.name.localeCompare(b.name));
campusRows.forEach((r, i) => { r.rank = i && r.h === campusRows[i - 1].h ? campusRows[i - 1].rank : i + 1; });

const venueRows = VENUES.map((v) => {
  const d = DS.pages.venue[v.s];
  if (!d) die(`no dataset row for venue ${v.s}`);
  if (!KIND[v.k]) die(`no label for venue kind ${v.k}`);
  return {
    s: v.s, name: v.n, kind: KIND[v.k].label, teams: v.teams || "", city: v.c, state: v.r, lat: v.lat, lng: v.lng,
    q: d.q, h: d.h, m: d.m, t: d.t, near: d.near < 0 ? "" : d.near,
    chain: d.chain == null ? "" : d.chain, ff: d.ff, cafe: d.cafe, kinds: d.kinds, top: topText(d.top),
    street: d.street && d.street[0] ? d.street[0][0] : "", url: isParked(`/near/${v.s}`) ? "" : `${ORIGIN}/near/${v.s}`,
  };
}).sort((a, b) => a.kind.localeCompare(b.kind) || b.h - a.h || a.name.localeCompare(b.name));

const cityRows = CITIES.filter((c) => SCENE.pages[`eat/${c.s}`]).map((c) => {
  const sc = SCENE.pages[`eat/${c.s}`];
  const cb = DINING.cities[c.s] || {};
  return {
    s: c.s, name: c.c, state: c.r, pop: c.p, lat: c.lat, lng: c.lng,
    h: sc.w, t: sc.n3, local: sc.loc == null ? "" : sc.loc,
    county: cb.county || "", fips: cb.fips || "", cpop: cb.cpop || "",
    fs: cb.fs ?? "", ls: cb.ls ?? "", sn: cb.sn ?? "", bar: cb.bar ?? "", total: cb.total ?? "",
    per10k: cb.per10k ?? "", ratio: cb.ratio ?? "", url: isParked(`/eat/${c.s}`) ? "" : `${ORIGIN}/eat/${c.s}`,
  };
}).sort((a, b) => b.pop - a.pop);

/* ---------- files ---------- */

const cell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function csv(file, cols, rows) {
  const text = [cols.map((c) => c[0]).join(","), ...rows.map((r) => cols.map((c) => cell(c[1](r))).join(","))].join("\n") + "\n";
  fs.writeFileSync(path.join(OUT, file), text);
  return text.length;
}

/* [column, getter, type, description] — the one list behind the CSV header,
   the data dictionary and datapackage.json, so they cannot drift apart. */
const COUNT_COLS = [
  ["places_quarter_mile", (r) => r.q, "integer", "Places to eat within 0.25 mile (about a 5-minute walk), straight-line distance."],
  ["places_half_mile", (r) => r.h, "integer", "Places to eat within 0.5 mile (about a 10-minute walk). The headline figure."],
  ["places_1_mile", (r) => r.m, "integer", "Places to eat within 1 mile."],
  ["places_3_miles", (r) => r.t, "integer", "Places to eat within 3 miles."],
  ["nearest_place_miles", (r) => r.near, "number", "Straight-line distance to the closest place to eat, in miles (blank if none within 3 miles)."],
  ["pct_chain_1mi", (r) => r.chain, "number", "Share of places within 1 mile that are chains (a name or brand found 15+ times in the US, other than a name many unrelated restaurants share), in percent. Blank if none."],
  ["fast_food_1mi", (r) => r.ff, "integer", "Fast-food places within 1 mile."],
  ["cafes_1mi", (r) => r.cafe, "integer", "Coffee shops and cafés within 1 mile."],
  ["food_types_1mi", (r) => r.kinds, "integer", "Distinct kinds of food (cuisines and formats such as pizza, sushi or bakery) within 1 mile."],
  ["top_food_types_1mi", (r) => r.top, "string", "The three most common kinds within 1 mile, with counts, separated by semicolons."],
  ["busiest_food_street", (r) => r.street, "string", "The street with the most places to eat within 1 mile (blank if no street has 3 or more)."],
];
const CAMPUS_COLS = [
  ["rank", (r) => r.rank, "integer", "Rank by places_half_mile, most first; ties share a rank."],
  ["campus", (r) => r.name, "string", "Institution name."],
  ["unitid", (r) => r.unitid, "integer", "IPEDS UNITID, to join with federal college data."],
  ["city", (r) => r.city, "string", "City (IPEDS)."],
  ["state", (r) => r.state, "string", "State or territory, two-letter code."],
  ["latitude", (r) => r.lat, "number", "Campus point the distances are measured from (IPEDS coordinates, corrected by hand for some campuses)."],
  ["longitude", (r) => r.lng, "number", "See latitude."],
  ["enrollment_size", (r) => r.size, "string", "IPEDS institution size category (total students)."],
  ["control", (r) => r.control, "string", "Public or private."],
  ["locale", (r) => r.locale, "string", "NCES urban-centric locale of the campus."],
  ...COUNT_COLS,
  ["savorscout_url", (r) => r.url, "string", "The campus's page on SavorScout, with the places themselves."],
];
const VENUE_COLS = [
  ["venue", (r) => r.name, "string", "Venue name."],
  ["kind", (r) => r.kind, "string", "Kind of venue."],
  ["teams", (r) => r.teams, "string", "Teams that play there, for sports venues."],
  ["city", (r) => r.city, "string", "City."],
  ["state", (r) => r.state, "string", "State, two-letter code."],
  ["latitude", (r) => r.lat, "number", "The point distances are measured from. Airports, theme parks, national parks and race tracks are measured from their middle, so their walking-distance counts are low by nature."],
  ["longitude", (r) => r.lng, "number", "See latitude."],
  ...COUNT_COLS,
  ["savorscout_url", (r) => r.url, "string", "The venue's page on SavorScout."],
];
const CITY_COLS = [
  ["city", (r) => r.name, "string", "City."],
  ["state", (r) => r.state, "string", "State, two-letter code."],
  ["population", (r) => r.pop, "integer", "City population (Census estimate)."],
  ["latitude", (r) => r.lat, "number", "City center point."],
  ["longitude", (r) => r.lng, "number", "See latitude."],
  ["places_half_mile_of_center", (r) => r.h, "integer", "Places to eat within 0.5 mile of the center point (Overture Maps)."],
  ["places_3_miles_of_center", (r) => r.t, "integer", "Places to eat within 3 miles of the center point (Overture Maps)."],
  ["pct_independent", (r) => r.local, "number", "Share of places near the center that are not chains, in percent."],
  ["county", (r) => r.county, "string", "The county the city's County Business Patterns figures are for."],
  ["county_fips", (r) => r.fips, "string", "County FIPS code."],
  ["county_population", (r) => r.cpop, "integer", "County population (ACS 5-year)."],
  ["county_full_service_restaurants", (r) => r.fs, "integer", "Establishments, NAICS 722511, County Business Patterns 2022."],
  ["county_limited_service_restaurants", (r) => r.ls, "integer", "Establishments, NAICS 722513."],
  ["county_snack_and_coffee_bars", (r) => r.sn, "integer", "Establishments, NAICS 722515."],
  ["county_bars", (r) => r.bar, "integer", "Establishments, NAICS 722410."],
  ["county_total", (r) => r.total, "integer", "Sum of the four."],
  ["county_per_10k_people", (r) => r.per10k, "number", `County total per 10,000 residents. National figure: ${DINING.national.per10k}.`],
  ["county_full_to_limited_ratio", (r) => r.ratio, "number", `Full-service per limited-service restaurant. National figure: ${DINING.national.ratio}.`],
  ["savorscout_url", (r) => r.url, "string", "The city's page on SavorScout."],
];

const sizes = {
  "campuses.csv": csv("campuses.csv", CAMPUS_COLS, campusRows),
  "venues.csv": csv("venues.csv", VENUE_COLS, venueRows),
  "cities.csv": csv("cities.csv", CITY_COLS, cityRows),
};
const kb = (n) => `${Math.round(n / 1024)} KB`;

const CITE = `SavorScout (${PUBLISHED.slice(0, 4)}). Places to eat within walking distance of US college campuses and venues, version ${VERSION}. https://www.savorscout.net/data/. Built from Overture Maps Foundation places data (release ${RELEASE}).`;
const OVERTURE_CREDIT = "Overture Maps Foundation, overturemaps.org";

const dict = (title, cols) => `### ${title}\n\n| Column | Type | Meaning |\n|---|---|---|\n${cols.map(([n, , t, d]) => `| \`${n}\` | ${t} | ${d} |`).join("\n")}\n`;
fs.writeFileSync(path.join(OUT, "README.md"), `# SavorScout open data: places to eat within walking distance

Version ${VERSION}, published ${PUBLISHED}. Home: https://www.savorscout.net/data/

How many places to eat are within a short walk of every US college campus
(${fmt(campusRows.length)}), of ${fmt(venueRows.length)} stadiums, arenas, airports, hospitals,
museums and other venues, and around the centers of the ${fmt(cityRows.length)} largest US cities.

## Files

- \`campuses.csv\`: one row per campus, ranked by places within half a mile.
- \`venues.csv\`: one row per venue.
- \`cities.csv\`: one row per city, with county restaurant counts from the Census Bureau.

## License and credit

CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Use it for anything,
including commercially, as long as you credit SavorScout and link to
https://www.savorscout.net/data/. Suggested credit: "Data: SavorScout".

Suggested citation:

> ${CITE}

The place counts are derived from Overture Maps Foundation places data, which
is under CDLA-Permissive-2.0 (${OVERTURE_CREDIT}). The county figures in
cities.csv are from the US Census Bureau (County Business Patterns 2022 and
American Community Survey 5-year), which are public domain.

## Method

- Places: every place in the Overture Maps places release ${RELEASE} whose
  basic category is restaurant, casual eatery, fast-food restaurant or café,
  with an Overture confidence of 0.7 or more (0.85 when its operating status
  is unknown), and not marked closed. Grocery stores, bars and caterers are
  not in those categories. Places whose map pin sits far from their own
  address's ZIP code are dropped as misplaced.
- Distances are straight-line ("as the crow flies") from the campus or venue
  point. Half a mile is about a 10-minute walk; real walks are longer where
  streets don't go straight.
- Campus points are IPEDS coordinates, corrected by hand where the IPEDS point
  sits off the main campus. Online-only institutions and district offices are
  left out.
- A count is of listed places. Map data misses some places and keeps some that
  have closed; Overture is among the most complete open sources, but treat any
  single count as an estimate, and differences of a few places as noise.
- Chain: a place whose name, or brand in the data, appears 15 or more times
  across the US. A name many unrelated restaurants share (China One, Golden
  Dragon) is not a chain: their listings almost never give the same website.
  Under a quarter of them giving the commonest one marks a shared name.
- Duplicates: two listings of one name within about 350 feet, or at the same
  street address, are counted once. Two sources can pin one door up to a few
  miles apart; the pin kept is the one the data is surest of.

## Columns

${dict("campuses.csv", CAMPUS_COLS)}
${dict("venues.csv", VENUE_COLS)}
${dict("cities.csv", CITY_COLS)}`);

fs.writeFileSync(path.join(OUT, "datapackage.json"), JSON.stringify({
  name: "savorscout-walkable-food",
  title: "Places to eat within walking distance of US college campuses and venues",
  version: VERSION,
  created: PUBLISHED,
  homepage: `${ORIGIN}/data/`,
  licenses: [{ name: "CC-BY-4.0", path: "https://creativecommons.org/licenses/by/4.0/", title: "Creative Commons Attribution 4.0" }],
  sources: [
    { title: `Overture Maps Foundation places, release ${RELEASE}`, path: "https://overturemaps.org/", license: "CDLA-Permissive-2.0" },
    { title: "US Census Bureau, County Business Patterns 2022", path: "https://www.census.gov/programs-surveys/cbp.html" },
    { title: "IPEDS, National Center for Education Statistics", path: "https://nces.ed.gov/ipeds/" },
  ],
  resources: [["campuses", CAMPUS_COLS], ["venues", VENUE_COLS], ["cities", CITY_COLS]].map(([n, cols]) => ({
    name: n, path: `${n}.csv`, format: "csv", mediatype: "text/csv", encoding: "utf-8",
    schema: { fields: cols.map(([name, , type, description]) => ({ name, type, description })) },
  })),
}, null, 2));

/* ---------- findings ---------- */

const H = campusRows.map((r) => r.h);
const zero = campusRows.filter((r) => r.h === 0);
const under5 = campusRows.filter((r) => r.h < 5);
const zeroMile = campusRows.filter((r) => r.m === 0);
const by = (key, label) => {
  const g = new Map();
  for (const r of campusRows) {
    const k = key(r);
    if (k == null || k === "") continue;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(r);
  }
  return [...g].map(([k, rs]) => ({ k, label: label(k), n: rs.length, med: median(rs.map((r) => r.h)), zero: pct(rs.filter((r) => r.h === 0).length, rs.length) }));
};
const bySize = by((r) => r.sz, (k) => SIZE[k]).sort((a, b) => a.k - b.k);
const byLocale = by((r) => (r.lc ? Math.floor(r.lc / 10) : null), (k) => LOCALE_GROUP[k]).sort((a, b) => a.k - b.k);
const byControl = by((r) => r.control, (k) => k);
const byState = by((r) => r.state, (k) => STATES[k] || k).filter((s) => s.n >= 10).sort((a, b) => b.med - a.med || a.label.localeCompare(b.label));
const rural = byLocale.find((x) => x.k === 4);
const city = byLocale.find((x) => x.k === 1);
const big = campusRows.filter((r) => r.sz === 5);
const bigLow = [...big].sort((a, b) => a.h - b.h || a.name.localeCompare(b.name)).slice(0, 8);

/* ---------- pages ---------- */

const write = (rel, html) => fs.writeFileSync(path.join(BUILD, rel), html);
const maxH = campusRows[0].h;
const bar = (n, max) => `<span class="bar"><i style="width:${Math.max(0.5, (80 * n) / max).toFixed(1)}%"></i><b>${fmt(n)}</b></span>`;
const rankRow = (r, max) => `        <tr><td class="rk">${r.rank}</td><td class="sch">${r.url ? `<a href="/campus/${r.s}">${esc(r.name)}</a>` : esc(r.name)}<small>${esc(r.city)}, ${esc(r.state)}</small></td><td class="ct">${bar(r.h, max)}</td></tr>`;

function dataPage() {
  const url = HUB.url;
  const trail = [HOME, HUB];
  const med = median(H);
  const top = campusRows.slice(0, 25);
  const sizeRow = (s) => `<tr><th>${esc(s.label)}</th><td>${fmt(s.n)}</td><td>${s.med}</td><td>${s.zero}%</td></tr>`;
  const title = "Open Data: Places to Eat Near Every US College Campus";
  const desc = `Free dataset: places to eat within a 10-minute walk of ${fmt(campusRows.length)} US college campuses and ${fmt(venueRows.length)} venues. CSV downloads, CC BY 4.0.`;

  const body = `      ${crumbHtml(trail)}
      <h1>How far is food from every US college campus?</h1>
      <p class="lede">An open dataset of the places to eat within walking distance of ${fmt(campusRows.length)} US college campuses, ${fmt(venueRows.length)} stadiums, airports, hospitals and other venues, and the ${fmt(cityRows.length)} largest cities. Free to download and reuse, with credit.</p>
      <div class="stats">
        <div class="stat"><b>${med}</b><span>places to eat within a 10-minute walk of the typical campus</span></div>
        <div class="stat"><b>${fmt(zero.length)}</b><span>campuses (${pct(zero.length, campusRows.length)}%) with none within half a mile</span></div>
        <div class="stat"><b>${rural.zero}%</b><span>of rural campuses have no place to eat within a 10-minute walk</span></div>
      </div>
      <p><a class="cta" href="/data/campuses.csv" download>Download campuses.csv</a></p>

      <h2>What the data shows</h2>
      <ul>
        <li><strong>The typical campus has ${med} places to eat within half a mile</strong>, about a 10-minute walk. The average is ${Math.round(H.reduce((a, b) => a + b, 0) / H.length)}, pulled up by city campuses with hundreds.</li>
        <li><strong>${fmt(zero.length)} campuses (${pct(zero.length, campusRows.length)}%) have no listed place to eat within half a mile</strong>, ${fmt(under5.length)} have fewer than five, and ${fmt(zeroMile.length)} have none within a mile.</li>
        <li><strong>Where a campus is matters more than how big it is.</strong> The median city campus has ${city.med} places within a 10-minute walk and ${city.zero}% have none; the median rural campus has ${rural.med}, and ${rural.zero}% have none.</li>
        <li><strong>Big universities are usually, not always, surrounded by food.</strong> Among the ${big.length} campuses with 20,000 or more students the median is ${median(big.map((r) => r.h))}, led by ${esc(big[0].name)} (${fmt(big[0].h)}). ${esc(bigLow[0].name)} has ${bigLow[0].h}.</li>
        <li><strong>By state</strong> (10 or more campuses), the highest medians are ${byState.slice(0, 3).map((s) => `${esc(s.label)} (${s.med})`).join(", ")}; the lowest are ${byState.slice(-3).reverse().map((s) => `${esc(s.label)} (${s.med})`).join(", ")}.</li>
        <li>Within a mile of the median campus, ${median(campusRows.filter((r) => r.chain !== "").map((r) => r.chain))}% of places are chains, across ${median(campusRows.map((r) => r.kinds))} kinds of food.</li>
      </ul>

      <h2>The 25 campuses with the most food within a 10-minute walk</h2>
      <table class="rank-tbl">
        <thead><tr><th class="rk">Rank</th><th>Campus</th><th class="ct">Places within ½ mile</th></tr></thead>
        <tbody>
${top.map((r) => rankRow(r, maxH)).join("\n")}
        </tbody>
      </table>
      <p><a href="/data/campus-ranking">See all ${fmt(campusRows.length)} campuses ranked</a>, or find one school's page from <a href="/campus/">the campus directory</a>.</p>

      <h2>By campus size, setting and state</h2>
      <h3>By enrollment</h3>
      <table class="tbl">
        <thead><tr><th>Students</th><th>Campuses</th><th>Median within ½ mile</th><th>With none</th></tr></thead>
        <tbody>${bySize.map(sizeRow).join("")}</tbody>
      </table>
      <h3>By setting (NCES locale)</h3>
      <table class="tbl">
        <thead><tr><th>Setting</th><th>Campuses</th><th>Median within ½ mile</th><th>With none</th></tr></thead>
        <tbody>${byLocale.map(sizeRow).join("")}</tbody>
      </table>
      <h3>Public and private</h3>
      <table class="tbl">
        <thead><tr><th>Control</th><th>Campuses</th><th>Median within ½ mile</th><th>With none</th></tr></thead>
        <tbody>${byControl.sort((a, b) => b.n - a.n).map(sizeRow).join("")}</tbody>
      </table>
      <h3>By state (10 or more campuses)</h3>
      <table class="tbl">
        <thead><tr><th>State</th><th>Campuses</th><th>Median within ½ mile</th><th>With none</th></tr></thead>
        <tbody>${byState.map(sizeRow).join("")}</tbody>
      </table>

      <h2>Download</h2>
      <ul class="cards">
        <li class="card"><a href="/data/campuses.csv" download>campuses.csv</a><span class="meta">${fmt(campusRows.length)} campuses · ${CAMPUS_COLS.length} columns · ${kb(sizes["campuses.csv"])}</span></li>
        <li class="card"><a href="/data/venues.csv" download>venues.csv</a><span class="meta">${fmt(venueRows.length)} stadiums, airports, hospitals and more · ${kb(sizes["venues.csv"])}</span></li>
        <li class="card"><a href="/data/cities.csv" download>cities.csv</a><span class="meta">${fmt(cityRows.length)} cities, with Census county counts · ${kb(sizes["cities.csv"])}</span></li>
        <li class="card"><a href="/data/README.md">README.md</a><span class="meta">Every column explained, method, license</span></li>
        <li class="card"><a href="/data/datapackage.json">datapackage.json</a><span class="meta">Frictionless Data descriptor with column types</span></li>
      </ul>
      <p>Want a map instead of a spreadsheet? <a href="/embed/">Embed a free map</a> of the places to eat around any campus or venue on your own site.</p>
      <p>Each campus row carries its IPEDS <code>unitid</code>, so it joins directly to federal college data (enrollment, cost, graduation rates). Each row also links to the SavorScout page that lists the places themselves.</p>

      <h2>License and how to credit</h2>
      <p>The dataset is under <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">Creative Commons Attribution 4.0</a>: use it for anything, including stories, research, class projects and commercial work, as long as you credit SavorScout with a link to this page.</p>
      <p class="qa">Data: <a href="https://www.savorscout.net/data/">SavorScout</a>, from Overture Maps places data.</p>
      <p>For a paper or a footnote:</p>
      <p class="note">${esc(CITE)}</p>
      <p>The place counts are derived from <a href="https://overturemaps.org/" rel="noopener">Overture Maps Foundation</a> places data (CDLA-Permissive-2.0; ${esc(OVERTURE_CREDIT)}). The county figures are from the US Census Bureau and are public domain.</p>

      <h2>How it was counted</h2>
      <ul>
        <li><strong>Places</strong> are the restaurants, casual eateries, fast-food places and cafés in the Overture Maps places release ${esc(RELEASE)} (${esc(MONTH)}), with Overture's confidence score of 0.7 or more and not marked closed. Grocery stores, bars and caterers are not counted.</li>
        <li><strong>Chains</strong> are places whose name, or brand in the data, appears 15 or more times across the US. A name that many unrelated restaurants share, such as China One or Golden Dragon, is not a chain: their listings almost never give the same website.</li>
        <li><strong>Duplicates</strong>: two listings of one name within about 350 feet, or at the same street address, are counted once, keeping the map pin the data is surest of.</li>
        <li><strong>Distances</strong> are straight lines from the campus point. Half a mile is about a 10-minute walk; a real walk is longer where streets don't run straight.</li>
        <li><strong>Campus points</strong> are the federal IPEDS coordinates, corrected by hand where that point sits off the main campus. Online-only schools and district offices are left out.</li>
        <li><strong>Limits:</strong> map data misses some places and keeps some that have closed. Treat one campus's count as an estimate and a difference of a few places as noise. Comparisons across hundreds of campuses are far sturdier than any single number.</li>
      </ul>
      <p>The same counts appear on every campus page, and the build checks that they match. More on our sources: <a href="/about/data">where our data comes from</a>.</p>

      <h2>Questions</h2>
      <div class="faq">
        <h3>Can I use this in an article, a paper or an app?</h3>
        <p>Yes. Credit SavorScout and link to this page; you don't need to ask first. How every figure is counted is on <a href="/about/data">where the numbers come from</a>.</p>
        <h3>Why does a campus I know have a low count?</h3>
        <p>Usually because the food is just past half a mile, or along a road the map lists under another town. The <code>places_1_mile</code> and <code>nearest_place_miles</code> columns show how far the nearest food really is.</p>
        <h3>How often is it updated?</h3>
        <p>When Overture publishes a new places release and we rebuild the site. This is version ${VERSION}; the version and the Overture release are in the README.</p>
      </div>
      <hr>
      <p><a href="/data/campus-ranking">Every campus ranked</a> &middot;
         <a href="/rankings/">College food rankings</a> &middot;
         <a href="/campus/">Restaurants near every campus</a> &middot;
         <a href="/about/data">Our data sources</a></p>`;

  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Dataset",
        name: "Places to eat within walking distance of US college campuses and venues",
        alternateName: "SavorScout campus food access dataset",
        description: `Counts of places to eat within 0.25, 0.5, 1 and 3 miles of ${campusRows.length} US college campuses (with IPEDS UNITID), ${venueRows.length} stadiums, arenas, airports, hospitals and other venues, and the ${cityRows.length} largest US cities, with chain share, fast food, cafés, kinds of food and the busiest food street. Derived from Overture Maps places data; county restaurant counts from the US Census Bureau.`,
        url,
        sameAs: `${ORIGIN}/data/campus-ranking`,
        version: VERSION,
        datePublished: PUBLISHED,
        dateModified: PUBLISHED,
        license: "https://creativecommons.org/licenses/by/4.0/",
        isAccessibleForFree: true,
        creator: { "@type": "Organization", name: "SavorScout", url: `${ORIGIN}/` },
        publisher: { "@type": "Organization", name: "SavorScout", url: `${ORIGIN}/` },
        keywords: ["college campuses", "food access", "restaurants", "walkability", "food deserts", "higher education", "IPEDS", "Overture Maps", "United States"],
        spatialCoverage: { "@type": "Place", name: "United States" },
        temporalCoverage: RELEASE.slice(0, 7),
        variableMeasured: CAMPUS_COLS.slice(10, 19).map(([n, , , d]) => ({ "@type": "PropertyValue", name: n, description: d })),
        isBasedOn: [
          /* Google reads each of these as a Dataset of its own and asks for a
             description and a creator even on a reference. */
          { "@type": "Dataset", name: `Overture Maps places, release ${RELEASE}`, url: "https://overturemaps.org/",
            description: "Open map data of places, restaurants and cafes among them, published by the Overture Maps Foundation.",
            license: "https://cdla.dev/permissive-2-0/",
            creator: { "@type": "Organization", name: "Overture Maps Foundation", url: "https://overturemaps.org/" } },
          { "@type": "Dataset", name: "County Business Patterns 2022", url: "https://www.census.gov/programs-surveys/cbp.html",
            description: "Annual counts of business establishments by industry and county, from the US Census Bureau.",
            license: "https://www.usa.gov/government-works",
            creator: { "@type": "Organization", name: "US Census Bureau", url: "https://www.census.gov/" } },
          { "@type": "Dataset", name: "IPEDS", url: "https://nces.ed.gov/ipeds/",
            description: "The Integrated Postsecondary Education Data System: the US Department of Education's annual survey of colleges and universities.",
            license: "https://www.usa.gov/government-works",
            creator: { "@type": "Organization", name: "National Center for Education Statistics", url: "https://nces.ed.gov/" } },
        ],
        citation: CITE,
        distribution: [
          ["campuses.csv", "text/csv"], ["venues.csv", "text/csv"], ["cities.csv", "text/csv"], ["datapackage.json", "application/json"],
        ].map(([f, t]) => ({ "@type": "DataDownload", encodingFormat: t, contentUrl: `${ORIGIN}/data/${f}`, name: f })),
      },
      breadcrumb(trail),
    ],
  });
  write("data/index.html", render(shell, { title, desc, url, body, ld, who: WHO }));
  return { loc: url, pri: "0.8", freq: "monthly" };
}

function rankingPage() {
  const url = `${ORIGIN}/data/campus-ranking`;
  const trail = [HOME, HUB, { name: "Every campus ranked", url }];
  const title = "Every US College Ranked by Restaurants Within a 10-Minute Walk";
  const desc = `All ${fmt(campusRows.length)} US college campuses ranked by how many places to eat are within half a mile, from ${campusRows[0].name} (${fmt(campusRows[0].h)}) down.`;
  const body = `      ${crumbHtml(trail)}
      <h1>Every US college campus, ranked by food within a 10-minute walk</h1>
      <p class="lede">${fmt(campusRows.length)} campuses, ranked by the number of places to eat within half a mile, counted the same way for each from Overture Maps data (${esc(MONTH)}). Each name links to that campus's page with the places themselves.</p>
      <p>Ties share a rank. <a href="/data/">About this dataset</a>, its method and license; <a href="/data/campuses.csv" download>download it as a spreadsheet</a>.</p>

      <h2>All campuses</h2>
      <table class="rank-tbl">
        <thead><tr><th class="rk">Rank</th><th>Campus</th><th class="ct">Places within ½ mile</th></tr></thead>
        <tbody>
${campusRows.map((r) => rankRow(r, maxH)).join("\n")}
        </tbody>
      </table>
      <hr>
      <p><a href="/data/">The open dataset</a> &middot; <a href="/rankings/">Rankings by conference and state</a> &middot; <a href="/campus/">Campus directory</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ItemList",
        name: title,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        /* The schema lists the top 100, so it says 100: a count that differs
           from the list it describes is a structured-data error. */
        numberOfItems: Math.min(100, campusRows.length),
        itemListElement: campusRows.slice(0, 100).map((r, i) => ({ "@type": "ListItem", position: i + 1, name: r.name, ...(r.url ? { url: r.url } : {}) })),
      },
      breadcrumb(trail),
    ],
  });
  write("data/campus-ranking.html", render(shell, { title, desc, url, body, ld, who: WHO }));
  return { loc: url, pri: "0.7", freq: "monthly" };
}

emit("data", [dataPage(), rankingPage()]);
console.log(`${WHO}: ${campusRows.length} campuses, ${venueRows.length} venues, ${cityRows.length} cities; median ${median(H)}, ${zero.length} with none within half a mile`);
