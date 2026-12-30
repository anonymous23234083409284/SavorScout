/* Generates one page per venue at /near/<slug>, a hub per kind of venue
 * (/near/stadiums, /near/hospitals, /near/highway-exits, ...) and the hub of
 * hubs at /near/.
 *
 * A venue page starts from why someone is there. A stadium page is about the
 * two hours before the gates and the hour after; a hospital page about what is
 * open at 2 AM; a highway exit about minutes off the ramp. The kinds of visit
 * are in lib/archetypes.js, the sections in lib/modules.js, and lib/compose.js
 * puts a page together. Until December 2026 every venue shared one page: the
 * fifty closest places by straight line, a map and four stock questions.
 *
 * WHERE THE DATA COMES FROM
 * The venues are data/near-points.json. The places are data/places.json, each
 * checked as open (scripts/places/README.md says how), and data/around.json has
 * each page's list with its walking and driving minutes over the real streets.
 *
 * WHICH PAGES ARE BUILT
 * Every venue not in data/parked.json. A page with too few confirmed places is
 * still built, so its address keeps working, and data/noindex.json keeps it out
 * of search until it has more.
 */
const fs = require("fs");
const path = require("path");
const { placeCard, CHECKED, BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, isParked, isNoindexed, fitTitle, townKey } = require("./lib/page");
const STATES = require("./data/states");
const { KINDS, ORDER, FAMILIES, FOR, BROADER } = require("./lib/kinds");
const { NEAR, archetypeOf, Cnt } = require("./lib/archetypes");
const { venueX, compose, titleFor, descFor, ldFor, cutThe, bareHtml } = require("./lib/compose");
const ASK = require("./lib/longtail");
const { AROUND } = require("./lib/around");
const { fmt, and, plural, vary, cap } = require("./lib/modules");
const { milesBetween, metric, metricWords, LIVE_VENUES: VENUES } = require("./lib/venue-counts");
const { CAMPUSES } = require("./lib/campuses");
const { regionCards } = require("./lib/neighbours");
const SITUATIONS = new Map([...require("./data/situations"), ...require("./data/situations-more")].map((s) => [s.s, s]));

const WHO = "make-near-pages";
const CITIES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "us-cities.json"), "utf8"));
/* What a page leads with, for the 700 guides that were given a format of their
   own on Dec 24 and 25, 2026 (data/revive.json). */
const FORMAT = new Map(require("./data/revive.json").pages.map((p) => [p.s, p.f]));
const shell = shellOrDie(WHO);

/* Names these venues had until recently, which people still search by. Each
   was the venue's name before its current one. */
const FORMER = {
  "mm-roberts-stadium": "M.M. Roberts Stadium", "fort-wayne-childrens-zoo": "Fort Wayne Children's Zoo",
  "daikin-park": "Minute Maid Park", "rate-field": "Guaranteed Rate Field", "huntington-bank-field": "FirstEnergy Stadium",
  "northwest-stadium": "FedExField", "everbank-stadium": "TIAA Bank Field", "acrisure-stadium": "Heinz Field",
  "mortgage-matchup-center": "Footprint Center", "xfinity-mobile-arena": "Wells Fargo Center", "lenovo-center": "PNC Arena",
  "grand-casino-arena": "Xcel Energy Center", "benchmark-international-arena": "Amalie Arena",
  "rocket-arena": "Rocket Mortgage FieldHouse", "frost-bank-center": "AT&T Center", "kia-center": "Amway Center",
  "delta-center": "Vivint Arena", "crypto-com-arena": "Staples Center", "amerant-bank-arena": "FLA Live Arena",
  "las-airport": "McCarran International Airport", "venetian-expo": "Sands Expo", "huntington-place": "TCF Center",
  "seattle-convention-center": "Washington State Convention Center",
  "safe-credit-union-convention-center": "Sacramento Convention Center",
  "nrg-stadium": "NRG Stadium",
  "oak-airport": "Oakland International Airport",
  "pbi-airport": "Palm Beach International Airport (PBI)",
  "raleigh-convention-center": "Raleigh Convention Center",
  "duke-energy-convention-center": "Duke Energy Convention Center",
  "six-flags-st-louis": "Six Flags St. Louis",
  "jones-att-stadium": "Jones AT&T Stadium",
  "mann-center-for-the-performing-arts": "Mann Center",
  "augusta-university-medical-center": "Augusta University Medical Center",
  "isleta-amphitheater": "Isleta Amphitheater",
  "cadence-bank-amphitheatre": "Cadence Bank Amphitheatre",
  "xfinity-theatre": "Xfinity Theatre",
  "legends-outlets-kansas-city": "Legends Outlets Kansas City",
  "six-flags-great-escape": "Six Flags Great Escape",
  "innovative-field": "Innovative Field",
  "riverfront-stadium": "Riverfront Stadium",
  "segra-park": "Segra Park",
  "holt-arena": "Holt Arena",
  "daniel-stowe-botanical-garden": "Daniel Stowe Botanical Garden",
  "evergreen-aviation-and-space-museum": "Evergreen Aviation & Space Museum",
  "cadence-bank-arena": "Cadence Bank Arena",
  "westfield-annapolis": "Westfield Annapolis",
  "lancaster-event-center": "Lancaster Event Center",
  "childrens-hospital-of-orange-county": "Children's Hospital of Orange County (CHOC)",
  "john-r-oishei-childrens-hospital": "John R. Oishei Children's Hospital",
  "east-tennessee-childrens-hospital": "East Tennessee Children's Hospital",
  "maryland-soccerplex": "Maryland SoccerPlex",
  "mote-marine-laboratory-and-aquarium": "Mote Marine Laboratory & Aquarium",
};

