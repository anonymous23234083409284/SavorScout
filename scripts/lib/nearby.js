/* A short list of real restaurants near a campus or city, plus the schema for it.
 *
 * The data is scripts/data/nearby-places.json, built once from the Overture Maps
 * places dataset (open data, CDLA-Permissive-2.0) by scripts/fetch-nearby-places.py.
 * Only places Overture marks as open, with a street address and a confidence of
 * at least 0.7, and local places before chains. The build reads the file and
 * never touches the network.
 *
 * The list says what it is: the closest few, not a ranking. We have no reviews
 * for these places and the copy does not pretend otherwise. The schema describes
 * exactly the places on the page, which is what Google requires of it.
 */
const fs = require("fs");
const path = require("path");
const { esc, dataMonth } = require("./page");

const FILE = path.join(__dirname, "..", "data", "nearby-places.json");
const DATA = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { pages: {} };

/* The month a page's listings come from: the file's release, or the newer one
   a page added later was built from (fetch-nearby-places.py --add-only). */
const monthOf = (data, key) => dataMonth(data.rel && data.rel[key] ? `release ${data.rel[key]}` : data.source);

function spotsFor(key) {
  const list = DATA.pages[key];
  return list ? Object.assign([...list], { month: monthOf(DATA, key) }) : null;
}

function mapsLink(p) {
  const q = `${p.n} ${p.st} ${p.loc} ${p.reg}`.replace(/\s+/g, " ").trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

function distance(mi) {
  if (mi < 0.1) return "under 0.1 miles";
  return `${mi} ${mi === 1 ? "mile" : "miles"}`;
}

/* The cuisine as a tag. Where a food guide covers it, the tag is a link to
   that guide, so every restaurant listed on a campus or city page points into
   the guides; elsewhere it is plain text. */
function cuisinePill(p) {
  if (!p.g) return `<span class="pill pill--sm pill--plain">${esc(p.c)}</span>`;
  const href = p.g.startsWith("diet:") ? `/diet/${p.g.slice(5)}` : `/food/${p.g}`;
  return `<a class="pill pill--sm" href="${href}">${esc(p.c)}</a>`;
}

/* `from` finishes the sentence "distance from …": "campus", "downtown Waco". */
function spotsHtml(spots, { heading, from, appLink, ctaText }) {
  if (!spots) return "";
  return `
      <h2>${esc(heading)}</h2>
      <ul class="spots">
        ${spots.map((p) => `<li><a href="${mapsLink(p)}" rel="nofollow noopener" target="_blank"><strong>${esc(p.n)}</strong></a>` +
          `${p.c ? ` ${cuisinePill(p)}` : ""} · ${distance(p.mi)}` +
          `<br><span class="addr">${esc([p.st, p.loc].filter(Boolean).join(", "))}</span></li>`).join("\n        ")}
      </ul>
      ${sourceNote(spots.month || dataMonth(DATA.source))}`;
}

function schemaType(p) {
  if (p.c === "Café" || p.c === "Coffee") return "CafeOrCoffeeShop";
  if (p.c === "Fast food") return "FastFoodRestaurant";
  return "Restaurant";
}

function spotsLd(spots, name) {
  if (!spots) return null;
  return {
    "@type": "ItemList",
    name,
    numberOfItems: spots.length,
    itemListElement: spots.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": schemaType(p),
        name: p.n,
        ...(p.c && !["Café", "Fast food"].includes(p.c) ? { servesCuisine: p.c } : {}),
        address: {
          "@type": "PostalAddress",
          streetAddress: p.st,
          ...(p.loc ? { addressLocality: p.loc } : {}),
          ...(p.reg ? { addressRegion: p.reg } : {}),
          ...(p.zip ? { postalCode: p.zip } : {}),
          addressCountry: "US",
        },
        geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng },
      },
    })),
  };
}

/* ---- the full list for a campus page ---------------------------------------
 *
 * Every place to eat within the radius the campus page counts (usually a mile),
 * closest first, up to the closest 50 where there are more: scripts/data/
 * campus-places.json, written by fetch-nearby-places.py from the same places as
 * the page's counts. "Restaurants near <campus>" is a search for the list
 * itself; five examples sent people straight back to the results.
 */
