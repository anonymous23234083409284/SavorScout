/* /data/ — the Savor Scout open dataset: how many places to eat are a short
 * walk or drive from every US college campus and from thousands of stadiums,
 * airports, hospitals and other venues, plus the figures behind the city pages.
 *
 * WHY THIS EXISTS
 * Reporters, researchers and students cite data they can download. A page of
 * restaurants near one campus gets read; a table of every campus, with a
 * method and a license, gets linked. So the numbers the site already shows,
 * page by page, are also published here as files: free to reuse under
 * CC BY 4.0 with credit to Savor Scout, and counted the same way for every
 * row so any two campuses can be compared.
 *
 * WHAT IT WRITES
 *   build/data/index.html            the dataset page: findings, downloads, method, license
 *   build/data/campus-ranking.html   every campus, ranked, each linked to its page
 *   build/data/campuses.csv          one row per campus
 *   build/data/venues.csv            one row per venue
 *   build/data/cities.csv            one row per city
 *   build/data/README.md             the data dictionary
 *   build/data/datapackage.json      Frictionless Data descriptor
 *
 * Walking and driving counts are read from data/around.json, the file the
 * pages themselves read. Straight-line counts are from data/dataset.json
 * (fetch-nearby-places.py), city figures from data/city-stats.json. All count
 * only places confirmed open, and all leave out the places that only a local
 * health inspection proves (`ev`), because few cities publish those and a table
 * is for comparing. One column says how many that is within a 10-minute walk, so
 * a row can be matched to its page.
 */
const fs = require("fs");
const path = require("path");
const {
  BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, dataMonth, isParked, MERGED,
} = require("./lib/page");
const { CAMPUSES } = require("./lib/campuses");

const WHO = "make-dataset";
const DATA = path.join(__dirname, "data");
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
const DS = read("dataset.json");
const { AROUND, aroundFor } = require("./lib/around");
const CITY = read("city-stats.json").cities;
const { even } = require("./lib/city-ranks");
const DINING = read("city-dining.json");
const CITIES = read("us-cities.json");
const UNITIDS = read("campus-unitids.json");
const VENUES = read("near-points.json");
const STATES = require("./data/states");

const { KINDS } = require("./lib/kinds");

const shell = shellOrDie(WHO);
const OUT = path.join(BUILD, "data");
fs.mkdirSync(OUT, { recursive: true });

const RELEASE = DS.source.replace(/^.*release /, "");
const MONTH = dataMonth(DS.source);
const VERSION = "2026.12.28";
const PUBLISHED = "2026-12-28";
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

/* What a page's own file says: places by walk and by drive, and what is known about them. */
function facts(key) {
  const A = aroundFor(key);
  if (!A) die(`no walking times for ${key}`);
  const foot = A.list.filter((p) => p.ver & 14).map((p) => p.w).filter((w) => w !== null), { w, d, n, ind } = A.ev;
  return { w5: w[0], w10: w[1], w15: w[2], w20: w[3], d5: d[0], d10: d[1], min: foot.length ? Math.min(...foot) : "", paper: A.w[1] - w[1],
    area: A.how === "w20" ? "20-minute walk" : `${A.how.slice(1)}-minute drive`, n, late: A.late, ind: n ? Math.round((1000 * ind) / n) / 10 : "" };
}

/* Every campus, including the few with nothing around them: those are the
   answer to "which campus is farthest from food", so leaving them out would
   bias every figure below. Schools in data/merged.json are left out: online
   divisions, a second name on one campus, and colleges that have closed. Its
   suburbs stay in: a city whose page was folded into a neighbor's is still a city. */
