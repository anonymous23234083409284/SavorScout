/* Generates one page per US city at /eat/<slug>, a page per state, and the
 * /eat/ index.
 *
 * WHY THESE EXIST
 * The homepage cannot rank for "where to eat in Toledo" because it never says
 * Toledo. Local food queries are won by pages that name the place, below the
 * Maps pack that takes the top of the results.
 *
 * WHAT MAKES A THOUSAND PAGES NOT ONE PAGE
 * They were one page until December 2026: the fifty places closest to a point,
 * a county figure from the Census, the same four questions. Now a city gets
 * the page its own numbers call for (lib/city.js): what is open at 2 AM where
 * a city eats late, which stop to get off at where the food is at the stops,
 * which roads to drive to where the center has little, and so on. Every page
 * draws where that city's places are, and names them from the whole city
 * rather than from a circle around its middle.
 *
 * A suburb where fewer than thirty places can be confirmed is a section of the
 * bigger page next door (data/merged.json); one with nothing bigger nearby
 * keeps its page and stays out of search until it has more to offer
 * (data/noindex.json).
 *
 * NOTHING IS INVENTED. Every place, count and hour comes from data/places.json,
 * data/around.json and data/city-stats.json (scripts/places/README.md). The
 * fifty biggest cities also have a few hand-written paragraphs
 * (data/metros.js), which say what a city is known for and name no restaurant.
 */
const fs = require("fs");
const path = require("path");
const { placeCard, CHECKED, BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, fitTitle, isParked, isNoindexed, MERGED, campusList, townKey } = require("./lib/page");
const STATES = require("./data/states");
const { LIVE_CITIES: CITIES, STATS, CITY, TABLES, even } = require("./lib/city-ranks");
const { kindOfCity, airportFor, miles, mi, streetsOf, foodName, specialties, nextTowns } = require("./lib/city");
const { CITIES: SPECS, GUIDES_FOR } = require("./lib/city-archetypes");
const { base, bareHtml, compose, ldFor } = require("./lib/compose");
const ASK = require("./lib/longtail");
const { fmt, and, vary, low } = require("./lib/modules");
const { AROUND } = require("./lib/around");
const { BARS } = require("./lib/bars");
const BEST = require("./lib/best");
const { LIVE_VENUES, metric, metricWords, VENUE_LABEL } = require("./lib/venue-counts");
const { campusesNear, walkWords } = require("./lib/neighbours");
const NICHE = require("./lib/niche");
const { embedHtml } = require("./lib/nearby");
const { ranksHtml } = require("./lib/scene");
const { BY_STATE: CAMPUS_BY_STATE } = require("./lib/campuses");

const WHO = "make-location-pages";
const shell = shellOrDie(WHO);
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const HUB = { name: "Where to eat", url: `${ORIGIN}/eat/` };
const outDir = path.join(BUILD, "eat");
fs.mkdirSync(outDir, { recursive: true });

const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "data", f), "utf8"));
/* County Business Patterns, fetched once by scripts/fetch-city-dining.js. */
const DINING = read("city-dining.json");
const NATIONAL = { ...DINING.national, year: DINING.year };
/* Cities with a map on /embed/ (city-places.json, from fetch-nearby-places.py). */
const EMBEDDABLE = new Set(Object.keys(read("city-places.json").pages));
const METRO = new Map(require("./data/metros").map((m) => [m.s, m]));
const DISH_NAME = new Map(["dishes", "dishes-more", "dishes-cuisines", "dishes-formats", "dishes-formats-2"].flatMap((f) => require(`./data/${f}`)).map((d) => [d.s, d.n]));
const SITUATIONS = new Map([...require("./data/situations"), ...require("./data/situations-more")].map((s) => [s.s, s]));

const BY_STATE = {};
for (const c of CITIES) (BY_STATE[c.r] = BY_STATE[c.r] || []).push(c);
const KIND = new Map(CITIES.map((c) => [c.s, kindOfCity(c, STATS[c.s], AROUND.pages[`eat/${c.s}`])]));
/* Suburbs that are now a section of a bigger neighbour's page: { parent: [suburbs] }. */
const FOLDED = {};
for (const [from, to] of Object.entries(MERGED.pages)) if (from.startsWith("/eat/")) (FOLDED[to.slice(5)] = FOLDED[to.slice(5)] || []).push(CITY.get(from.slice(5)));