const load = (f) => { const p = path.join(__dirname, "..", "data", f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : { pages: {}, max: 50 }; };
const DIR = load("campus-places.json");
/* The same list for a city, measured from its centre: data/city-places.json,
   from the same fetch and in the same shape. */
const CITY_DIR = load("city-places.json");

/* { r: the radius in miles, n: how many places are within it, rows: the
   closest of them, up to DIR.max }, or null for a campus with almost none. */
function directoryFor(slug, src = DIR) {
  const page = src.pages[slug];
  if (!page || page.rows.length < 3) return null;
  return {
    r: page.r,
    n: page.n,
    month: monthOf(src, slug),
    /* "Genki Omakase | Sushi • Japanese": a listing's name, then its own tags. */
    rows: page.rows.map(([n, c, st, loc, reg, zip, lat, lng, mi, g, chain]) =>
      ({ n: n.split(/\s+[|•]\s+/)[0], c, st, loc, reg, zip, lat, lng, mi, ...(g ? { g } : {}), chain: !!chain })),
  };
}
const cityDirectoryFor = (slug) => directoryFor(slug, CITY_DIR);

/* Straight-line distance, so the bands say "about": a walking route runs a
   little longer than the crow flies. */
const BANDS = [
  [0.25, "Right by campus", "about a 5-minute walk"],
  [0.5, "About a 10-minute walk", "a quarter to half a mile"],
  [1.0, "A 10- to 20-minute walk", "half a mile to a mile"],
  [2.0, "One to two miles", "a short drive, bus or bike ride"],
  [Infinity, "Two miles or more", "a short drive"],
];

const milesWord = (r) => (r === 1 ? "a mile" : `${r} miles`);

/* When there are more places within the radius than the list holds, the
   heading says the list is the closest ones. */
/* `heading` and `intro` replace the defaults for a list that is not simply
   the closest places (an airport's, which keeps only a few from the terminals). */
function directoryHtml(dir, { who, from, appLink, ctaText, bands = BANDS, max = DIR.max, route = "a walk", heading: head, intro, embed,
  month = (dir && dir.month) || dataMonth(DIR.source) }) {
  if (!dir) return "";
  const { rows, n, r } = dir;
  const complete = n <= max;
  const heading = head || (complete
    ? `Every place to eat within ${milesWord(r)} of ${who}`
    : `The ${rows.length} places to eat closest to ${who}`);
  /* Each place goes in the first band its shown distance fits (0.25 shows as
     0.3, so it sits with the other 0.3s); rows are already closest first. */
  const shownMi = (p) => Math.round(p.mi * 10) / 10;
  const groups = bands.map(([hi, title, sub]) => ({ hi, title, sub, items: [] }));
  for (const p of rows) groups.find((g) => shownMi(p) <= g.hi).items.push(p);
  const shown = groups.filter((g) => g.items.length);
  const item = (p) => `<li><a href="${mapsLink(p)}" rel="nofollow noopener" target="_blank"><strong>${esc(p.n)}</strong></a>` +
    `${p.c ? ` ${cuisinePill(p)}` : ""} · ${distance(shownMi(p))}` +
    `<br><span class="addr">${esc([p.st, p.loc].filter(Boolean).join(", "))}</span></li>`;
  return `
      <h2>${esc(heading)}</h2>
      <p>${intro || listIntro(rows, n, r, complete)} Distances are straight-line from ${esc(from)}.</p>
${shown.map((g) => `      <h3>${esc(g.title)} <span class="band">· ${esc(g.sub)} (${g.items.length})</span></h3>
      <ul class="spots">
        ${g.items.map(item).join("\n        ")}
      </ul>`).join("\n")}
      ${sourceNote(month)}${embed ? embedHtml(embed) : ""}`;
}

/* What the list itself says, in one line: how many, how close the nearest
   are, and how many of the shown ones are independent. Different on every
   page, because it is counted from the page's own rows. */
function listIntro(rows, n, r, complete) {
  const near5 = rows.filter((p) => Math.round(p.mi * 10) / 10 <= 0.25).length;
  const local = rows.filter((p) => !p.chain).length;
  const head = complete ? `${rows.length} places, closest first.` : `The closest ${rows.length} of ${n.toLocaleString("en-US")} within ${milesWord(r)}.`;
  const close = near5 ? ` ${near5 === rows.length ? "All" : near5} ${near5 === 1 ? "is" : "are"} within a quarter mile.` : "";
  const indie = local === rows.length ? " None of them is a chain." : ` ${local} of the ${rows.length} ${local === 1 ? "is" : "are"} independent.`;
  return `${head}${close}${indie}`;
}

/* The source line under a list. Methodology lives on /about/data, once,
   rather than in forty words under every list on the site. */
function sourceNote(month) {
  return `<p class="note">
        Listings: <a href="https://overturemaps.org/" rel="nofollow noopener">Overture Maps</a> open data, ${month}
        (<a href="/about/data">how we count</a>). No hours or prices, so check before you go.
      </p>`;
}

/* The "put this on your site" line under a place list: a free map of the same
   places for a club, a paper or a hotel page (see make-embed.js). */
function embedHtml(key) {
  return `
      <p class="embed-cta"><a href="/embed/?p=${key}">Embed this map</a> <span>Free for your site, one paste</span></p>`;
}

module.exports = {
  embedHtml, spotsFor, spotsHtml, spotsLd, directoryFor, cityDirectoryFor, directoryHtml, mapsLink, sourceNote };