const campusRows = CAMPUSES.filter((c) => !MERGED.pages[`/campus/${c.s}`]).map((c) => {
  const d = DS.pages.campus[c.s];
  if (!d) die(`no dataset row for campus ${c.s}`);
  return {
    s: c.s, name: c.n, unitid: c.id || UNITIDS[c.s] || "", city: c.c, state: c.r, lat: c.lat, lng: c.lng,
    sz: c.sz, size: SIZE[c.sz] || "", control: c.pub ? "Public" : "Private", lc: c.lc, locale: LOCALE[c.lc] || "",
    ...facts(`campus/${c.s}`), q: d.q, h: d.h, m: d.m, t: d.t, near: d.near < 0 ? "" : d.near,
    chain: d.chain == null ? "" : d.chain, ff: d.ff, cafe: d.cafe, kinds: d.kinds, top: topText(d.top), street: d.street && d.street[0] ? d.street[0][0] : "",
    url: isParked(`/campus/${c.s}`) ? "" : `${ORIGIN}/campus/${c.s}`,   // no link to a parked page
  };
}).sort((a, b) => b.w10 - a.w10 || b.w20 - a.w20 || a.name.localeCompare(b.name));
campusRows.forEach((r, i) => { r.rank = i && r.w10 === campusRows[i - 1].w10 ? campusRows[i - 1].rank : i + 1; });

const venueRows = VENUES.map((v) => {
  const d = DS.pages.venue[v.s];
  if (!d) die(`no dataset row for venue ${v.s}`);
  if (!KINDS[v.k]) die(`no label for venue kind ${v.k}`);
  return {
    s: v.s, name: v.n, kind: KINDS[v.k].label, teams: v.teams || "", city: v.c, state: v.r, lat: v.lat, lng: v.lng,
    ...facts(`near/${v.s}`), q: d.q, h: d.h, m: d.m, t: d.t, near: d.near < 0 ? "" : d.near,
    chain: d.chain == null ? "" : d.chain, ff: d.ff, cafe: d.cafe, kinds: d.kinds, top: topText(d.top),
    street: d.street && d.street[0] ? d.street[0][0] : "", url: isParked(`/near/${v.s}`) ? "" : `${ORIGIN}/near/${v.s}`,
  };
}).sort((a, b) => a.kind.localeCompare(b.kind) || b.w10 - a.w10 || a.name.localeCompare(b.name));

