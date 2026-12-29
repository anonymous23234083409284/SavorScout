/* Generates a page for a region that no single city page covers, at
 * /eat/<slug>: Oyster Bay, which is both a harbor village and the town around
 * it, eighteen post offices from Long Island Sound to the South Shore.
 *
 * A region is a list of towns with their ZIP codes and the point each is
 * measured from, its train station where it has one (data/regions.json). Every
 * place was checked against an inspection list, its own website, its brand's
 * store list or a record its owner keeps, and arrives in
 * data/region-places.json with its walking and driving minutes along the
 * streets. The coast, roads and rail on the map are data/region-maps.json
 * (OpenStreetMap data, through Overture).
 *
 * The page is written town by town, north to south, by hand: a region has a
 * shape a formula does not know. Every number in it is counted here. The side
 * column carries a restaurant profile (lib/profile.js) instead of the menu.
 *
 * It is not a city: it takes no part in the city rankings, whose places it
 * would count twice.
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, fitTitle, isParked, isNoindexed } = require("./lib/page");
const STATES = require("./data/states");
const R = require("./lib/around");
const { CAMPUSES } = require("./lib/campuses");
const { LIVE_VENUES, VENUE_LABEL, milesBetween: miles } = require("./lib/venue-counts");
const { PROFILES, phone, profileHtml, stripHtml, profileLd, findListing, PROFILE_CSS } = require("./lib/profile");
const CITIES = require("./data/us-cities.json"), REGIONS = require("./data/regions.json"), DATA = require("./data/region-places.json"), MAPS = require("./data/region-maps.json");

const WHO = "make-region-pages";
const shell = shellOrDie(WHO);
const outDir = path.join(BUILD, "eat");
fs.mkdirSync(outDir, { recursive: true });

/* ---- words --------------------------------------------------------------------- */
const fmt = (n) => Number(n).toLocaleString("en-US");
const num = (n) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] || fmt(n);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/* "Italian" keeps its capital in a sentence; "Seafood" does not. */
const low = (c) => (/(an|ese|ish|ai|ch|Greek|Tex-Mex)$/.test(c) ? c : c.charAt(0).toLowerCase() + c.slice(1));
const link = (p) => `<a href="${esc(R.mapsLink(p))}" rel="nofollow noopener" target="_blank"><strong>${esc(p.n)}</strong></a>`;
/* Into the app, with the place and the craving already set. */
const appHref = (x, craving) => `/#${[["near", x.near], ["ll", `${x.lat},${x.lng}`], ["craving", craving], ["go", craving ? "1" : ""]].filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
/* The food guides a kind of food can link to. */
const GUIDES = new Set(["dishes", "dishes-more", "dishes-cuisines", "dishes-formats", "dishes-formats-2"].flatMap((f) => require(`./data/${f}`)).map((d) => `/food/${d.s}`).filter((h) => !isParked(h)));

/* ---- the places --------------------------------------------------------------- */
const opens = (d) => (d && d.length ? Math.min(...d.map((t) => t[0])) : null);
const shuts = (d) => (d && d.length ? Math.max(...d.map((t) => t[1])) : null);
/* Small groups the brand lists do not have, and a place that is not really somewhere to go for a meal. */
const GROUP = /^(Wonder|Nice Day Chinese)\b/, NOT_A_MEAL = /\bplay\b/i;
function tidy(p) {
  p.n = p.n.replace(/\s*[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]+/gu, "").trim();
  if (GROUP.test(p.n)) p.chain = true;
  if (NOT_A_MEAL.test(p.n)) p.shy = true;
  if (/^(Bagels|Bakery|Deli|Coffee|Donuts|Ice cream|Sandwiches|Juice & smoothies)$/.test(p.c)) p.books = false;
  if (/\bbrew(ing|ery)\b/i.test(p.n) && !/Gastropub|Bar & grill/.test(p.c)) { p.c = "Brewery"; p.g = ""; }
  /* A dining room "open at 5 AM" on the days it opens at 5 PM the rest of the week: a slip, so those days are not listed. */
  if (p.h && !p.morning) {
    const o = p.h.map(opens);
    p.h = p.h.map((d, i) => (o[i] !== null && o[i] <= 24 && o.some((v) => v >= 60 && Math.abs(v - 48 - o[i]) <= 4) ? null : d));
    p.from = p.h.map(opens); p.till = p.h.map(shuts);
  }
  /* Closing at noon an hour after opening is midnight typed wrong; a few hours each afternoon is a happy hour, not opening hours;
     and a dinner house "closing" at four on a Saturday but ten on a Sunday has a slip in it somewhere. */
  if (p.h) {
    const len = (d) => (d || []).reduce((s, [a, b]) => s + b - a, 0), days = p.h.filter((d) => d && d.length);
    p.h = p.h.map((d) => (d && d.length && len(d) <= 6 ? null : d));
    const end = p.h.map(shuts), wk = [end[4], end[5]].filter((v) => v !== null);
    if (days.every((d) => len(d) <= 14 && d[0][0] >= 56) || (p.books && wk.some((v) => v <= 72) && end.some((v) => v >= 84)) || !p.h.some((d) => d && d.length)) { p.h = null; p.h24 = false; }
    p.from = p.h ? p.h.map(opens) : null; p.till = p.h ? p.h.map(shuts) : null;
  }
  return p;
}
const plainWords = (n) => n.toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !/^(restaurant|pizza|pizzeria|cafe|kitchen|grill|deli|delicatessen|bagels?|bakery|house|oyster|the|and)$/.test(w));
const house = (st) => (st.match(/^\s*(\d+[a-z]?)\b/i) || [])[1];
const strength = (p) => (p.ver & 1 ? 2 : 0) + (p.ver & 2 ? 2 : 0) + (p.ver & 4 ? 2 : 0) + (p.ver & 8 ? 1 : 0) + (p.h ? 2 : 0) + (p.c ? 1 : 0);
function once(rows) {
  const out = [];
  for (const p of rows.slice().sort((a, b) => strength(b) - strength(a))) {
    const twin = house(p.st) && out.find((q) => house(q.st) === house(p.st) && Math.abs(q.lat - p.lat) < 0.002 && Math.abs(q.lng - p.lng) < 0.002
      && (plainWords(q.n).some((w) => plainWords(p.n).includes(w)) || q.n.toLowerCase().startsWith(p.n.toLowerCase().slice(0, 9))));
    if (!twin) { out.push(p); continue; }
    /* one restaurant, listed twice: keep what either record knows */
    if (!twin.c && p.c) { twin.c = p.c; twin.g = p.g; twin.n = p.n; twin.sit = p.sit; twin.quick = p.quick; }
    twin.ver |= p.ver; twin.vd = twin.vd || p.vd; twin.books = twin.books || p.books; twin.patio = twin.patio || p.patio; twin.price = twin.price || p.price;
    if (!twin.h && p.h) { twin.h = p.h; twin.from = p.from; twin.till = p.till; }
  }
  return out.sort((a, b) => a.mi - b.mi);
}
const val = (v) => (v < 0 ? null : v);
function load(region) {
  const T = {};
  for (const a of region.areas) {
    T[a.s] = once((DATA.areas[`${region.s}/${a.s}`] || [])
      .map((r) => Object.assign(R.make(r, -1), { mi: r[18] / 100, w: val(r[19]), d: val(r[20]), area: a.s, town: a.n, loc: a.n, rail: !!a.rail }))
      .filter((p) => !p.bad).map(tidy));
  }
  return T;
}

/* The ones to put forward: somewhere to sit down first, not a chain, with its hours known, and not five of one kind. */
const worth = (p) => (p.sit ? 3 : p.quick ? 0.8 : 0.4) + (p.h ? 2 : 0) + (p.books ? 1.6 : 0) + (p.price >= 3 ? 1 : 0) + strength(p) * 0.18 + (p.ver & 4 ? 0.8 : 0) +
  (p.rail && p.w !== null ? (p.w <= 10 ? 1.4 : p.w <= 15 ? 0.6 : 0) : 0);
/* `must` names go in first; `same` is how much a second place of the same kind loses. */
function best(rows, n, { must = [], same = 1.7 } = {}) {
  const got = must.map((m) => rows.find((p) => p.n.startsWith(m))).filter(Boolean), seen = {};
  const pool = rows.filter((p) => !p.chain && !p.shy && !got.includes(p));
  while (got.length < n && pool.length) {
    pool.sort((a, b) => worth(b) - same * (seen[b.c] || 0) - (worth(a) - same * (seen[a.c] || 0)));
    const p = pool.shift();
    seen[p.c] = (seen[p.c] || 0) + 1; got.push(p);
  }
  return got.sort((a, b) => (a.rail && a.w !== null && b.w !== null ? a.w - b.w : 0) || a.mi - b.mi);
}

/* ---- pieces ------------------------------------------------------------------- */
const go = (p) => (!p.rail ? "" : p.w !== null && p.w <= 20 ? `${Math.max(1, p.w)}-min walk` : p.d !== null ? `${Math.max(1, p.d)}-min drive` : "");
function pill(x, p) {
  if (!p.c) return "";
  const g = p.g && !p.g.startsWith("diet:") ? `/food/${p.g}` : "";
  if (g && GUIDES.has(g) && !x.linked.has(g)) { x.linked.add(g); return ` <a class="pill pill--sm" href="${g}">${esc(p.c)}</a>`; }
  return ` <span class="pill pill--sm pill--plain">${esc(p.c)}</span>`;
}
const extras = (p) => [p.books ? "takes reservations" : "", p.patio ? "outdoor seating" : "", p.price ? "$".repeat(p.price) : ""].filter(Boolean);
function full(x, p) {
  x.shown.push(p);
  const h = p.h ? R.hoursLine(p.h) : "", t = [...extras(p), R.proof(p)].filter(Boolean);
  return `<li>${link(p)}${pill(x, p)}${go(p) ? ` <span class="go">${go(p)}</span>` : ""}<br><span class="addr">${esc(p.st)}</span>${h ? `<br><span class="hrs">${esc(h)}</span>` : ""}${t.length ? `<br><span class="tg">${esc(t.join(" · "))}</span>` : ""}</li>`;
}
function short(x, p) {
  x.shown.push(p);
  const h = p.h ? R.hoursLine(p.h) : "", t = extras(p);
  return `<li>${link(p)}${pill(x, p)}${go(p) ? ` <span class="go">${go(p)}</span>` : ""}<span class="tg">${esc([p.st, ...t].join(" · "))}</span>${h ? `<span class="tg">${esc(h)}</span>` : ""}</li>`;
}
const spots = (x, ps) => `
      <ul class="spots">
        ${ps.map((p) => full(x, p)).join("\n        ")}
      </ul>`;
const list = (x, ps) => `
      <ul class="ss-short">
        ${ps.map((p) => short(x, p)).join("\n        ")}
      </ul>`;
/* "Also open here: ..." the rest of a town's independents, by name. */
function also(x, rows, lead, n = 12) {
  const names = [...new Set(rows.filter((p) => !p.chain && !x.shown.includes(p)).sort((a, b) => worth(b) - worth(a)).slice(0, n).map((p) => p.n))];
  return names.length < 2 ? "" : `
      <p>${esc(lead)} ${esc(and(names))}.</p>`;
}
const town = (x, T, s, n, { lead = "", more = "", must } = {}) => `
      <h3 id="${s}">${esc(x.name[s])}</h3>${lead ? `
      <p>${lead}</p>` : ""}${list(x, best(T[s], n, { must }))}${more ? also(x, T[s], more) : ""}`;

/* ---- the map ------------------------------------------------------------------- */
/* Water, main roads, rail, one dot per place, and the names of the towns. `at` moves a name off its neighbour. */
function mapSvg(region, T, at, mark) {
  const m = MAPS[region.s], r = Math.round;
  const xy = (lat, lng) => [(lng - m.x0) * m.kx, (m.y1 - lat) * m.ky];
  const dots = Object.values(T).flat().map((p) => { const [a, b] = xy(p.lat, p.lng); return a > 2 && a < m.w - 2 && b > 2 && b < m.h - 2 ? `M${r(a)} ${r(b)}h0` : ""; }).join("");
  const names = region.areas.filter((a) => at[a.s]).map((a) => {
    const [px, py] = xy(a.lat, a.lng), [dx, dy, anchor = "middle"] = at[a.s];
    return `<text class="tn${T[a.s].length >= 50 ? " tn--b" : ""}" x="${r(px + dx)}" y="${r(py + dy)}" text-anchor="${anchor}">${esc(a.n)}</text>`;
  }).join("");
  const [mx, my] = xy(mark.lat, mark.lng);
  const total = Object.values(T).flat().length;
  return `<svg class="rm" viewBox="0 0 ${m.w} ${m.h}" role="img" aria-labelledby="rm-t rm-d" xmlns="http://www.w3.org/2000/svg">
            <title id="rm-t">Map of the places to eat around ${esc(region.n)}, from Long Island Sound to the South Shore</title>
            <desc id="rm-d">${fmt(total)} places drawn as dots, thickest around Hicksville, Farmingdale and the Massapequas, with each town named and La Piazza in Plainview marked.</desc>
            <path class="wa" d="${m.water}"/><path class="r2" d="${m.mid}"/><path class="r1" d="${m.big}"/><path class="ra" d="${m.rail}"/>
            <path class="do" d="${dots}"/>
            <text class="wn" x="430" y="52">Long Island Sound</text><text class="wn" x="250" y="${m.h - 16}">South Oyster Bay</text>
            ${names}
            <g transform="translate(${r(mx)} ${r(my)})"><circle class="pi-h" r="15"/><path class="pi" d="M0 -11L3.2 -3.6 11 -3 5.1 2.2 7 10 0 5.8 -7 10 -5.1 2.2 -11 -3 -3.2 -3.6Z"/><text class="pn" x="20" y="6">${esc(PROFILES["la-piazza"].name)}</text></g>
          </svg>`;
}
/* The opening pick and the compact lists. The page brings its own copy, so it does not depend on what else uses them. */
const LIST_CSS = `
  .ss-pick{margin:4px 0 22px;padding:18px 20px 16px;border-radius:22px;border:1px solid var(--line-warm);
    background:linear-gradient(160deg,rgba(255,95,31,.13),rgba(255,46,136,.05));box-shadow:0 18px 50px rgba(0,0,0,.35)}
  .ss-static .ss-pick p{margin:0}
  .ss-static .ss-pick .ss-pick__q{font-size:19px;line-height:1.3;font-weight:700;letter-spacing:-.01em;color:var(--ink);margin:0 0 6px}
  .ss-static .ss-pick .ss-pick__a{font-size:16.5px;line-height:1.45}
  .ss-static .ss-pick .ss-pick__a a{border:0}
  .ss-static .ss-pick .ss-pick__a a strong{color:var(--link)}
  .ss-static .ss-pick .ss-pick__a b{color:var(--saffron);font-weight:600;white-space:nowrap}
  .ss-pick__s{color:var(--soft)}
  .ss-static .ss-pick .ss-pick__w{font-size:14px;line-height:1.45;color:var(--soft);margin-top:3px}
  .ss-static .ss-pick .ss-pick__go{margin:13px 0 0}
  .ss-static .ss-pick__go .ss-btn{padding:13px 24px;font-size:16px;line-height:1.25;color:var(--void);border:0;text-align:center;flex-shrink:1}
  .ss-static .ss-pick .ss-pick__or{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-top:12px;font-size:14px;color:var(--soft)}
  .ss-static .ss-pick__or a.pill{padding:5px 12px;font-size:14px}
  .ss-static .ss-short a{border:0}
  .ss-static .ss-short a strong{color:var(--link)}
  .ss-static .go{color:var(--saffron);font-size:14px;white-space:nowrap}
  .ss-static .hrs{font-size:14px;line-height:1.45;color:var(--text)}
  .ss-static .tg{font-size:13.5px;line-height:1.45;color:var(--mid)}
  .ss-static .ss-short{list-style:none;padding:0;margin:0 0 16px}
  .ss-static .ss-short li{margin:0;padding:8px 0;border-bottom:1px solid var(--line);line-height:1.45;font-size:16px}
  .ss-static .ss-short li:last-child{border-bottom:0}
  .ss-static .ss-short .tg{display:block}
  @media(max-width:620px){
    .ss-static .lede{font-size:16.5px;line-height:1.5;margin-bottom:16px}
    .ss-static .crumb{margin:0 0 12px}
    .ss-pick{padding:15px 16px 14px}
    .ss-pick__s{display:none}
    .ss-static .ss-pick__go .ss-btn{width:100%}
  }`;
const MAP_CSS = `
  .ss-sec h2[id],.ss-sec h3[id]{scroll-margin-top:96px}
  .rm-wrap{display:grid;grid-template-columns:minmax(0,1.62fr) minmax(0,1fr);gap:26px;align-items:start;margin:6px 0 16px}
  .ss-static .rm-fig{margin:0;min-width:0}
  .rm{display:block;width:100%;height:auto;border-radius:18px;border:1px solid var(--line);background:#1a1524}
  .rm .wa{fill:#0a1424;stroke:#31496e;stroke-width:1.1;stroke-linejoin:round}
  .rm .r1,.rm .r2,.rm .ra{fill:none;stroke-linecap:round;stroke-linejoin:round}
  .rm .r1{stroke:#453b5b;stroke-width:2.2}.rm .r2{stroke:#322b45;stroke-width:1.5}.rm .ra{stroke:#6c6385;stroke-width:1.4;stroke-dasharray:5 4}
  .rm .do{fill:none;stroke:#f08a35;stroke-width:5.4;stroke-linecap:round;opacity:.88}
  .rm .tn{fill:#d9d0e2;font:500 17px 'Space Grotesk',system-ui,sans-serif;paint-order:stroke;stroke:#120e1a;stroke-width:5px;stroke-linejoin:round}
  .rm .tn--b{fill:#fdf8f2;font-weight:700;font-size:19px}
  .rm .wn{fill:#7f9cc9;font:italic 400 21px 'Instrument Serif',Georgia,serif;text-anchor:middle}
  .rm .pi-h{fill:#120e1a;stroke:#ffd87a;stroke-width:1.6}.rm .pi{fill:#ffd87a}
  .rm .pn{fill:#ffe3a3;font:italic 400 25px 'Instrument Serif',Georgia,serif;paint-order:stroke;stroke:#120e1a;stroke-width:6px;stroke-linejoin:round}
  .ss-static .rm-fig figcaption{font-size:13.5px;line-height:1.5;color:var(--soft);margin-top:9px}
  .ss-static .rm-towns{list-style:none;margin:0;padding:0}
  .ss-static .rm-towns li{margin:0;border-bottom:1px solid var(--line)}
  .ss-static .rm-towns li:last-child{border-bottom:0}
  .ss-static .rm-towns a{display:flex;justify-content:space-between;gap:10px;padding:6.5px 2px;border:0;color:var(--text);font-size:15px;line-height:1.35}
  .ss-static .rm-towns a:hover{color:var(--link)}
  .rm-towns b{color:var(--saffron);font-weight:600;font-variant-numeric:tabular-nums}
  @media(max-width:720px){.rm-wrap{grid-template-columns:minmax(0,1fr);gap:14px}.ss-static .rm-towns{columns:2;column-gap:22px}.ss-static .rm-towns li{break-inside:avoid}}`;

/* ---- Oyster Bay ------------------------------------------------------------------ */
const CRAVINGS = [
  ["Italian and pizza", ["Italian", "Pizza", "Sicilian"], "italian-food"], ["Seafood", ["Seafood", "Clam bar"], "seafood"], ["Steak", ["Steakhouse"], "steakhouse"],
  ["Indian, Pakistani and Afghan", ["Indian", "Pakistani", "Afghan", "Bangladeshi", "Kebabs", "Halal"], "indian-food"], ["Sushi and ramen", ["Sushi", "Japanese", "Ramen"], "sushi"],
  ["Chinese", ["Chinese", "Dim sum", "Dumpling", "Wok"], "chinese-food"], ["Mexican", ["Mexican", "Tacos", "Tex-Mex"], "mexican-food"], ["Greek", ["Greek"], "greek-food"],
  ["Burgers", ["Burgers"], "burgers"], ["Pubs and taverns", ["Gastropub", "Bar & grill", "Irish", "Brewery"], ""], ["Bagels and delis", ["Bagels", "Deli"], "bagels"], ["Diners and brunch", ["Diner", "Breakfast & brunch"], ""],
];
const PAGES = {
  "oyster-bay-ny"(region) {
    const T = load(region), all = Object.values(T).flat(), A = Object.fromEntries(region.areas.map((a) => [a.s, a]));
    const x = { slug: `eat/${region.s}`, near: "Oyster Bay, NY", lat: region.lat, lng: region.lng, linked: new Set(), shown: [], name: Object.fromEntries(region.areas.map((a) => [a.s, a.n])) };
    const n = (s) => T[s].length, count = (rows, f) => rows.filter(f).length;
    const has = (...cs) => (p) => cs.includes(p.c);
    const ind = count(all, (p) => !p.chain), byTown = region.areas.slice().sort((a, b) => n(b.s) - n(a.s));
    const walk = (s, m) => count(T[s], (p) => p.w !== null && p.w <= m);
    const on = (rows, re) => count(rows, (p) => re.test(p.st));
    const lp = findListing("la-piazza", all);
    lp.n = "La Piazza";

    /* the pick: dinner in the village itself */
    const first = best(T["oyster-bay"].filter((p) => p.sit && p.books && p.h && p.w <= 12), 9).sort((a, b) => worth(b) - worth(a))[0];
    const chip = ([l, c]) => `<a class="pill" href="${esc(appHref(x, c))}">${esc(l)}</a>`;
    const pick = `
      <div class="ss-pick">
        <p class="ss-pick__q">Dinner in Oyster Bay village tonight?</p>
        <p class="ss-pick__a">${link(first)}, ${esc(low(first.c))}, <b>${first.w} minutes on foot from the station</b><span class="ss-pick__s"> at ${esc(first.st)}</span></p>
        <p class="ss-pick__w">${esc([R.hoursLine(first.h), "Takes reservations"].filter(Boolean).join(" · "))}</p>
        <p class="ss-pick__go"><a class="ss-btn" href="${esc(appHref(x, ""))}">Pick one for me near Oyster Bay</a></p>
        <p class="ss-pick__or"><span>Or start from</span> ${[["Italian", "italian"], ["Seafood", "seafood"], ["Steak", "steak"], ["Sushi", "sushi"], ["Indian", "indian"]].map(chip).join(" ")}</p>
      </div>`;

    /* 1. the map */
    const at = { "oyster-bay": [4, -16], "east-norwich": [-14, 5, "end"], bayville: [-16, 30], "locust-valley": [6, 30], "glen-cove": [-2, -26], "sea-cliff": [-30, 8, "end"], "glen-head": [16, 8, "start"], greenvale: [0, 30],
      syosset: [-8, -20], woodbury: [34, -14], jericho: [-22, -14], hicksville: [-26, 34], plainview: [-2, -24], "old-bethpage": [592 - 1935.484 * (REGIONS[0].areas.find((a) => a.s === "old-bethpage").lng + 73.705), 8, "end"], bethpage: [-30, 18, "end"], farmingdale: [16, 36], massapequa: [-22, -18, "end"], "massapequa-park": [14, 58] };
    const map = `
      <h2 data-toc="Map">The region on one map</h2>
      <div class="rm-wrap">
        <figure class="rm-fig">
          ${mapSvg(region, T, at, lp)}
          <figcaption>One dot per place we could confirm is open. Dashed lines are the Long Island Rail Road. © OpenStreetMap contributors.</figcaption>
        </figure>
        <ul class="rm-towns">
          ${region.areas.map((a) => `<li><a href="#${a.s}"><span>${esc(a.n)}</span><b>${n(a.s)}</b></a></li>`).join("\n          ")}
        </ul>
      </div>
      <p>${esc(byTown[0].n)} has the most places to eat, ${n(byTown[0].s)} of them, with ${esc(byTown[1].n)} (${n(byTown[1].s)}) and ${esc(byTown[2].n)} (${n(byTown[2].s)}) next. ${fmt(ind)} of the ${fmt(all.length)} are independents or small local groups rather than chains.</p>`;

    /* 2. the village */
    const V = T["oyster-bay"], vInd = count(V, (p) => !p.chain);
    const village = `
      <h2 id="oyster-bay" data-toc="Oyster Bay">Oyster Bay village: Audrey Avenue, South Street, East Main</h2>
      <p>${cap(num(V.length))} places, all but ${num(V.length - vInd)} of them independent, and ${walk("oyster-bay", 10)} are within a 10-minute walk of the train. South Street and Audrey Avenue hold ${on(V, /South St|Audrey Ave/i)} between them, a block or two from the harbor. Walks here are timed from the station.</p>${spots(x, best(V, 12, { same: 1.2 }))}${also(x, V, "Also open in the village:")}`;
    const norwich = town(x, T, "east-norwich", 4, { lead: "Two miles up the hill, where Route 106 meets Northern Boulevard." });

    /* 3. Bayville */
    const B = T.bayville, sea = count(B, has("Seafood"));
    const bay = `
      <h2 id="bayville" data-toc="Bayville">Bayville: seafood on the Sound</h2>
      <p>${cap(num(B.length))} places, ${num(sea)} of them seafood, ${B.some((p) => p.chain) ? "almost all" : "and not one a chain"}. ${cap(num(on(B, /Bayville Ave/i)))} are on Bayville Avenue. Beach towns keep winter hours, so look at the days below before you drive out.</p>${list(x, best(B, 7))}${also(x, B, "Also open:")}`;

    /* 4. the north shore */
    const north = `
      <h2 data-toc="North Shore">Glen Cove and the North Shore villages</h2>${town(x, T, "locust-valley", 5, { lead: `Everything is close to the station: ${walk("locust-valley", 10)} of ${n("locust-valley")} places are within a 10-minute walk.` })}${town(x, T, "glen-cove", 8, { lead: `The biggest list on this side, with ${on(T["glen-cove"], /School St|Glen St|Village Sq|Bridge St/i)} places around School Street and Glen Street downtown.`, more: "Also open in Glen Cove:" })}${town(x, T, "sea-cliff", 4)}${town(x, T, "glen-head", 3)}${town(x, T, "greenvale", 3)}`;

    /* 5. the middle */
    const middle = `
      <h2 data-toc="Syosset & Jericho">Syosset, Woodbury and Jericho</h2>${town(x, T, "syosset", 7, { lead: `Two halves: ${walk("syosset", 10)} places by the station around Jackson Avenue, and ${on(T.syosset, /Jericho/i)} along Jericho Turnpike.`, more: "Also open in Syosset:" })}${town(x, T, "woodbury", 5)}${town(x, T, "jericho", 4)}`;

    /* 6. Hicksville */
    const H = T.hicksville, south = has("Indian", "Pakistani", "Afghan", "Bangladeshi", "Kebabs", "Halal"), hs = H.filter(south), allS = count(all, south);
    const hick = `
      <h2 id="hicksville" data-toc="Hicksville">Hicksville: the region's Indian and Afghan kitchens</h2>
      <p>${hs.length} of the region's ${allS} Indian, Pakistani, Afghan and halal kitchens are here, ${on(hs, /Broadway/i)} of them on Broadway, north and south of the station. If you come to Hicksville for one meal, make it one of these.</p>${list(x, best(hs, 10, { must: ["House of Dosas", "Kiran Palace", "Kandahar Grill"], same: 0.8 }))}
      <p>For something else in Hicksville:</p>${list(x, best(H.filter((p) => !south(p)), 5))}${also(x, H, "Also open:")}`;

    /* 7. Plainview and Bethpage */
    const rest = best(T.plainview.filter((p) => p !== lp), 6);
    const plain = `
      <h2 data-toc="Plainview & Bethpage">Plainview, Old Bethpage and Bethpage</h2>
      <h3 id="plainview">Plainview</h3>
      <p>${on(T.plainview, /Old Country/i)} of Plainview's ${n("plainview")} places are on Old Country Road. That includes <a href="#la-piazza">La Piazza</a>, the pizzeria and Italian kitchen in our profile.</p>${list(x, [lp, ...rest])}${also(x, T.plainview, "Also open in Plainview:")}${town(x, T, "old-bethpage", 3)}${town(x, T, "bethpage", 7, { more: "Also open in Bethpage:" })}`;

    /* 8. Farmingdale */
    const F = T.farmingdale, main = F.filter((p) => /Main St/i.test(p.st));
    const farm = `
      <h2 id="farmingdale" data-toc="Farmingdale">Farmingdale: get off the train and walk down Main Street</h2>
      <p>The best town here for a night without a car: ${main.length} places have a Main Street address, and ${walk("farmingdale", 10)} are within a 10-minute walk of the station.</p>${list(x, best(F.filter((p) => p.w !== null && p.w <= 12), 11, { same: 1.1 }))}${also(x, F, "Also open in Farmingdale:", 14)}`;

    /* 9. the south shore */
    const shore = `
      <h2 data-toc="Massapequa">Massapequa and Massapequa Park</h2>${town(x, T, "massapequa-park", 7, { lead: `The walkable one: ${walk("massapequa-park", 10)} places within 10 minutes of the station, most of them on Park Boulevard.`, more: "Also open in Massapequa Park:" })}${town(x, T, "massapequa", 8, { lead: `Spread along Merrick Road, Broadway and Hicksville Road, so most of these are a drive from the station.`, more: "Also open in Massapequa:", must: ["All American Hamburger", "Krisch's"] })}`;

    /* 10. by craving */
    const rows = CRAVINGS.map(([say, cs, g]) => {
      const ps = all.filter((p) => cs.includes(p.c)), tally = {};
      ps.forEach((p) => { tally[p.town] = (tally[p.town] || 0) + 1; });
      const [top, k] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || ["", 0];
      const three = best(ps.filter((p) => !/\bthai\b/i.test(p.n)), say.startsWith("Italian") ? 2 : 3), names = (say.startsWith("Italian") ? [lp, ...three.filter((p) => p !== lp)] : three);
      return { n: ps.length, html: `<tr><th scope="row">${g && GUIDES.has(`/food/${g}`) ? `<a href="/food/${g}">${esc(say)}</a>` : esc(say)}</th><td data-label="Open places">${ps.length}${k >= 4 ? `, ${k} in ${esc(top)}` : ""}</td><td data-label="Start with">${names.map((p) => `${esc(p.n)} (${esc(p.town)})`).join(", ")}</td></tr>` };
    }).filter((r) => r.n >= 5).sort((a, b) => b.n - a.n);
    const crave = `
      <h2 data-toc="By craving">If you already know what you want</h2>
      <table class="tbl">
        <thead><tr><th>Craving</th><th>Open places</th><th>Start with</th></tr></thead>
        <tbody>
          ${rows.map((r) => r.html).join("\n          ")}
        </tbody>
      </table>`;

    /* 11. the clock */
    const lateK = (p) => Math.max(...p.till.filter((q) => q !== null));
    const lates = all.filter((p) => !p.chain && !p.h24 && p.h && R.nights(p, 96) >= 3).sort((a, b) => lateK(b) - lateK(a) || R.nights(b, 96) - R.nights(a, 96));
    /* weekday opening: what it posts most often, Monday to Friday (a diner open around the clock on Saturday does not "open at midnight") */
    const dawn = (p) => { const v = p.from.slice(0, 5).filter((q) => q !== null && q >= 12), c = {}; v.forEach((q) => { c[q] = (c[q] || 0) + 1; }); const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return top && top[1] >= 4 ? +top[0] : null; };
    const earlies = all.filter((p) => !p.chain && !p.h24 && p.h && dawn(p) !== null && dawn(p) <= 24).sort((a, b) => dawn(a) - dawn(b));
    const line = (p, t) => `<li>${link(p)}${pill(x, p)} <span class="go">${esc(p.town)}</span><span class="tg">${esc(`${p.st} · ${t}`)}</span></li>`;
    const clock = `
      <h2 data-toc="Late and early">After midnight, and before seven</h2>
      <p>${cap(num(lates.length))} independents post hours to midnight or later on at least three nights a week. The latest:</p>
      <ul class="ss-short">
        ${lates.slice(0, 6).map((p) => line(p, `latest close ${R.clock(lateK(p))}`)).join("\n        ")}
      </ul>
      <p>For a bagel or an egg sandwich on the way to the train, ${num(earlies.length)} are open by 6 AM on weekdays. The first:</p>
      <ul class="ss-short">
        ${earlies.slice(0, 5).map((p) => line(p, `opens ${R.clock(dawn(p))}`)).join("\n        ")}
      </ul>`;

    /* 12. by train */
    const BRANCH = { "oyster-bay": "Oyster Bay", "locust-valley": "Oyster Bay", "glen-head": "Oyster Bay", greenvale: "Oyster Bay", syosset: "Port Jefferson", hicksville: "Port Jefferson and Ronkonkoma", bethpage: "Ronkonkoma", farmingdale: "Ronkonkoma", massapequa: "Babylon", "massapequa-park": "Babylon" };
    const stops = region.areas.filter((a) => a.rail).map((a) => ({ a, k: walk(a.s, 10), near: T[a.s].filter((p) => p.sit && !p.chain && p.w !== null).sort((p, q) => p.w - q.w).slice(0, 2) })).sort((p, q) => q.k - p.k);
    const train = `
      <h2>By train</h2>
      <p>Places to eat within a 10-minute walk of each Long Island Rail Road station, measured along the streets.</p>
      <table class="tbl">
        <thead><tr><th>Station</th><th>10-min walk</th><th>Branch</th><th>Closest tables</th></tr></thead>
        <tbody>
          ${stops.map(({ a, k, near }) => `<tr><th scope="row"><a href="#${a.s}">${esc(a.n)}</a></th><td data-label="10-minute walk">${k}</td><td data-label="Branch">${esc(BRANCH[a.s])}</td><td data-label="Closest tables">${near.map((p) => `${esc(p.n)} (${p.w} min)`).join(", ")}</td></tr>`).join("\n          ")}
        </tbody>
      </table>`;

    /* 13. questions */
    const book = best(V.filter((p) => p.books), 6), h = R.hoursLine(lp.h);
    const water = B.filter(has("Seafood")).filter((p) => !p.chain);
    const qs = [
      ["Is Oyster Bay a village or a town?", `Both. The village is the harbor community in ZIP code 11771. The Town of Oyster Bay is the government around it, which reaches from Long Island Sound to the South Shore and takes in Syosset, Hicksville, Plainview, Bethpage and Massapequa. Glen Cove, next door, is its own city; it is on this page because people here eat there.`],
      ["Which restaurants in Oyster Bay village take reservations?", `${and(book.map((p) => p.n))} all say they do. Call ahead on a weekend.`],
      ["Where can I get seafood near Oyster Bay?", `Bayville is the short answer: ${and(water.slice(0, 5).map((p) => p.n))} are all there, about ${Math.round(T.bayville.reduce((s, p) => s + miles(p, A["oyster-bay"]), 0) / B.length)} miles from the village as the crow flies.`],
      ["Where is La Piazza, and when is it open?", `La Piazza is at ${lp.st} in Plainview, ${lp.zip}. Posted hours are ${h}. The number is ${phone(PROFILES["la-piazza"].phone)}.`],
      [`What is open late around Oyster Bay?`, `${and(lates.slice(0, 4).map((p) => `${p.n} in ${p.town} (to ${R.clock(lateK(p))})`))} post the latest hours. Kitchens often stop before the doors close.`],
    ];
    const faq = `
      <h2 data-toc="Questions">Questions people ask</h2>
      <div class="faq">
        ${qs.map(([q, a]) => `<h3>${esc(q)}</h3>\n        <p>${esc(a)}</p>`).join("\n        ")}
      </div>`;

    /* 14. how we know, and what is next door */
    const c = (f) => count(all, f);
    const ev = `
      <h2 data-toc="How we check">How we know these are open</h2>
      <p>Map listings outlive restaurants, so nothing gets on this page on a map's word alone unless its owner keeps the record. Of the ${fmt(all.length)} places in the ${region.areas.length} towns,
        ${fmt(c((p) => p.ver & 1))} are on a current government health-inspection list, ${fmt(c((p) => p.ver & 4))} have their address or phone number on their own live website, ${fmt(c((p) => p.ver & 2 && !(p.ver & 5)))} are on their brand's own store list and ${fmt(c((p) => !(p.ver & 7)))} are records their owners keep (some more than one). ${fmt(c((p) => p.h))} post their hours, read in December 2026.
        Hours change and kitchens stop before doors close, so call before a long trip.</p>
      <p class="note">Place records: Overture Maps Foundation and All the Places. Walking times and the map: OpenStreetMap data.</p>`;
    /* The closest campuses, venues and cities that have a page here. */
    const mid = { lat: 40.8, lng: -73.52 }, card = (href, t, meta) => `<li class="card"><a href="${href}">${esc(t)}</a><span class="meta">${esc(meta)}</span></li>`;
    const nearest = (rows, href, n) => rows.filter((o) => !isParked(href(o)) && !isNoindexed(href(o))).map((o) => ({ o, d: miles(mid, o) })).sort((p, q) => p.d - q.d).slice(0, n).map(({ o }) => o);
    const camps = nearest(CAMPUSES, (k) => `/campus/${k.s}`, 4).map((k) => card(`/campus/${k.s}`, `Food near ${k.n}`, `Campus · ${k.c}, ${k.r}`));
    const venues = nearest(LIVE_VENUES, (v) => `/near/${v.s}`, 3).map((v) => card(`/near/${v.s}`, `Food near ${(v.short && v.short[0]) || v.n}`, `${VENUE_LABEL[v.k] || "Venue"} · ${v.c}, ${v.r}`));
    const cities = nearest(CITIES, (k) => `/eat/${k.s}`, 2).map((k) => card(`/eat/${k.s}`, `Where to eat in ${k.c}, ${k.r}`, "City guide"));
    const next = `
      <h2>Nearby</h2>
      <ul class="cards">
        ${[...camps, ...venues, ...cities].join("\n        ")}
      </ul>`;

    return {
      x, T, all,
      title: ["Restaurants in Oyster Bay, NY: From the Harbor to Massapequa", "Restaurants in Oyster Bay, NY"],
      desc: [`${fmt(all.length)} open restaurants in and around Oyster Bay, town by town: the harbor village, Bayville seafood, Hicksville, Farmingdale's Main Street, and La Piazza.`,
        `${fmt(all.length)} open restaurants in and around Oyster Bay, town by town: the harbor village, Bayville seafood, Hicksville and Farmingdale.`],
      h1: "Restaurants in Oyster Bay, from the harbor to Massapequa",
      lede: `Oyster Bay is a harbor village on the North Shore and the name of the town around it, which runs all the way to the South Shore. This page covers both, and Glen Cove: ${fmt(all.length)} places confirmed open in ${region.areas.length} towns, listed north to south.`,
      kicker: "Region &middot; Long Island, New York", pick, profile: "la-piazza", css: MAP_CSS,
      sections: [village + norwich, map, bay, north, middle, hick, plain, farm, shore, crave, clock, train, faq, ev, next].join("\n"),
      faq: { "@type": "FAQPage", mainEntity: qs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      about: { "@type": "Place", name: "Oyster Bay, New York", geo: { "@type": "GeoCoordinates", latitude: A["oyster-bay"].lat, longitude: A["oyster-bay"].lng } },
    };
  },
};

/* ---- write ------------------------------------------------------------------------ */
const urls = [];
for (const region of REGIONS) {
  if (isParked(`/eat/${region.s}`)) continue;
  const p = PAGES[region.s](region), url = `${ORIGIN}/eat/${region.s}`, st = region.r.toLowerCase();
  const trail = [{ name: "Savor Scout", url: `${ORIGIN}/` }, { name: "Where to eat", url: `${ORIGIN}/eat/` }, { name: STATES[region.r], url: `${ORIGIN}/eat/${st}` }, { name: `${region.n}, ${region.r}`, url }];
  const title = fitTitle(p.title), desc = p.desc.find((d) => d.length <= 160) || p.desc[p.desc.length - 1];
  const ld = { "@context": "https://schema.org", "@graph": [{
    "@type": "WebPage", name: title, description: desc, url, about: p.about, mainEntity: R.listLd(p.x.shown.slice(0, 40), `Places to eat in and around ${region.n}`),
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail), ...(p.profile ? { mentions: [profileLd(p.profile, p.all)] } : {}),
  }, p.faq] };
  const body = `      ${crumbHtml(trail)}
      <p class="ss-kicker">${p.kicker}</p>
      <h1>${esc(p.h1)}</h1>
      <p class="lede">${esc(p.lede)}</p>${p.pick}${p.profile ? stripHtml(p.profile) : ""}
${p.sections}
      <hr>
      <p><a href="/eat/${st}">All ${esc(STATES[region.r])} cities</a> &middot; <a href="/eat/">All cities</a> &middot; <a href="/food/">Food guides</a> &middot; <a href="/">Savor Scout home</a></p>`;
  fs.writeFileSync(path.join(outDir, `${region.s}.html`), render(shell, { title, desc, url, body, ld: JSON.stringify(ld), who: WHO, profile: p.profile && profileHtml(p.profile, p.all), css: `${LIST_CSS}${p.profile ? PROFILE_CSS : ""}${p.css || ""}` }));
  urls.push({ loc: url, pri: "0.8", freq: "weekly" });
  console.log(`${WHO}: /eat/${region.s}, ${p.all.length} places in ${region.areas.length} towns, ${new Set(p.x.shown).size} listed`);
}
emit("regions", urls);