/* The city page a venue names as its own (its town's, or else the nearest), so
   a venue far from any city is still linked from one. */
const BY_TOWN = new Map(CITIES.map((c) => [townKey(c.c, c.r), c]));
const VENUE_CITY = new Map(LIVE_VENUES.map((v) => {
  const own = BY_TOWN.get(townKey(v.c, v.r));
  if (own) return [v.s, own.s];
  let best = null, d = Infinity;
  for (const c of CITIES) { if (Math.abs(c.lat - v.lat) > 3) continue; const k = miles(v, c); if (k < d) { d = k; best = c; } }
  return [v.s, best && best.s];
}));

/* ---- the pages near this one --------------------------------------------------- */
const card = (href, name, meta) => `<li class="card"><a href="${href}">${esc(name)}</a>${meta ? `<span class="meta">${esc(meta)}</span>` : ""}</li>`;
const cards = (list) => `
      <ul class="cards">
        ${list.join("\n        ")}
      </ul>`;
const venueName = (v) => (v.k === "airport" && v.code ? (v.short && v.short[0] && v.short[0] !== v.code ? `${v.short[0]} (${v.code})` : v.code) : (v.short && v.short[0]) || v.n);
/* The places in town people arrive at hungry: at most two of a kind, nearest first, then any venue that has no
   nearer city page than this one. */
function venueCards(city) {
  const all = LIVE_VENUES.filter((v) => Math.abs(v.lat - city.lat) < 0.45 && Math.abs(v.lng - city.lng) < 0.6 && !isNoindexed(`/near/${v.s}`))
    .map((v) => ({ v, d: miles(city, v), own: VENUE_CITY.get(v.s) === city.s })).filter((o) => o.d <= (o.own ? 25 : 12)).sort((a, b) => b.own - a.own || a.d - b.d);
  const count = {}, near = [];
  for (const o of all) { count[o.v.k] = (count[o.v.k] || 0) + 1; if (count[o.v.k] <= 2 && near.length < 9) near.push(o); }
  const got = new Set(near.map((o) => o.v.s));
  const own = LIVE_VENUES.filter((v) => VENUE_CITY.get(v.s) === city.s && !got.has(v.s) && !isNoindexed(`/near/${v.s}`)).map((v) => ({ v, d: miles(city, v) })).sort((a, b) => a.d - b.d);
  return { near, own };
}
/* Named for the venues only where there are one or two. In a longer list the heading leaves the names to the links: each has a page of its own that should be found for it. */
const venuesHead = (x, near, at) => `Restaurants near ${near.length <= 2 ? and(near.map(({ v }) => venueName(v))) : `venues ${at} ${x.name}`}`;
const OPEN = CITIES.filter((c) => !isNoindexed(`/eat/${c.s}`));
function linksHtml(x, kind) {
  const { near, own } = venueCards(x.city), out = [];
  if (near.length) {
    const here = near.filter(({ v }) => v.c === x.city.c && v.r === x.city.r).length, at = here === near.length ? "in" : here ? "in or near" : "near";      // Buffalo Grove's are all in other towns
    out.push(`
      <h2 data-toc="Near a venue">${esc(venuesHead(x, near, at))}</h2>${cards(near.map(({ v, d }) => {
      const m = metric(v);
      return placeCard(`/near/${v.s}`, venueName(v), `${VENUE_LABEL[v.k] || "Venue"}${v.c !== x.city.c ? ` · ${v.c}, ${v.r}` : ""}${m ? ` · ${fmt(m)} open ${metricWords(v.k)}` : ` · ${mi(d)} from the center`}`);
    }))}${own.length ? `
      <p>Farther out, with no closer city page than this one: ${own.map(({ v }) => `<a href="/near/${v.s}">${esc(venueName(v))}</a>`).join(", ")}.</p>` : ""}`);
  }
  const camps = kind === "college" ? [] : campusesNear(x.city, 6, 12);
  if (camps.length) out.push(`
      <h2 data-toc="Near a campus">${esc(camps.length === 1 ? `Restaurants near ${camps[0].c.n.replace(/-Main Campus$/, "")}` : vary(x, "cp", [`Restaurants near campuses in and around ${x.name}`, `Restaurants near a campus in or near ${x.name}`]))}</h2>${cards(camps.map(({ c, d }) => { const w = walkWords(c.s); return placeCard(`/campus/${c.s}`, c.n.replace(/-Main Campus$/, ""), `${mi(d)} from the center${w ? ` · ${w}` : ""}`); }))}`);
  const foods = NICHE.cityLinks(x.city, OPEN);
  if (foods.length) out.push(`
      <p class="ss-more">${vary(x, "cf", ["One food, near one campus", "By food, near a campus", "Near a campus, one food at a time"])}: ${foods.join(", ")}.</p>`);
  const guides = GUIDES_FOR[kind].filter((s) => SITUATIONS.has(s) && !isParked(`/what-to-eat/${s}`)).map((s) => `<li><a href="/what-to-eat/${s}">${esc(SITUATIONS.get(s).h1)}</a></li>`);
  if (guides.length) out.push(`
      <p class="pills-label">If you know the occasion better than the food:</p>
      <ul>${guides.join("")}</ul>`);
  return out.join("");
}