const cityRows = CITIES.filter((c) => CITY[c.s] && AROUND.pages[`eat/${c.s}`]).map((c) => {
  const C = CITY[c.s], E = even(C), cb = DINING.cities[c.s] || {}, top = E.pk && E.pk[0];
  return {
    s: c.s, name: c.c, state: c.r, lat: c.lat, lng: c.lng, ...facts(`eat/${c.s}`),
    all: E.n, insp: C.n - E.n, indep: E.n ? Math.round((1000 * E.ind) / E.n) / 10 : "", hrs: C.hrs, open11: C.late, h24: C.h24, div: E.n >= 150 && E.div ? E.div : "",
    blocks: top ? top[1] : "", where: top ? top[0].join(" and ") : "",
    county: cb.county || "", fips: cb.fips || "", cpop: cb.cpop || "",
    fs: cb.fs ?? "", ls: cb.ls ?? "", sn: cb.sn ?? "", bar: cb.bar ?? "", total: cb.total ?? "",
    per10k: cb.per10k ?? "", ratio: cb.ratio ?? "", url: isParked(`/eat/${c.s}`) ? "" : `${ORIGIN}/eat/${c.s}`,
  };
}).sort((a, b) => b.all - a.all || a.name.localeCompare(b.name));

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
const WALK_COLS = [
  ["places_5_min_walk", (r) => r.w5, "integer", "Places to eat within a 5-minute walk along streets and paths, at 3 mph, starting from the nearest edge of the grounds where the map has an outline and from the point given otherwise."],
  ["places_10_min_walk", (r) => r.w10, "integer", "The same, within a 10-minute walk. The headline figure."],
  ["more_by_inspection_10_min_walk", (r) => r.paper, "integer", "Further places within a 10-minute walk that only a local health inspection proves open. In no other column, because few cities publish inspections; add it to places_10_min_walk to get the number on the place's own page."],
  ["places_15_min_walk", (r) => r.w15, "integer", "The same, within a 15-minute walk."],
  ["places_20_min_walk", (r) => r.w20, "integer", "The same, within a 20-minute walk."],
  ["places_5_min_drive", (r) => r.d5, "integer", "Places to eat within a 5-minute drive, without traffic, counting every place up to 3.4 miles from the point."],
  ["places_10_min_drive", (r) => r.d10, "integer", "The same, within a 10-minute drive. Where a freeway is close, more can lie just past that; most of those are not counted."],
  ["nearest_walk_minutes", (r) => r.min, "integer", "Minutes on foot to the closest place (blank if the map shows none that can be reached on foot)."],
];
const COUNT_COLS = [
  ...WALK_COLS,
  ["area_described", (r) => r.area, "string", "The walk or drive that the next three columns describe: a 20-minute walk, or a short drive where few places can be walked to."],
  ["places_in_area", (r) => r.n, "integer", "Places to eat in that area."],
  ["open_to_11pm", (r) => r.late, "integer", "Places in that area posting hours to 11 PM or later on at least four nights a week. A minimum: not every place posts hours."],
  ["pct_independent", (r) => r.ind, "number", "Share of places in that area that are not part of a chain, in percent."],
  ["places_quarter_mile", (r) => r.q, "integer", "Places to eat within 0.25 mile in a straight line from the point."],
  ["places_half_mile", (r) => r.h, "integer", "Places to eat within 0.5 mile in a straight line."],
  ["places_1_mile", (r) => r.m, "integer", "Places to eat within 1 mile in a straight line."],
  ["places_3_miles", (r) => r.t, "integer", "Places to eat within 3 miles in a straight line."],
  ["nearest_place_miles", (r) => r.near, "number", "Straight-line distance to the closest place to eat, in miles (blank if none within 3 miles)."],
  ["pct_chain_1mi", (r) => r.chain, "number", "Share of places within 1 mile that are chains (on a brand's store list, or a name found 15+ times in the US other than one many unrelated restaurants share), in percent. Blank if none."],
  ["fast_food_1mi", (r) => r.ff, "integer", "Fast-food places within 1 mile."],
  ["cafes_1mi", (r) => r.cafe, "integer", "Coffee shops and cafés within 1 mile."],
  ["food_types_1mi", (r) => r.kinds, "integer", "Distinct kinds of food (cuisines and formats such as pizza, sushi or bakery) within 1 mile."],
  ["top_food_types_1mi", (r) => r.top, "string", "The three most common kinds within 1 mile, with counts, separated by semicolons."],
  ["busiest_food_street", (r) => r.street, "string", "The street with the most places to eat within 1 mile (blank if no street has 3 or more)."],
];
const CAMPUS_COLS = [
  ["rank", (r) => r.rank, "integer", "Rank by places_10_min_walk, most first; ties share a rank."],
  ["campus", (r) => r.name, "string", "Institution name, as the school writes it today. Join on unitid, not on this."],
  ["unitid", (r) => r.unitid, "integer", "IPEDS UNITID, to join with federal college data."],
  ["city", (r) => r.city, "string", "City (IPEDS)."],
  ["state", (r) => r.state, "string", "State or territory, two-letter code."],
  ["latitude", (r) => r.lat, "number", "Campus point the distances are measured from (IPEDS coordinates, corrected by hand for some campuses)."],
  ["longitude", (r) => r.lng, "number", "See latitude."],
  ["enrollment_size", (r) => r.size, "string", "IPEDS institution size category (total students)."],
  ["control", (r) => r.control, "string", "Public or private."],
  ["locale", (r) => r.locale, "string", "NCES urban-centric locale of the campus."],
  ...COUNT_COLS,
  ["savorscout_url", (r) => r.url, "string", "The campus's page on Savor Scout, with the places themselves. Blank where there is no page."],
];
const VENUE_COLS = [
  ["venue", (r) => r.name, "string", "Venue name."],
  ["kind", (r) => r.kind, "string", "Kind of venue."],
  ["teams", (r) => r.teams, "string", "Teams that play there, for sports venues."],
  ["city", (r) => r.city, "string", "City."],
  ["state", (r) => r.state, "string", "State, two-letter code."],
  ["latitude", (r) => r.lat, "number", "The point straight-line distances are measured from. Walks start at the edge of the grounds where the map has one, and drives from an airport start at its terminals. Food inside an airport is in none of the counts."],
  ["longitude", (r) => r.lng, "number", "See latitude."],
  ...COUNT_COLS,
  ["savorscout_url", (r) => r.url, "string", "The venue's page on Savor Scout. Blank where there is no page."],
];
const CITY_COLS = [
  ["city", (r) => r.name, "string", "City."],
  ["state", (r) => r.state, "string", "State, two-letter code."],
  ["latitude", (r) => r.lat, "number", "City center point."],
  ["longitude", (r) => r.lng, "number", "See latitude."],
  ["places_in_city", (r) => r.all, "integer", "Places to eat confirmed open with this city in their address, however many a local health inspection alone would add (next column)."],
  ["more_by_inspection_in_city", (r) => r.insp, "integer", "Further places in the city that only a local health inspection proves open. In no other column, because few cities publish inspections."],
  ["pct_independent", (r) => r.indep, "number", "Share of them that are not part of a chain, in percent."],
  ["places_with_hours", (r) => r.hrs, "integer", "How many of them post opening hours we can read."],
  ["open_to_11pm", (r) => r.open11, "integer", "How many of those post hours to 11 PM or later on at least four nights a week."],
  ["open_24_hours", (r) => r.h24, "integer", "How many post 24-hour service."],
  ["cuisine_diversity_index", (r) => r.div, "number", "How many equally common kinds of food would give the city the mix it has (exponential of the Shannon entropy). Blank for cities with fewer than 150 places."],
  ["most_places_in_a_third_of_a_mile", (r) => r.blocks, "integer", "Places within a third of a mile of the busiest spot in the city."],
  ["busiest_spot", (r) => r.where, "string", "The streets that spot is on."],
  ...WALK_COLS.map(([n, g, t, d]) => [n.replace(/^places_(\d+_min_\w+)$/, "center_$1").replace(/^nearest/, "center_nearest").replace(/^more_by/, "center_more_by"), g, t, `From the city center. ${d.replace(/, starting from the nearest edge.*$/, ".").replace(" The headline figure.", "").replace("places_10_min_walk", "center_10_min_walk")}`]),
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
  ["savorscout_url", (r) => r.url, "string", "The city's page on Savor Scout. Blank where there is no page."],
];