/* What is at the venue, or happens there, as against another name for it. */
const HERE = new Set(["Top of the Rock", "30 Rockefeller Plaza", "One World Observatory", "Statue City Cruises", "Vessel", "Edge Hudson Yards", "White House Visitor Center", "Capitol Visitor Center", "Cloud Gate", "Skydeck Chicago",
  "Golden Gate Bridge Welcome Center", "TCL Chinese Theatre", "Dolby Theatre", "Ovation Hollywood", "St. Louis Cathedral", "Independence Hall", "Harborplace", "The Wheel at ICON Park", "Stockyards Station", "Heaven Hill Distillery", "National Buffalo Museum",
  "Washington Harbour", "Wooster Street", "The Original Farmers Market", "Tysons Galleria", "Greenfield Village", "Dealey Plaza", "Moynihan Train Hall", "The Palazzo", "Encore Las Vegas", "High Roller", "The LINQ Promenade", "Golden Moon Hotel & Casino",
  "Silver Star Hotel & Casino", "Barber Vintage Motorsports Museum", "Angus Bowmer Theatre", "Allen Elizabethan Theatre", "Summit Arena", "Myrtle Beach SkyWheel", "Heavenly Village", "Sun Valley Lodge", "Pearl Harbor Aviation Museum", "USS Arizona Memorial",
  "New River Gorge Bridge", "Hampton Beach State Park", "First Interstate Arena at MetraPark", "MetraPark Arena", "Cheyenne Frontier Days", "Pendleton Round-Up", "The Big E"]);
const isHere = (a) => HERE.has(a) || /\bVisitor Center$/.test(a) || /\b(?:State|County|Valley|National|Western Idaho|North Dakota) Fair$/.test(a) || /^(?:Great New York State Fair|State Fair of Texas)$/.test(a);

const round1 = (x) => Math.round(x * 10) / 10;
const miles = (a, b) => milesBetween(a, b);
const miWords = (d) => `${d < 0.1 ? "under 0.1" : d} ${d === 1 ? "mile" : "miles"}`;
const lowKind = (k) => KINDS[k].crumb.toLowerCase().replace(/^nfl/, "NFL").replace(/^ev /, "EV ");
const shownName = (v) => (v.k === "wed" ? `${v.c}, ${v.r}` : v.k === "ev" ? `Supercharger, ${v.c}, ${v.r}` : v.n);

const venueCard = (o, meta) => placeCard(`/near/${o.s}`, shownName(o), meta, o.k === "wed" ? "Restaurants in" : undefined);