/* ---- the page ---------------------------------------------------------------------- */
/* Springfield, MA and Springfield, MO would otherwise describe themselves word for word alike. */
const SAME_NAME = new Set(CITIES.map((o) => o.c).filter((c, i, all) => all.indexOf(c) !== i));
function page(city) {
  const url = `${ORIGIN}/eat/${city.s}`, key = `eat/${city.s}`, place = `${city.c}, ${city.r}`;
  const kind = KIND.get(city.s), spec = SPECS[kind], C = STATS[city.s];
  const trail = [HOME, HUB, { name: STATES[city.r] || city.r, url: `${ORIGIN}/eat/${city.r.toLowerCase()}` }, { name: place, url }];
  const about = { "@type": "City", name: place, geo: { "@type": "GeoCoordinates", latitude: city.lat, longitude: city.lng } };
  const foot = `
      <hr>
      <p><a href="/eat/${city.r.toLowerCase()}">All ${esc(STATES[city.r] || city.r)} cities</a> &middot; <a href="/eat/">All cities</a> &middot; <a href="/food/">Food guides</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const kicker = `<p class="ss-kicker">City &middot; ${esc(STATES[city.r] || city.r)} &middot; <span class="nw">Checked ${CHECKED[0]}</span></p>`;
  const air = airportFor(city), camps = campusesNear(city, 6, 9);
  const x = C && base(key, spec, {
    city, C, D: DINING.cities[city.s], natl: NATIONAL, metro: METRO.get(city.s), dishName: DISH_NAME, folded: FOLDED[city.s], air, airA: air && AROUND.pages[`near/${air.s}`],
    airName: air && ((air.short && air.short[0]) || air.n), camps, lead: specialties(C)[0],
    lat: city.lat, lng: city.lng, town: city.c, st: city.r, stName: STATES[city.r] || city.r, name: city.c, place, who: city.c, short: city.c, ref: "the center", noun: "the center", near: place, grounds: "town", label: "Center",
  });
  if (!x || x.L.length < 3) {
    const title = fitTitle([`Where to Eat in ${place}: What We Could Confirm`, `Where to Eat in ${place}`]);
    const desc = `We could not confirm enough open places to eat in ${place} to list. Here is where to look instead.`;
    const near = CITIES.filter((o) => o.s !== city.s && STATS[o.s]).map((o) => ({ o, d: miles(city, o) })).sort((a, b) => a.d - b.d).slice(0, 6);
    const body = `      ${crumbHtml(trail)}
      ${kicker}${bareHtml({ name: place, who: city.c, town: city.c, st: city.r, lat: city.lat, lng: city.lng, foot,
      cards: near.map(({ o, d }) => placeCard(`/eat/${o.s}`, `${o.c}, ${o.r}`, `${Math.round(d)} miles · ${fmt(STATS[o.s].n)} open places`, "Restaurants in")) })}`;
    return { url, kind: "bare", html: render(shell, { title, desc, url, body, ld: ldFor({ title, desc, url, about, trail }), who: WHO }) };
  }
  const describe = () => ASK.descOf(x) || [...spec.desc(x).map((d) => (SAME_NAME.has(city.c) ? d.replace(city.c, place) : d)), `Where to eat in ${place}: ${fmt(C.n)} places we can confirm are open, where they cluster, who stays open late, and what is local.`, `Where to eat in ${place}: open places, where they cluster, and who stays open late.`].find((d) => d.length <= 160);
  /* Every city page ends the same way round: its numbers, the suburbs folded into it, then the towns next door. */
  const tail = [["numbers", { h: spec.numbersH(x) }], ["folded", {}], ["towns", { h: vary(x, "tw", [...((nextTowns(x)[0] || {}).d <= 10 ? ["One town over"] : []), `If ${x.name} is not the plan`, `The next places from ${x.name}`]) }]];
  const p = compose(x, { ...spec, faq: spec.faq(x), body: [...spec.body(x), ...tail] }, { links: `${ranksHtml("city", city.s, city.c)}${linksHtml(x, kind)}${EMBEDDABLE.has(city.s) ? embedHtml(key) : ""}` });
  /* After the sections, which settle what the page answers. */
  const title = ASK.cityTitle(x), desc = describe();
  const body = `      ${crumbHtml(trail)}
      ${kicker}
      <h1>${esc(p.h1)}</h1>
      <p class="lede">${esc(p.lede)}</p>${p.pick}
${p.sections}${foot}`;
  return { url, kind, html: render(shell, { title, desc, url, body, ld: ldFor({ title, desc, url, about, list: p.list, faq: p.faq, trail }), who: WHO }) };
}

const kinds = {};
for (const city of CITIES) {
  const p = page(city);
  fs.writeFileSync(path.join(outDir, `${city.s}.html`), p.html);
  kinds[p.kind] = (kinds[p.kind] || 0) + 1;
}

/* ---- state hubs -------------------------------------------------------------
   /eat/ links to states and each state to its cities, so no page has a thousand
   links on it and every city is two clicks from the front. A state's page also
   says how its cities differ, which is a reason to open it. */
const KIND_WORDS = { late: "eats late", special: "has a specialty", airport: "by the airport", college: "college town", rail: "eats by the stop", local: "mostly independent", walk: "walkable center", drive: "eats by car", town: "several busy spots", small: "short list" };
/* Regions with a page of their own, town by town (make-region-pages.js). */
const REGIONS = require("./data/regions.json").filter((g) => !isParked(`/eat/${g.s}`));
function stateHub(st) {
  const list = BY_STATE[st], name = STATES[st] || st, url = `${ORIGIN}/eat/${st.toLowerCase()}`;
  const trail = [HOME, HUB, { name, url }];
  const S = (c) => STATS[c.s] || { n: 0, ind: 0, hrs: 0, late: 0, pk: [], rl: [], hi: [], ev: [0, 0, 0] }, E = (c) => even(S(c));
  const got = list.filter((c) => S(c).n >= 60), a = (c, t) => `<a href="/eat/${c.s}">${esc(c.c)}</a>${t ? ` (${esc(t)})` : ""}`;
  const by = (f, k = 3) => got.map((c) => ({ c, v: f(c) })).filter((o) => o.v !== null).sort((p, q) => q.v - p.v).slice(0, k);
  const total = list.reduce((n, c) => n + S(c).n, 0);
  const inds = by((c) => (E(c).n ? E(c).ind / E(c).n : null)), late = by((c) => (S(c).hrs >= 40 ? S(c).late / S(c).hrs : null)), pocket = by((c) => (E(c).pk[0] ? E(c).pk[0][1] : null)), walk = by((c) => (AROUND.pages[`eat/${c.s}`] ? AROUND.pages[`eat/${c.s}`].ev.w[1] : null));
  const known = list.map((c) => ({ c, h: specialties(S(c)).filter((k) => k[1] >= 6 && k[2] >= 2.5)[0] })).filter((o) => o.h).sort((p, q) => q.h[2] * Math.sqrt(q.h[1]) - p.h[2] * Math.sqrt(p.h[1])).slice(0, 6);
  const one = list.length === 1 ? list[0] : null;
  const barsOf = (c, k) => { const b = BARS.cities[c.s]; return b && b[k] && b[k][0] >= 5 ? b[k][0] : null; }, brew = by((c) => barsOf(c, "brew")), sports = by((c) => barsOf(c, "sports")), most = by((c) => S(c).n);
  const facts = got.length >= 4 ? `
      <h2>Best food cities in ${esc(name)}, by what you are after</h2>
      <ul>
        <li><strong>Most places to eat:</strong> ${most.map((o) => a(o.c, `${fmt(o.v)} open`)).join(", ")}</li>
        <li><strong>Fewest chains:</strong> ${inds.map((o) => a(o.c, `${Math.round(o.v * 100)}% independent`)).join(", ")}</li>
        ${late.length === 3 ? `<li><strong>Latest to bed:</strong> ${late.map((o) => a(o.c, `${Math.round(o.v * 100)}% of posted hours run to 11 PM or later`)).join(", ")}</li>` : ""}
        <li><strong>Most food on a few blocks:</strong> ${pocket.map((o) => `${a(o.c)}: ${o.v} places around ${esc(streetsOf(E(o.c).pk[0]))}`).join("; ")}</li>
        <li><strong>Best center to walk:</strong> ${walk.map((o) => a(o.c, `${fmt(o.v)} within 10 minutes`)).join(", ")}</li>${brew.length === 3 ? `
        <li><strong>Most breweries and taprooms:</strong> ${brew.map((o) => a(o.c, fmt(o.v))).join(", ")}</li>` : ""}${sports.length === 3 ? `
        <li><strong>Most sports bars:</strong> ${sports.map((o) => a(o.c, fmt(o.v))).join(", ")}</li>` : ""}
      </ul>` : "";
  /* The ones with an encyclopedia article of their own, the oldest first (data/known.json). */
  const names = list.flatMap((c) => (BEST.KNOWN.cities[c.s] || []).map((k) => ({ c, n: k[0], what: k[1], y: k[10] && k[10] <= 2000 ? k[10] : 0, p: c.p }))).sort((p, q) => (p.y || 3000) - (q.y || 3000) || q.p - p.p || p.n.localeCompare(q.n)), old = names.filter((o) => o.y).length;
  const famous = names.length >= 3 ? `
      <h2>${esc(old >= 3 ? `Old and well-known restaurants in ${name}` : `Well-known restaurants in ${name}`)}</h2>
      <p>${esc(`${names.length > 14 ? `14 of ${names.length} places` : "Places"} in these cities with a Wikipedia article of their own${old >= 3 ? ", the oldest first" : ""}. Each passed our check as open.`)}</p>
      <ul>
        ${names.slice(0, 14).map((o) => `<li><strong>${esc(o.n)}</strong>, ${o.what ? `${esc(low(o.what))}, ` : ""}${a(o.c)}${o.y ? `, since ${o.y}` : ""}</li>`).join("\n        ")}
      </ul>` : "";
  const special = known.length >= 3 ? `
      <h2>What to eat where</h2>
      <p>Kinds of food each city has far more of than the country as a whole.</p>
      <ul>
        ${known.map((o) => `<li>${a(o.c)}: ${esc(foodName(o.h[0]))}, ${o.h[1]} places, ${Math.round(o.h[2])} times the national share</li>`).join("\n        ")}
      </ul>` : "";
  const row = (c) => `        <li><a href="/eat/${c.s}">${esc(c.c)}</a>${S(c).n ? ` · ${fmt(S(c).n)} open · ${KIND.get(c.s) === "college" && c.p > 120000 ? "plenty of students" : KIND_WORDS[KIND.get(c.s)]}` : ""}${(FOLDED[c.s] || []).length ? ` · with ${esc(and(FOLDED[c.s].map((o) => o.c)))}` : ""}</li>`;
  const lead = one ? `Savor Scout has one ${name} city so far: ${one.c}, with ${fmt(total)} places we can confirm are open.`
    : `${fmt(total)} places confirmed open across ${list.length} ${name} cities. ${inds[0] ? `If you want to avoid chains, start with ${inds[0].c.c}${late[0] && late[0].c.s !== inds[0].c.s ? `; if it is after eleven, ${late[0].c.c}` : ""}.` : "Pick one, or say what you want and where."}`;
  const regions = REGIONS.filter((g) => g.r === st), region = regions.length ? `
      <h2>${regions.length === 1 ? "A region, town by town" : "Regions, town by town"}</h2>${cards(regions.map((g) => card(`/eat/${g.s}`, `Restaurants in ${g.n}, ${g.r}`, `${g.areas.length} towns, from ${g.areas[0].n} to ${g.areas[g.areas.length - 1].n}`)))}` : "";
  const camp = CAMPUS_BY_STATE[st] && CAMPUS_BY_STATE[st].some((c) => !isParked(`/campus/${c.s}`));
  const body = `      ${crumbHtml(trail)}
      <h1>${esc(one ? `Restaurants in ${name}` : `Restaurants in ${name}: where to eat, city by city`)}</h1>
      <p class="lede">${esc(lead)}</p>
      <p><a class="cta" href="/#near=${encodeURIComponent(one ? `${one.c}, ${st}` : name)}">Pick one place for me in ${esc(name)} &rarr;</a></p>${facts}${famous}${special}${region}
      <h2>${one ? `The ${esc(name)} city here` : `All ${list.length} ${esc(name)} cities`}</h2>
      <ul>
${list.slice().sort((p, q) => p.c.localeCompare(q.c)).map(row).join("\n")}
      </ul>
      <hr>
      <p><a href="/eat/">All states</a> &middot;${camp ? ` <a href="${campusList(st)}">${esc(name)} campuses</a> &middot;` : ""} <a href="/near/">Near a venue</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const title = fitTitle(one ? [`Restaurants in ${name}: Where to Eat | Savor Scout`, `Restaurants in ${name}: Where to Eat`]
    : [...(old >= 3 ? [`Restaurants in ${name}: ${list.length} Cities, Old & Well-Known Places`, `Restaurants in ${name}: Best Cities & Old Favorites`] : []), `Restaurants in ${name}: Best Food Cities, by What You Want`, `Restaurants in ${name}: ${list.length} Cities Compared`, `Restaurants in ${name}: ${list.length} Cities`, `Restaurants in ${name}`]);
  const desc = [lead, `${fmt(total)} places confirmed open across ${list.length} ${name} cities, and how those cities differ.`].find((d) => d.length <= 160);
  return { url, html: render(shell, { title, desc, url, body, who: WHO, ld: JSON.stringify({
    "@context": "https://schema.org", "@type": "CollectionPage", name: `Where to eat in ${name}`, url,
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail) }) }) };
}
const stateCodes = Object.keys(BY_STATE).sort();
const urls = [{ loc: `${ORIGIN}/eat/`, pri: "0.9", freq: "weekly" }];
for (const st of stateCodes) {
  const h = stateHub(st);
  fs.writeFileSync(path.join(outDir, `${st.toLowerCase()}.html`), h.html);
  urls.push({ loc: h.url, pri: "0.8", freq: "weekly" });
}