const sizes = {
  "campuses.csv": csv("campuses.csv", CAMPUS_COLS, campusRows),
  "venues.csv": csv("venues.csv", VENUE_COLS, venueRows),
  "cities.csv": csv("cities.csv", CITY_COLS, cityRows),
};
const kb = (n) => `${Math.round(n / 1024)} KB`;

const CITE = `Savor Scout (${PUBLISHED.slice(0, 4)}). Places to eat within walking distance of US college campuses and venues, version ${VERSION}. https://www.savorscout.net/data/. Built from Overture Maps Foundation places data (release ${RELEASE}) and OpenStreetMap.`;
const OVERTURE_CREDIT = "Overture Maps Foundation, overturemaps.org";

const dict = (title, cols) => `### ${title}\n\n| Column | Type | Meaning |\n|---|---|---|\n${cols.map(([n, , t, d]) => `| \`${n}\` | ${t} | ${d} |`).join("\n")}\n`;
fs.writeFileSync(path.join(OUT, "README.md"), `# Savor Scout open data: places to eat within walking distance

Version ${VERSION}, published ${PUBLISHED}. Home: https://www.savorscout.net/data/

How many places to eat are within a short walk of every US college campus
(${fmt(campusRows.length)}), of ${fmt(venueRows.length)} stadiums, arenas, airports, hospitals,
museums and other venues, and around the centers of ${fmt(cityRows.length)} US cities.
Only places something shows to be open are counted.

## Files