const CITY_PAGE = new Map(CITIES.map((x) => [townKey(x.c, x.r), x]));
function cityFor(v) {
  const own = CITY_PAGE.get(townKey(v.c, v.r));
  if (own && !isParked(`/eat/${own.s}`)) return own;
  let best = null;
  for (const o of CITIES) {
    if (isParked(`/eat/${o.s}`)) continue;
    const d = miles(v, o);
    if (!best || d < best.miles) best = { ...o, miles: d };
  }
  return best && best.miles <= 45 ? best : null;   // Farmington, New Mexico is no help in Telluride
}
/* A guide to somewhere a drive away says how far. */
const guideMeta = (city) => `City guide${city.miles > 10 ? `, ${Math.round(city.miles)} miles away` : ""}`;

/* ---- how it compares with the others of its kind ------------------------------ */
const POOL = {};
for (const v of VENUES) {
  const m = metric(v);
  if (m !== null) (POOL[v.k] = POOL[v.k] || []).push({ v, m });
}
for (const k of Object.keys(POOL)) POOL[k].sort((a, b) => b.m - a.m || a.v.n.localeCompare(b.v.n));
const ordinal = (n) => { const t = ["th", "st", "nd", "rd"], m = n % 100; return n + (t[(m - 20) % 10] || t[m] || t[0]); };
function rankLine(v, x) {
  const pool = POOL[v.k] || [], me = pool.find((o) => o.v.s === v.s);
  if (!me || pool.length < 10) return "";
  const rank = 1 + pool.filter((o) => o.m > me.m).length, tied = pool.some((o) => o.m === me.m && o.v.s !== v.s);
  const mid = pool[pool.length >> 1].m, top = pool[0], kinds = v.k === "natpark" ? "parks and monuments" : esc(lowKind(v.k)), within = metricWords(v.k);
  const Name = esc(x.who.charAt(0).toUpperCase() + x.who.slice(1));
  const most = top.v.s === v.s ? " None has more." : ` The most: <a href="/near/${top.v.s}">${esc(shownName(top.v))}</a>, with ${fmt(top.m)}.`;
  return `<p>${vary(x, "rank", [
    `${Name} is ${ordinal(rank)}${tied ? " (tied)" : ""} of the ${pool.length} ${kinds} here for open places ${within}: ${fmt(me.m)}, where the typical one has ${fmt(mid)}.${most}`,
    `Open places ${within}: ${fmt(me.m)}, against ${fmt(mid)} at the typical one. That puts it ${ordinal(rank)}${tied ? " (tied)" : ""} of ${pool.length} ${kinds}.${most}`,
    `Of ${pool.length} ${kinds}, this one comes ${ordinal(rank)}${tied ? " (tied)" : ""} for open places ${within}, with ${fmt(me.m)}; the middle of the pack has ${fmt(mid)}.${most}`])}</p>`;
}