/* ---- the /eat/ index ---------------------------------------------------------- */
{
  const url = `${ORIGIN}/eat/`, trail = [HOME, HUB], total = CITIES.reduce((n, c) => n + (STATS[c.s] ? STATS[c.s].n : 0), 0);
  const cityA = (s, t) => { const c = CITY.get(s); return `<a href="/eat/${s}">${esc(c.c)}, ${c.r}</a>${t ? ` (${esc(t)})` : ""}`; };
  const best = (k, f) => TABLES[k].rows.slice(0, 5).map((r) => cityA(r.s, f(r.v))).join(", ");
  const people = Object.entries({
    "It's late": ["late", "Cities where close to half of everything runs to 11 PM or later"], "No car": ["rail", "Cities where the food is at the train and subway stops"], "Sick of chains": ["local", "Cities where most places are independent"],
    "Here for one dish": ["special", "Cities with far more of one kind of food than anywhere else"], "Visiting a campus": ["college", "College towns and cities, campus by campus"], "On a layover": ["airport", "Cities beside a hub airport, timed from the terminals"],
    "Parking once": ["walk", "Cities with a center you can eat your way around on foot"], "In the car anyway": ["drive", "Cities where the food is out on the roads"],
  }).map(([t, [k, say]]) => {
    const cs = CITIES.filter((c) => KIND.get(c.s) === k).sort((p, q) => STATS[q.s].n - STATS[p.s].n).slice(0, 5);
    return `<li><strong>${esc(t)}.</strong> ${esc(say)}: ${cs.map((c) => cityA(c.s)).join(", ")}</li>`;
  });
  const body = `      ${crumbHtml(trail)}
      <h1>Where to eat, by city</h1>
      <p class="lede">What you need to know about a city at mealtime depends on the city. In some it is which stop to get off at; in others, which road, or who is still open. Find yours below: ${fmt(CITIES.length)} cities, ${fmt(total)} places we can confirm are open.</p>
      <p><a class="cta" href="/">Or just say where you are &rarr;</a></p>
      <h2>Start from your situation</h2>
      <ul>
        ${people.join("\n        ")}
      </ul>
      <h2>Records worth knowing</h2>
      <ul>
        <li><strong>Fewest chains:</strong> ${best("ind", (v) => `${Math.round(v * 100)}% independent`)}</li>
        <li><strong>Most varied food:</strong> ${best("div", (v) => `index ${v.toFixed(1)}`)}</li>
        <li><strong>Most open late:</strong> ${best("late", (v) => `${fmt(v)} late places on a few blocks`)}</li>
        <li><strong>Most food on a few blocks:</strong> ${best("pocket", (v) => `${fmt(v)} within a third of a mile`)}</li>
      </ul>
      <p><a href="/rankings/">All rankings</a></p>
      <h2>Browse by state</h2>
      <ul class="cols">
${stateCodes.map((st) => `        <li><a href="/eat/${st.toLowerCase()}">${esc(STATES[st] || st)}</a> · ${BY_STATE[st].length} ${BY_STATE[st].length === 1 ? "city" : "cities"}</li>`).join("\n")}
      </ul>
      <hr>
      <p><a href="/what-to-eat/">By occasion</a> &middot; <a href="/food/">By dish</a> &middot; <a href="/campus/">Near a campus</a> &middot; <a href="/near/">Near a venue</a> &middot; <a href="/">Savor Scout home</a></p>`;
  fs.writeFileSync(path.join(outDir, "index.html"), render(shell, {
    title: fitTitle([`Where to Eat in ${fmt(CITIES.length)} US Cities: Late, Local, Walkable | Savor Scout`, `Where to Eat in ${fmt(CITIES.length)} US Cities: Late, Local, Walkable`]),
    desc: `${fmt(CITIES.length)} US cities, each with where its food actually is, who is open late and what is not a chain. ${fmt(total)} places checked as open.`,
    url, body, who: WHO,
    ld: JSON.stringify({ "@context": "https://schema.org", "@type": "CollectionPage", name: "Where to eat, by city", url, isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail) }),
  }));
}

/* Priority tracks population: a hint, not a ranking factor, and the order we would choose ourselves. */
for (const c of CITIES) urls.push({ loc: `${ORIGIN}/eat/${c.s}`, pri: c.p >= 500000 ? "0.9" : c.p >= 150000 ? "0.8" : "0.7", freq: "weekly" });
emit("cities", urls);

console.log(`${WHO}: ${CITIES.length} city pages (${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(", ")}) + ${stateCodes.length} state hubs + index`);