- \`campuses.csv\`: one row per campus, ranked by places within a 10-minute walk.
- \`venues.csv\`: one row per venue.
- \`cities.csv\`: one row per city: its places, chains, late hours and variety, and
  county restaurant counts from the Census Bureau.

## License and credit

CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Use it for anything,
including commercially, as long as you credit Savor Scout and link to
https://www.savorscout.net/data/. Suggested credit: "Data: Savor Scout".

Suggested citation:

> ${CITE}

The place counts are derived from Overture Maps Foundation places data, which
is under CDLA-Permissive-2.0 (${OVERTURE_CREDIT}). Walking and driving times
use streets, paths and outlines from OpenStreetMap, © OpenStreetMap
contributors, under the Open Database License (openstreetmap.org/copyright).
Brands' store lists are from All the Places (CC0). The county figures in
cities.csv are from the US Census Bureau (County Business Patterns 2022 and
American Community Survey 5-year), which are public domain.

## Method

- Places: restaurants, fast-food places, cafés, coffee, juice and tea shops,
  bakeries, ice cream shops and bars that serve food, from the Overture Maps
  places release ${RELEASE}, kept only when at least one of these shows the
  place is open: the brand's own store list, the place's own website showing
  this address or phone number, or an owner-kept map record with the highest
  confidence. A place that a health inspection file or its own website says is
  closed is left out, and so are grocery and convenience stores, caterers and
  food trucks. A place whose map point is not at its street address is left out.
- Walks follow streets and paths someone can use on foot, at 3 mph, slower on
  steps. They start from the nearest edge of the campus or grounds where the map
  has an outline, and from the point given otherwise. OpenStreetMap has no
  outline for Cornell University or Southern Illinois University Carbondale, so
  theirs is drawn around the buildings it does map.
- Drives follow one-way streets at each road class's usual speed, without
  traffic. They take in every place up to 3.4 miles from the point; where a
  freeway is close, more can be within 10 minutes. From an airport they start at
  the terminals, and the food inside the airport is in none of the counts: most
  of it takes a boarding pass.
- Straight-line columns are measured from the point given ("as the crow
  flies").
- Campus points are IPEDS coordinates, corrected by hand where the IPEDS point
  is an office or sits off the main campus. A college with several campuses is
  measured from one of them, the one its page names. Online-only institutions
  and district offices are left out, and so are colleges and venues that have
  closed for good.
- Every count holds every row to the same proof. New York, Florida, Chicago,
  Seattle, Boston, Austin, Delaware and a few others publish their restaurant
  inspections as data, which proves small places open there that could not be
  proved elsewhere. Those places are left out of every count but two, the
  \`more_by_inspection\` columns, so that rows can be compared.
- A count is a minimum. No list is complete, and a place that has closed since
  it was checked is still counted, so treat differences of a few places as noise.
- Chain: a place on a brand's store list, or whose name appears 15 or more times
  across the US. A name many unrelated restaurants share (China One, Golden
  Dragon) is not a chain.
- Duplicates: two listings at one door are counted once.
- Versions before 2026.12.28 counted every place on the map with a confidence of
  0.7 or more, by straight-line distance, and left out coffee shops the map files
  separately. Their numbers are not comparable with these.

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
    { title: "OpenStreetMap contributors, by way of Overture Maps transportation and base data", path: "https://www.openstreetmap.org/copyright", license: "ODbL-1.0" },
    { title: "All the Places", path: "https://www.alltheplaces.xyz/", license: "CC0-1.0" },
  ],
  resources: [["campuses", CAMPUS_COLS], ["venues", VENUE_COLS], ["cities", CITY_COLS]].map(([n, cols]) => ({
    name: n, path: `${n}.csv`, format: "csv", mediatype: "text/csv", encoding: "utf-8",
    schema: { fields: cols.map(([name, , type, description]) => ({ name, type, description })) },
  })),
}, null, 2));

/* ---------- findings ---------- */

const H = campusRows.map((r) => r.w10);
const zero = campusRows.filter((r) => r.w10 === 0);
const under5 = campusRows.filter((r) => r.w10 < 5);
const zeroMile = campusRows.filter((r) => r.w20 === 0);
const by = (key, label) => {
  const g = new Map();
  for (const r of campusRows) {
    const k = key(r);
    if (k == null || k === "") continue;
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(r);
  }
  return [...g].map(([k, rs]) => ({ k, label: label(k), n: rs.length, med: median(rs.map((r) => r.w10)), zero: pct(rs.filter((r) => r.w10 === 0).length, rs.length) }));
};
const bySize = by((r) => r.sz, (k) => SIZE[k]).sort((a, b) => a.k - b.k);
const byLocale = by((r) => (r.lc ? Math.floor(r.lc / 10) : null), (k) => LOCALE_GROUP[k]).sort((a, b) => a.k - b.k);
const byControl = by((r) => r.control, (k) => k);
const byState = by((r) => r.state, (k) => STATES[k] || k).filter((s) => s.n >= 10).sort((a, b) => b.med - a.med || a.label.localeCompare(b.label));
const rural = byLocale.find((x) => x.k === 4);
const city = byLocale.find((x) => x.k === 1);
const big = campusRows.filter((r) => r.sz === 5);
const bigLow = [...big].sort((a, b) => a.w10 - b.w10 || a.name.localeCompare(b.name)).slice(0, 8);

/* ---------- pages ---------- */

const write = (rel, html) => fs.writeFileSync(path.join(BUILD, rel), html);
const maxH = campusRows[0].w10;
const bar = (n, max) => `<span class="bar"><i style="width:${Math.max(0.5, (80 * n) / max).toFixed(1)}%"></i><b>${fmt(n)}</b></span>`;
const rankRow = (r, max) => `        <tr><td class="rk">${r.rank}</td><td class="sch">${r.url ? `<a href="/campus/${r.s}">${esc(r.name)}</a>` : esc(r.name)}<small>${esc(r.city)}, ${esc(r.state)}</small></td><td class="ct">${bar(r.w10, max)}</td></tr>`;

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
      <p class="lede">An open dataset of the places to eat within walking distance of ${fmt(campusRows.length)} US college campuses, ${fmt(venueRows.length)} stadiums, airports, hospitals and other venues, and ${fmt(cityRows.length)} cities. Every place in it is one something shows to be open. Free to download and reuse, with credit.</p>
      <div class="stats">
        <div class="stat"><b>${med}</b><span>places to eat within a 10-minute walk of the typical campus</span></div>
        <div class="stat"><b>${fmt(zero.length)}</b><span>campuses (${pct(zero.length, campusRows.length)}%) with none within that walk</span></div>
        <div class="stat"><b>${rural.zero}%</b><span>of rural campuses have no place to eat within a 10-minute walk</span></div>
      </div>
      <p><a class="cta" href="/data/campuses.csv" download>Download campuses.csv</a></p>

      <h2>What the data shows</h2>
      <ul>
        <li><strong>The typical campus has ${med} places to eat within a 10-minute walk.</strong> The average is ${Math.round(H.reduce((a, b) => a + b, 0) / H.length)}, pulled up by city campuses with hundreds.</li>
        <li><strong>${fmt(zero.length)} campuses (${pct(zero.length, campusRows.length)}%) have nothing to eat within a 10-minute walk</strong>, ${fmt(under5.length)} have fewer than five places, and ${fmt(zeroMile.length)} have nothing within 20 minutes on foot.</li>
        <li><strong>Where a campus is matters more than how big it is.</strong> The median city campus has ${city.med} places within a 10-minute walk and ${city.zero}% have none; the median rural campus has ${rural.med}, and ${rural.zero}% have none.</li>
        <li><strong>Big universities are usually, not always, surrounded by food.</strong> Among the ${big.length} campuses with 20,000 or more students the median is ${median(big.map((r) => r.w10))}, led by ${esc(big[0].name)} (${fmt(big[0].w10)}). ${esc(bigLow[0].name)} has ${bigLow[0].w10 || "none"}.</li>
        <li><strong>By state</strong> (10 or more campuses), the highest medians are ${byState.slice(0, 3).map((s) => `${esc(s.label)} (${s.med})`).join(", ")}; the lowest are ${byState.slice(-3).reverse().map((s) => `${esc(s.label)} (${s.med})`).join(", ")}.</li>
        <li>Within a mile of the median campus, ${median(campusRows.filter((r) => r.chain !== "").map((r) => r.chain))}% of places are chains, across ${median(campusRows.map((r) => r.kinds))} kinds of food.</li>
      </ul>

      <h2>The 25 campuses with the most food within a 10-minute walk</h2>
      <table class="rank-tbl">
        <thead><tr><th class="rk">Rank</th><th>Campus</th><th class="ct">Within a 10-minute walk</th></tr></thead>
        <tbody>
${top.map((r) => rankRow(r, maxH)).join("\n")}
        </tbody>
      </table>
      <p><a href="/data/campus-ranking">See all ${fmt(campusRows.length)} campuses ranked</a>, or find one school's page from <a href="/campus/">the campus directory</a>.</p>

      <h2>By campus size, setting and state</h2>
      <h3>By enrollment</h3>
      <table class="tbl">
        <thead><tr><th>Students</th><th>Campuses</th><th>Median within a 10-minute walk</th><th>With none</th></tr></thead>
        <tbody>${bySize.map(sizeRow).join("")}</tbody>
      </table>
      <h3>By setting (NCES locale)</h3>
      <table class="tbl">
        <thead><tr><th>Setting</th><th>Campuses</th><th>Median within a 10-minute walk</th><th>With none</th></tr></thead>
        <tbody>${byLocale.map(sizeRow).join("")}</tbody>
      </table>
      <h3>Public and private</h3>
      <table class="tbl">
        <thead><tr><th>Control</th><th>Campuses</th><th>Median within a 10-minute walk</th><th>With none</th></tr></thead>
        <tbody>${byControl.sort((a, b) => b.n - a.n).map(sizeRow).join("")}</tbody>
      </table>
      <h3>By state (10 or more campuses)</h3>
      <table class="tbl">
        <thead><tr><th>State</th><th>Campuses</th><th>Median within a 10-minute walk</th><th>With none</th></tr></thead>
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
      <p>Each campus row carries its IPEDS <code>unitid</code>, so it joins directly to federal college data (enrollment, cost, graduation rates). Where Savor Scout has a page for a row, the row links to it, with the places themselves.</p>

      <h2>License and how to credit</h2>
      <p>The dataset is under <a href="https://creativecommons.org/licenses/by/4.0/" rel="license noopener">Creative Commons Attribution 4.0</a>: use it for anything, including stories, research, class projects and commercial work, as long as you credit Savor Scout with a link to this page.</p>
      <p class="qa">Data: <a href="https://www.savorscout.net/data/">Savor Scout</a>, from Overture Maps and OpenStreetMap data.</p>
      <p>For a paper or a footnote:</p>
      <p class="note">${esc(CITE)}</p>
      <p>The place counts are derived from <a href="https://overturemaps.org/" rel="noopener">Overture Maps Foundation</a> places data (CDLA-Permissive-2.0; ${esc(OVERTURE_CREDIT)}). Walking and driving times use streets, paths and outlines &copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a> (ODbL). The county figures are from the US Census Bureau and are public domain.</p>

      <h2>How it was counted</h2>
      <ul>
        <li><strong>Places</strong> are restaurants, fast-food places, cafés, coffee, juice and tea shops, bakeries, ice cream shops and bars that serve food, from the Overture Maps places release ${esc(RELEASE)} (${esc(MONTH)}). Each is kept only if its brand's store list, its own website or an owner-kept map record shows it is open.</li>
        <li><strong>Every row is held to the same proof.</strong> New York, Florida, Chicago, Seattle, Boston and a few others publish their restaurant inspections as data, which proves more small places open there. Our pages list those places; the counts here leave them out so rows can be compared, and the <code>more_by_inspection_10_min_walk</code> column says how many there are.</li>
        <li><strong>Walks</strong> follow real streets and paths at 3 miles an hour, from the nearest edge of campus where the map has its outline. Drives are without traffic and count every place up to 3.4 miles away. The file also has plain straight-line counts.</li>
        <li><strong>Chains</strong> are places on a brand's store list, or whose name appears 15 or more times across the US. A name many unrelated restaurants share, such as China One or Golden Dragon, is not a chain.</li>
        <li><strong>Campus points</strong> are the federal IPEDS coordinates, corrected by hand where that point sits off the main campus. Online-only schools and district offices are left out.</li>
        <li><strong>Limits:</strong> every count is a minimum, and a place can close the week after it was checked. Treat a difference of a few places as noise. Comparisons across hundreds of campuses are far sturdier than any single number.</li>
        <li><strong>Changed in this version:</strong> earlier ones counted everything on the map in a straight line, open or not. These numbers are not comparable with those.</li>
      </ul>
      <p>Campus pages count from the same file, with the inspected places added where a city publishes them. More on our sources: <a href="/about/data">where our data comes from</a>.</p>

      <h2>Questions</h2>
      <div class="faq">
        <h3>Can I use this in an article, a paper or an app?</h3>
        <p>Yes. Credit Savor Scout and link to this page; you don't need to ask first. How every figure is counted is on <a href="/about/data">where the numbers come from</a>.</p>
        <h3>Why does a campus I know have a low count?</h3>
        <p>Usually because the food is just past ten minutes on foot, or behind a highway. The <code>places_20_min_walk</code>, <code>places_10_min_drive</code> and <code>nearest_walk_minutes</code> columns show how far it really is. A place we could not confirm is open is not counted either.</p>
        <h3>How often is it updated?</h3>
        <p>When Overture publishes a new places release and we rebuild the site. This is version ${VERSION}; the version and the Overture release are in the README.</p>
      </div>
      <hr>
      <p><a href="/data/campus-ranking">Every campus ranked</a> &middot;
         <a href="/rankings/">Food rankings</a> &middot;
         <a href="/campus/">Restaurants near every campus</a> &middot;
         <a href="/about/data">Our data sources</a></p>`;

  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Dataset",
        name: "Places to eat within walking distance of US college campuses and venues",
        alternateName: "Savor Scout campus food access dataset",
        description: `Counts of places to eat, each confirmed open, within a 5, 10, 15 and 20-minute walk and a 5 and 10-minute drive of ${campusRows.length} US college campuses (with IPEDS UNITID) and ${venueRows.length} stadiums, arenas, airports, hospitals and other venues, and for ${cityRows.length} US cities, with chain share, late hours, kinds of food and the busiest food street. Derived from Overture Maps places and OpenStreetMap streets; county restaurant counts from the US Census Bureau.`,
        url,
        sameAs: `${ORIGIN}/data/campus-ranking`,
        version: VERSION,
        datePublished: PUBLISHED,
        dateModified: PUBLISHED,
        license: "https://creativecommons.org/licenses/by/4.0/",
        isAccessibleForFree: true,
        creator: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
        publisher: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
        keywords: ["college campuses", "food access", "restaurants", "walkability", "food deserts", "higher education", "IPEDS", "Overture Maps", "United States"],
        spatialCoverage: { "@type": "Place", name: "United States" },
        temporalCoverage: RELEASE.slice(0, 7),
        variableMeasured: CAMPUS_COLS.slice(10, 26).map(([n, , , d]) => ({ "@type": "PropertyValue", name: n, description: d })),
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
  const desc = `All ${fmt(campusRows.length)} US college campuses ranked by how many open places to eat are within a 10-minute walk, from ${campusRows[0].name} (${fmt(campusRows[0].w10)}) down.`;
  const body = `      ${crumbHtml(trail)}
      <h1>Every US college campus, ranked by food within a 10-minute walk</h1>
      <p class="lede">${fmt(campusRows.length)} campuses, ranked by how many places to eat, confirmed open, are within a 10-minute walk along real streets (${esc(MONTH)}). Each name links to that campus's page with the places themselves.</p>
      <p>Ties share a rank. <a href="/data/">About this dataset</a>, its method and license; <a href="/data/campuses.csv" download>download it as a spreadsheet</a>.</p>

      <h2>All campuses</h2>
      <table class="rank-tbl">
        <thead><tr><th class="rk">Rank</th><th>Campus</th><th class="ct">Within a 10-minute walk</th></tr></thead>
        <tbody>
${campusRows.map((r) => rankRow(r, maxH)).join("\n")}
        </tbody>
      </table>
      <hr>
      <p><a href="/data/">The open dataset</a> &middot; ${isParked("/rankings/college-campuses") ? "" : `<a href="/rankings/college-campuses">The top 50 and each state's winner</a> &middot; `}<a href="/rankings/">All rankings</a> &middot; <a href="/campus/">Campus directory</a></p>`;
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
console.log(`${WHO}: ${campusRows.length} campuses, ${venueRows.length} venues, ${cityRows.length} cities; median ${median(H)}, ${zero.length} with none within a 10-minute walk`);