/* ---- the closing section: names, neighbours, written guides --------------------- */
function linksHtml(v, x, city) {
  const air = v.k === "airport";
  const others = VENUES.filter((o) => o.s !== v.s && !isNoindexed(`/near/${o.s}`)).map((o) => ({ o, d: round1(miles(v, o)) }));
  const close = others.filter((c) => c.d <= (air ? 12 : 8)).sort((a, b) => a.d - b.d).slice(0, 6);
  /* The nearest of the same kind at any distance (the next ski resort, the next
     exit), so every venue is reachable from its neighbours. */
  const same = others.filter((c) => c.o.k === v.k && !close.some((y) => y.o.s === c.o.s)).sort((a, b) => a.d - b.d).slice(0, 3);
  const camps = CAMPUSES.filter((c) => !isParked(`/campus/${c.s}`)).map((c) => ({ c, d: round1(miles(v, c)) })).filter((c) => c.d <= (air ? 6 : 3)).sort((a, b) => a.d - b.d).slice(0, 4);
  const cards = [
    ...(city ? [placeCard(`/eat/${city.s}`, `${city.c}, ${city.r}`, guideMeta(city), "Restaurants in")] : []),
    ...regionCards(v, 5.3),
    ...close.map(({ o, d }) => venueCard(o, `${KINDS[o.k].label} · ${miWords(d)} away`)),
    ...same.filter((c) => c.d <= 40).map(({ o, d }) => venueCard(o, `${KINDS[o.k].label} · ${o.c}, ${o.r} · ${d < 0.1 ? "next door" : `${d < 1 ? d : Math.round(d)} ${Math.round(d) === 1 && d >= 1 ? "mile" : "miles"} away`}`)),
    ...camps.map(({ c, d }) => placeCard(`/campus/${c.s}`, c.a && c.a.length <= 24 ? c.a : c.n, `Campus · ${miWords(d)} away`)),
  ];
  /* The next resort or raceway can be two states away: a link, but not one to call nearby. */
  const farther = same.filter((c) => c.d > 40 && c.d <= 300).map(({ o, d }) => `<a href="/near/${o.s}">${esc(shownName(o))}</a> (${esc(o.c)}, ${esc(o.r)}, ${fmt(Math.round(d))} miles)`);
  const former = FORMER[v.s] || v.was;
  const bare = (n) => cutThe(n).toLowerCase();
  /* "Arches Visitor Center" says nothing next to "Arches National Park Visitor Center". */
  const words = (n) => n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), said = (a, L) => L.some((b) => b !== a && words(b).length > words(a).length && words(a).every((w) => words(b).includes(w)));
  const aka = [...new Set([...(v.n !== x.name && v.k !== "hotel" ? [v.n] : []), ...(v.aka || [])])].filter((a) => bare(a) !== bare(x.name) && a !== former && a !== v.code && bare(a) !== bare(v.ab || ""));
  const called = aka.filter((a) => !isHere(a)), inside = [...aka.filter(isHere), ...(v.here || [])], here = inside.filter((a) => !said(a, inside));
  const names = [former ? `It used to be called ${former}.` : "", called.length ? `Also known as ${and(called)}.` : "", here.length ? `In the same place: ${and(here)}.` : "", v.resort ? `Part of ${v.resort}.` : ""].filter(Boolean).join(" ");
  const guides = (FOR[v.k] || []).filter((s) => SITUATIONS.has(s) && !isParked(`/what-to-eat/${s}`)).map((s) => `<li><a href="/what-to-eat/${s}">${esc(SITUATIONS.get(s).h1)}</a></li>`);
  return `
      <h2>${esc(vary(x, "near", ["Also close by", "Near here", "Other places nearby"]))}</h2>
      ${rankLine(v, x)}${names ? `
      <p>${esc(names)}</p>` : ""}
      <ul class="cards">
        ${cards.join("\n        ")}
      </ul>${farther.length ? `
      <p>${v.k === "natpark" ? "More parks and monuments" : `More ${esc(lowKind(v.k))}`}, farther off: ${and(farther)}.</p>` : ""}${guides.length >= 2 ? `
      <p class="pills-label">Written guides for a day like this:</p>
      <ul>${guides.join("")}</ul>` : ""}`;
}

const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const HUB = { name: "Near a venue", url: `${ORIGIN}/near/` };
/* The list a venue is on: its own kind's, or a broader one while its own is
   held back (data/parked.json), so no page is left without a list. */
const isOut = (k) => !isParked(`/near/${KINDS[k].hub}`);
const listOf = (k) => (isOut(k) ? k : BROADER[k] || k);
const SHOWN = ORDER.filter(isOut);
{
  const lost = [...new Set(VENUES.map((v) => listOf(v.k)).filter((k) => !isOut(k)))];
  if (lost.length) throw new Error(`${WHO}: pages with no list to be on: ${lost.join(", ")}`);
}
const hubNode = (k) => ({ name: KINDS[listOf(k)].crumb, url: `${ORIGIN}/near/${KINDS[listOf(k)].hub}` });

function page(v) {
  const kind = archetypeOf(v, AROUND.pages[`near/${v.s}`]), spec = NEAR[kind], K = KINDS[v.k];
  if (!spec) throw new Error(`${WHO}: no archetype for ${v.s} (${v.k})`);
  const url = `${ORIGIN}/near/${v.s}`;
  const city = cityFor(v);
  const trail = [HOME, HUB, hubNode(v.k), { name: shownName(v), url }];
  const former = FORMER[v.s] || v.was;
  const about = {
    "@type": K.schema, name: v.k === "wed" ? v.c : v.n,
    ...((v.aka || []).some((a) => !isHere(a)) || former || v.ab ? { alternateName: [...new Set([v.ab, former, ...(v.aka || []).filter((a) => !isHere(a))].filter(Boolean))] } : {}),
    ...(v.code && v.k === "airport" ? { iataCode: v.code } : {}),
    address: { "@type": "PostalAddress", ...(v.st ? { streetAddress: v.st.replace(/\s+/g, " ") } : {}), addressLocality: v.c, addressRegion: v.r, addressCountry: "US" },
    geo: { "@type": "GeoCoordinates", latitude: v.lat, longitude: v.lng },
  };
  const foot = `
      <hr>
      <p><a href="/near/${KINDS[listOf(v.k)].hub}">All ${esc(lowKind(listOf(v.k)))}</a> &middot; <a href="/near/">Near a venue</a> &middot;
         ${city ? `<a href="/eat/${city.s}">${esc(city.c)}</a> &middot;` : ""} <a href="/campus/">Campuses</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const x = venueX(v, spec, { states: STATES });
  if (!x || x.L.length < 3) return bare(v, { url, trail, about, foot, city });
  const names = v.k === "airport" ? [...new Set([x.short.replace(/ \(/, " Airport ("), x.short, v.code].filter(Boolean))].map((n) => (n === v.code ? `${n} Airport` : n))
    : v.k === "mall" && !/\bmall\b/i.test(v.n) && (v.aka || []).some((a) => /\bMall$/.test(a)) ? [...new Set([v.aka.find((a) => /\bMall$/.test(a)), v.n])]
    : v.k === "themepark" ? [...new Set([...(v.short || []), v.n])] : v.k === "hotel" ? [v.n, cutThe(x.name)] : [...new Set([...(x.nick ? [v.n, ...(v.ab ? v.short || [] : [])].map((n) => `${n} (${cap(x.nick)})`) : []), v.n, ...(v.short || []), ...(v.n.length > 44 ? v.aka || [] : [])])];
  const format = FORMAT.get(v.s);
  const p = compose(x, spec, { format, links: linksHtml(v, x, city) });          // first: the title says what the page turned out to answer
  const title = titleFor(x, spec, names);
  const desc = descFor(x, v.k === "wed" ? `the middle of ${v.c}, ${v.r}` : x.who, typeof spec.d === "function" ? spec.d(x) : spec.d);
  const body = `      ${crumbHtml(trail)}
      <p class="ss-kicker">${esc(K.label)}${v.k === "wed" || v.k === "exit" || v.k === "ev" ? "" : ` &middot; ${esc(v.c)}, ${esc(v.r)}`} &middot; <span class="nw">Checked ${CHECKED[0]}</span></p>
      <h1>${esc(p.h1)}</h1>
      <p class="lede">${esc(p.lede)}${former && former !== v.ab ? ` You may know it as ${esc(former)}.` : ""}${v.conv ? ` This is ${esc(v.c)}'s convention center.` : ""}</p>${p.pick}
${ASK.withTown(p.sections, x, title, p.h1)}${foot}`;
  const ld = ldFor({ title, desc, url, about, list: p.list, faq: p.faq, trail });
  return { url, title, kind, html: render(shell, { title, desc, url, body, ld, who: WHO }) };
}

/* A venue with almost nothing confirmed around it (the middle of a national
   park): what is known, and where to look instead. Kept out of search. */
function bare(v, { url, trail, about, foot, city }) {
  const title = fitTitle([`Food Near ${v.n}: What We Could Confirm`, `Food Near ${v.n}`]);
  const near = VENUES.filter((o) => o.s !== v.s && !isNoindexed(`/near/${o.s}`)).map((o) => ({ o, d: Math.round(miles(v, o)) })).sort((a, b) => a.d - b.d).slice(0, 6);
  const desc = `We could not confirm enough open places to eat near ${v.n} in ${v.c}, ${v.r} to list. Here is where to look instead.`;
  const cards = [...(city ? [placeCard(`/eat/${city.s}`, `${city.c}, ${city.r}`, guideMeta(city), "Restaurants in")] : []),
    ...near.map(({ o, d }) => venueCard(o, `${KINDS[o.k].label} · ${d} ${plural(d, "mile")} away`))];
  const body = `      ${crumbHtml(trail)}${bareHtml({ name: v.n, who: v.n, town: v.c, st: v.r, lat: v.lat, lng: v.lng, cards, foot })}`;
  return { url, title, kind: "bare", html: render(shell, { title, desc, url, body, ld: ldFor({ title, desc, url, about, trail }), who: WHO }) };
}

/* ---- write ---------------------------------------------------------------- */

const outDir = path.join(BUILD, "near");
fs.mkdirSync(outDir, { recursive: true });
/* Three sitemaps, so Search Console reports on each group by itself: the venue
   pages that were always here, the 700 brought back in December 2026, and the
   ones added with the new kinds. */
const lists = { near: [], "venue-guides": [], "venue-new": [] };
const kinds = {};
for (const v of VENUES) {
  const p = page(v);
  fs.writeFileSync(path.join(outDir, `${v.s}.html`), p.html);
  kinds[p.kind] = (kinds[p.kind] || 0) + 1;
  lists[v.new ? "venue-new" : FORMAT.has(v.s) ? "venue-guides" : "near"].push({ loc: p.url, pri: "0.7", freq: "monthly" });
}

const card = (v) => {
  const m = metric(v);
  return `<li class="card"><a href="/near/${v.s}">${esc(shownName(v))}</a>` +
    `<span class="meta">${v.k === "wed" || v.k === "ev" ? "" : `${esc(v.c)}, ${esc(v.r)} · `}${m === null ? "" : `${fmt(m)} open ${metricWords(v.k)}`}</span></li>`;
};
const byPlace = (a, b) => (STATES[a.r] || a.r).localeCompare(STATES[b.r] || b.r) || a.c.localeCompare(b.c) || a.n.localeCompare(b.n);

/* Three facts about a kind that no single page has: the easiest and hardest
   places to eat around, and where it is easiest to eat late. */
function factsHtml(k, vs) {
  const pool = vs.filter((v) => v.k === k).map((v) => ({ v, m: metric(v), A: AROUND.pages[`near/${v.s}`] })).filter((o) => o.m !== null && o.A);
  if (pool.length < 10) return "";
  const a = (o, n) => `<a href="/near/${o.v.s}">${esc(shownName(o.v))}</a> (${fmt(n)})`;
  const top = pool.slice().sort((p, q) => q.m - p.m).slice(0, 3), low = pool.slice().sort((p, q) => p.m - q.m).slice(0, 3);
  const late = pool.slice().sort((p, q) => q.A.late - p.A.late).slice(0, 3);
  const ind = pool.filter((o) => o.A.n >= 25).map((o) => ({ ...o, s: Math.round((100 * o.A.ind) / o.A.n) })).sort((p, q) => q.s - p.s).slice(0, 3);
  return `
      <h2>Easiest and hardest ${esc(lowKind(k))} to eat near</h2>
      <ul>
        <li><strong>Most open ${esc(metricWords(k))}:</strong> ${top.map((o) => a(o, o.m)).join(", ")}</li>
        <li><strong>Fewest, so plan ahead:</strong> ${low.map((o) => a(o, o.m)).join(", ")}</li>
        <li><strong>Most open to 11 PM or later at least four nights a week:</strong> ${late.map((o) => a(o, o.A.late)).join(", ")}</li>
        ${ind.length === 3 ? `<li><strong>Fewest chains:</strong> ${ind.map((o) => `<a href="/near/${o.v.s}">${esc(shownName(o.v))}</a> (${o.s}% independent)`).join(", ")}</li>` : ""}
      </ul>`;
}

for (const k of SHOWN) {
  const K = KINDS[k];
  const vs = VENUES.filter((v) => listOf(v.k) === k).sort(byPlace), kindsHere = and(ORDER.filter((o) => vs.some((v) => v.k === o)).sort((a, b) => (b === k) - (a === k)).map(lowKind));
  const url = `${ORIGIN}/near/${K.hub}`;
  const trail = [HOME, HUB, { name: K.crumb, url }];
  const title = fitTitle([`${K.t} | Savor Scout`, K.t]);
  const desc = `${K.i} ${vs.length} ${kindsHere}, every place checked as open.`;
  const states = [...new Set(vs.map((v) => v.r))];
  const body = `      ${crumbHtml(trail)}
      <h1>${esc(K.t)}</h1>
      <p class="lede">${esc(K.i)} ${vs.length} ${esc(kindsHere)}, timed over real streets, with every place checked as open in ${CHECKED[1]}.</p>
${factsHtml(k, vs)}
${states.map((st) => `
      <h2>${esc(STATES[st] || st)}</h2>
      <ul class="cards">
        ${vs.filter((v) => v.r === st).map(card).join("\n        ")}
      </ul>`).join("")}
      <hr>
      <p>${SHOWN.filter((o) => o !== k && KINDS[o].f === K.f).map((o) => `<a href="/near/${KINDS[o].hub}">${esc(KINDS[o].crumb)}</a>`).join(" &middot; ")} &middot;
         <a href="/near/">Every kind of venue</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org", "@type": "CollectionPage", name: title, description: desc, url,
    mainEntity: { "@type": "ItemList", numberOfItems: vs.length,
      itemListElement: vs.map((v, i) => ({ "@type": "ListItem", position: i + 1, url: `${ORIGIN}/near/${v.s}`, name: shownName(v) })) },
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail),
  });
  fs.writeFileSync(path.join(outDir, `${K.hub}.html`), render(shell, { title, desc, url, body, ld, who: WHO }));
  lists[vs.every((v) => v.new) ? "venue-new" : "near"].push({ loc: url, pri: "0.6", freq: "monthly" });
}

/* The hub of hubs, by what kind of day it is. */
{
  const url = `${ORIGIN}/near/`;
  const trail = [HOME, HUB];
  const title = "Where to Eat Near a Venue, by How Long You Have";
  const desc = `Food near ${fmt(VENUES.length)} US stadiums, airports, hospitals, theaters, train stations, museums and more, ` +
    "timed over real streets, with every place checked as open.";
  const body = `      ${crumbHtml(trail)}
      <h1>Where to eat when you're somewhere for another reason</h1>
      <p class="lede">A game, a flight, a bedside, a convention. ${fmt(VENUES.length)} places people have to be, each with the food around it sorted by what that visit needs: minutes, closing times, room for a group.</p>
${FAMILIES.filter(([f]) => SHOWN.some((k) => KINDS[k].f === f)).map(([f, name, line]) => `
      <h2>${esc(name)}</h2>
      <p>${esc(line)}</p>
      <ul class="cards">
        ${SHOWN.filter((k) => KINDS[k].f === f).map((k) => { const n = VENUES.filter((v) => listOf(v.k) === k).length; return `<li class="card"><a href="/near/${KINDS[k].hub}">${esc(KINDS[k].crumb)}</a><span class="meta">${n} ${plural(n, "page")}</span></li>`; }).join("\n        ")}
      </ul>`).join("")}

      <h2>The most food within a 10-minute walk, of all of them</h2>
      <ul class="cards">
        ${VENUES.filter((v) => AROUND.pages[`near/${v.s}`]).sort((a, b) => AROUND.pages[`near/${b.s}`].w[1] - AROUND.pages[`near/${a.s}`].w[1]).slice(0, 12)
    .map((v) => `<li class="card"><a href="/near/${v.s}">${esc(shownName(v))}</a><span class="meta">${esc(KINDS[v.k].label)} · ${fmt(AROUND.pages[`near/${v.s}`].w[1])} open within a 10-minute walk</span></li>`).join("\n        ")}
      </ul>
      <hr>
      <p><a href="/campus/">Restaurants near campus</a> &middot; <a href="/eat/">Cities</a> &middot;
         <a href="/what-to-eat/">What to eat when&hellip;</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org", "@type": "CollectionPage", name: title, description: desc, url,
    hasPart: SHOWN.map((k) => ({ "@type": "CollectionPage", name: KINDS[k].t, url: `${ORIGIN}/near/${KINDS[k].hub}` })),
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail),
  });
  fs.writeFileSync(path.join(outDir, "index.html"), render(shell, { title, desc, url, body, ld, who: WHO }));
  lists.near.push({ loc: url, pri: "0.7", freq: "monthly" });
}

for (const [name, urls] of Object.entries(lists)) emit(name, urls);
console.log(`${WHO}: ${VENUES.length} venue pages in ${Object.keys(kinds).filter((k) => k !== "bare").length} layouts, ${SHOWN.length + 1} hubs, ${kinds.bare || 0} with too little to list`);
