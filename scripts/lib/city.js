/* What each kind of city page is for.
 *
 * Until December 2026 a thousand city pages were one page: the fifty closest
 * places to a point on a map, a county restaurant count, a compare box and
 * four stock questions. But the useful thing to know about eating in Hoboken
 * (which stop) is not the useful thing about Surprise, Arizona (which road),
 * Hialeah (what is open at 2 AM) or Dearborn (what it cooks better than
 * anywhere). So a city gets the page its own numbers call for:
 *
 *   late      an unusual share of the city is open to 11 PM or later
 *   special   one kind of food is far more common here than nationally
 *   airport   the city sits beside a hub airport
 *   college   campuses fill it
 *   rail      the food is at the train and subway stops
 *   local     most places are not chains
 *   walk      the centre is walkable, and dense
 *   drive     the centre has little; the food is out on the roads
 *   town      several busy spots, none of them the whole story
 *   small     few enough places to print every one
 *
 * The numbers come from data/city-stats.json (the whole city, not a circle
 * around its middle), the list from data/around.json. As on the other pages,
 * nothing is said that the listings do not hold.
 */
const { esc, isParked, placeCard } = require("./page");
const M = require("./modules");
const R = require("./around");
const { STATS, CITY, LIVE_CITIES, rank, paper, even } = require("./city-ranks");
const { campusesNear, walkWords, miles } = require("./neighbours");
const { TWO_YEAR, COMMUTES } = require("./campus-archetypes");
const { LIVE_VENUES } = require("./venue-counts");
const { W, T, find, once, fmt, num, and, cap, plural, low, vary, tillWords, fromWords, link, away } = M;

/* ---- words ------------------------------------------------------------------ */
const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const compass = (x, y) => COMPASS[Math.round((((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) / 45) % 8];
const mi = (d) => { const k = d < 10 ? Math.round(d * 10) / 10 : Math.round(d); return `${k} ${k === 1 ? "mile" : "miles"}`; };
function off(x, y, dt) {
  const d = Math.hypot(x, y);
  return d < 0.35 ? (dt ? "downtown" : "in the middle of town") : `${mi(d)} ${compass(x, y)} of the center`;
}
const pct = (a, b) => Math.round((100 * a) / Math.max(1, b));
const share = (x) => pct(x.C.ind, x.C.n);
/* The same share over the places every city can be counted by, the only one to hold against another city's. */
const fair = (x) => pct(even(x.C).ind, even(x.C).n);
const streetsOf = (k) => k[0].join(" and ");
const cells = (x, xs) => (xs || []).map((c) => R.loose(c, x.city)).filter((p) => !p.bad);
const specialties = (C) => ((C && C.hi) || []).filter((k) => !LEAD_NOT.test(k[0]));
/* When a place shuts on its latest nights and opens on its usual mornings, to put a list in that order. */
const till = (p) => (p.h24 ? 999 : p.till ? Math.max(0, ...p.till.filter((q) => q !== null)) : 0);
const from = (p) => { const q = p.from ? p.from.slice(0, 5).filter((v) => v !== null).sort((a, b) => a - b) : []; return q.length ? q[q.length >> 1] : 99; };
const latest = (x) => cells(x, x.C.lt).filter((p) => p.h).sort((a, b) => till(b) - till(a));
const earliest = (x) => cells(x, x.C.el).filter((p) => p.h && (p.h24 || from(p) >= 14)).sort((a, b) => from(a) - from(b));   // "opens 2 AM" is a slip
/* "drive-thrus": the plural of a kind of place, for "mostly pizza places and bakeries". */
const KINDS = { Pizza: "pizza places", "Bar & grill": "bar and grills", Bakery: "bakeries", Sandwiches: "sandwich shops", Burgers: "burger places", Diner: "diners", Deli: "delis", Steakhouse: "steakhouses", Tacos: "taquerias",
  Seafood: "seafood places", "Breakfast & brunch": "breakfast places", Dessert: "dessert shops", "Ice cream": "ice cream shops", Donuts: "donut shops", Bagels: "bagel shops", Chicken: "chicken places", Gastropub: "gastropubs",
  Barbecue: "barbecue places", Sushi: "sushi places", Buffet: "buffets", Wings: "wing places", "Hot dogs": "hot dog stands", "Health food": "health-food places", Salad: "salad places", Coffee: "coffee shops", Cheesesteak: "cheesesteak shops",
  "Food truck": "food trucks", "Juice bar": "juice bars", Tapas: "tapas bars", "Dim sum": "dim sum houses", Fondue: "fondue places", Smoothies: "smoothie shops", "Bubble tea": "bubble tea shops",
  "Frozen yogurt": "frozen yogurt shops", Tea: "tea rooms", Crepes: "crepe places", Poke: "poke places", Kebabs: "kebab places", Gelato: "gelato shops", Chocolate: "chocolate shops", Noodles: "noodle shops", Ramen: "ramen shops", Halal: "halal places",
  Cafeteria: "cafeterias", "Shaved ice": "shaved ice stands", Cupcakes: "cupcake shops", Soup: "soup places", "Fish & chips": "fish and chips places", Pancakes: "pancake houses", Bistro: "bistros", Brasserie: "brasseries", Empanada: "empanada places",
  Dumpling: "dumpling places", "Açaí bowls": "açaí places", Pies: "pie shops", Macarons: "macaron shops", Waffles: "waffle places", Falafel: "falafel places", "Hot pot": "hot pot places", "Cajun & Creole": "Cajun and Creole restaurants" };
/* "Lebanese food", "barbecue", "steak": a kind as something to eat. */
const FOOD = { "Bar & grill": "bar and grills", Diner: "diners", Buffet: "buffets", Gastropub: "gastropubs", "Food truck": "food trucks", "Food court": "food courts", "Health food": "health food", "Fast food": "fast food", "Juice bar": "juice bars", Steakhouse: "steak", Bakery: "bakeries", Tacos: "tacos", Donuts: "donuts", Bagels: "bagels", Burgers: "burgers", Sandwiches: "sandwiches", Wings: "wings", "Hot dogs": "hot dogs", "Breakfast & brunch": "breakfast and brunch", "Cajun & Creole": "Cajun and Creole food", Deli: "delis", Pancakes: "pancakes",
  Cheesesteak: "cheesesteaks", Empanada: "empanadas", Dumpling: "dumplings", Salad: "salads", "Fish & chips": "fish and chips", Halal: "halal food", Cafeteria: "cafeterias", Bistro: "bistros", Brasserie: "brasseries" };
const foodName = (l) => FOOD[l] || (/^(Pizza|Seafood|Barbecue|Sushi|Ramen|Ice cream|Dessert|Chicken|Soul food|Comfort food|Poke|Dim sum|Tapas|Hot pot|Shaved ice|Coffee|Frozen yogurt|Gelato|Bubble tea|Smoothies|Tea|Chocolate|Noodles|Crepes|Cupcakes|Soup|Fondue|Kebabs|Açaí bowls|Pies|Macarons|Waffles|Falafel)$/i.test(l) ? low(l) : `${low(l)} food`);
/* Not a specialty, however many a city has. */
const LEAD_NOT = /^(American|Fast food|Coffee|Bar & grill|Diner|Buffet|Gastropub|Health food|Food truck|Catering|Food court)$/;
const kindsOf = (l) => KINDS[l] || `${low(l)} ${/food$/i.test(l) ? "places" : "restaurants"}`;

/* One line of a list for the whole city: where it is in town, since the reader is not at the centre. */
function line(p, t) {
  return `<li>${link(p)}${p.c ? `, ${esc(low(p.c))}` : ""}<br><span class="addr">${esc(p.st)}${p.x !== undefined ? `, ${esc(off(p.x, p.y, p.dt))}` : ""}</span>${t ? `<br><span class="hrs">${esc(t)}</span>` : ""}</li>`;
}
const section = (h, intro, inner) => `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${inner}`;
const ul = (lis) => `
      <ul class="spots">
        ${lis.join("\n        ")}
      </ul>`;

/* ---- the micro-map ----------------------------------------------------------- */
/* Every confirmed place in the city, drawn as squares: the brighter, the more
   places on those blocks. The busiest spots are numbered to match the list. */
const LEVELS = [[1, 1], [2, 3], [4, 8], [9, 9999]];
function gridMap(x, spots) {
  const g = x.C.grid;
  if (!g) return "";
  /* Miles from the centre, in the map's 400 units; squares are drawn at a tenth of that to keep the paths short. */
  const xy = (mx, my) => [((mx - g.cx + g.half) / (2 * g.half)) * 400, ((g.cy + g.half - my) / (2 * g.half)) * 400];
  const inside = ([a, b]) => a > 8 && a < 392 && b > 8 && b < 392;
  const cs = g.c.split(" ").map((s) => s.split(".").map(Number));
  const used = LEVELS.map(([lo, hi]) => cs.filter((c) => c[2] >= lo && c[2] <= hi));
  const paths = used.map((q, i) => (q.length ? `<path class="g${i + 1}" d="${q.map(([a, b]) => `M${a} ${b}h.9v.9h-.9z`).join("")}"/>` : "")).join("");
  const r = Math.round;
  const marks = spots.map((k, i) => { const p = xy(k[5], k[6]); return inside(p) ? `<circle class="gn" cx="${r(p[0])}" cy="${r(p[1])}" r="12"/><text class="gt" x="${r(p[0])}" y="${r(p[1] + 5.5)}">${i + 1}</text>` : ""; }).join("");
  const c = xy(0, 0), unit = g.half > 9 ? 5 : g.half > 4 ? 2 : g.half > 1.4 ? 1 : 0.5, bar = (unit / (2 * g.half)) * 400;
  const key = LEVELS.map(([lo, hi], i) => (used[i].length ? `<span class="q q${i + 1}"></span>${lo === hi ? lo : hi > 99 ? `${lo} or more` : `${lo}–${hi}`}` : "")).filter(Boolean).join(", ");
  const at = x.city.at ? `, around ${x.city.at.join(" and ")}` : "";
  return `
      <figure class="map gm">
        <svg viewBox="0 0 400 424" role="img" aria-labelledby="gm-t gm-d" xmlns="http://www.w3.org/2000/svg">
          <title id="gm-t">${esc(`Where the places to eat are in ${x.name}`)}</title>
          <desc id="gm-d">${esc(`${fmt(x.C.n)} places drawn as squares, brighter where there are more.${spots.length ? ` Busiest: ${spots.map((k, i) => `${i + 1}, ${streetsOf(k)}`).join("; ")}.` : ""}`)}</desc>
          <g transform="scale(10)">${paths}</g>${inside(c) ? `<path class="gc" d="M${r(c[0])} ${r(c[1]) - 8}l8 8l-8 8l-8 -8z"/>` : ""}${marks}<path class="gb" d="M${r(392 - bar)} 413h${r(bar)}"/><text class="gl" x="${r(384 - bar)}" y="418">${unit === 0.5 ? "½" : unit} ${unit > 1 ? "miles" : "mile"}</text><text class="gl gl--n" x="6" y="418">N ↑</text>
        </svg>
        <figcaption>Confirmed places to eat in each square of ${esc(x.name)}: ${key}.${inside(c) ? ` The white diamond is ${x.city.by === "cluster" ? `where we measure from${esc(at)}: more of ${esc(x.name)}'s own restaurants are there than in the middle of its map` : `the center${esc(at)}`}.` : ""}${spots.length ? " Numbers match the list below." : ""}</figcaption>
      </figure>`;
}

/* ---- sections for the whole city --------------------------------------------- */
/* The spots where the food gathers, with the map. `by` puts the late or the independent ones first. */
function pockets(x, { h, intro, n = 5, by, map = true }) {
  let ks = x.C.pk || [];
  if (ks.length < 2) return "";
  if (by === "late") ks = ks.slice().sort((a, b) => b[3] - a[3]);
  if (by === "ind") ks = ks.slice().sort((a, b) => b[2] - a[2]);
  ks = ks.slice(0, n);
  const one = (k, i) => {
    const [st, count, ind, late, kinds, , , ex] = k;
    const bits = [ind === count ? "None is a chain" : ind ? `${cap(num(ind))} ${plural(ind, "is", "are")} not part of a chain` : "All are chains"];
    if (late >= 2) bits.push(`${num(late)} post hours to 11 PM or later most nights`);
    const ps = cells(x, ex).filter((p) => by !== "ind" || !p.chain);
    return `
      <h3>${i + 1}. ${esc(st.join(" and "))} <span class="band">${count} places, ${esc(off(k[5], k[6], R.DOWNTOWN.has(x.city.s)))}</span></h3>
      <p>${esc(bits.join(", and "))}.${kinds.length ? ` Most of all: ${esc(and(kinds.map(kindsOf)))}.` : ""}</p>${ps.length ? ul(ps.map((p) => line({ ...p, x: undefined }, p.h ? R.hoursLine(p.h) : ""))) : ""}`;
  };
  return section(h, intro, `${map ? gridMap(x, ks) : ""}${ks.map(one).join("")}`);
}
function cityList(x, { h, intro, from: key, when, need = 3, n = 8, w }) {
  const ps = (key === "lt" ? latest(x) : key === "el" ? earliest(x) : cells(x, x.C[key])).filter((p) => !w || w(p)).slice(0, n);
  if (ps.length < need) return "";
  return section(h, typeof intro === "function" ? intro(x, ps) : intro, ul(ps.map((p) => line(p, when === "late" ? cap(tillWords(p).replace(/^to /, "open to ")) : when === "early" ? cap(fromWords(p)) : p.h ? R.hoursLine(p.h) : ""))));
}
/* The foods this city has far more of than the country does. */
function special(x, { h, intro }) {
  const got = (x.C.sp || []).filter(([, cs]) => cs.length >= 2);
  if (!got.length) return "";
  const hi = new Map(x.C.hi.map((k) => [k[0], k]));
  return section(h, intro, got.map(([l, cs]) => {
    const [, n, times, guide] = hi.get(l) || [l, cs.length, 0, ""];
    const href = guide ? (guide.startsWith("diet:") ? `/diet/${guide.slice(5)}` : `/food/${guide}`) : "";
    return `
      <h3>${href && x.guides.has(href) ? `<a href="${href}">${esc(l)}</a>` : esc(l)} <span class="band">${n} places, ${times >= 10 ? Math.round(times) : times} times the national share</span></h3>${ul(cells(x, cs).map((p) => line(p, p.h ? R.hoursLine(p.h) : "")))}`;
  }).join(""));
}
/* The rail and subway stops with food at the top of the stairs. */
function stops(x, { h, intro, n = 8 }) {
  const ks = (x.C.rl || []).slice(0, n);
  if (ks.length < 2) return "";
  return section(h, intro, ks.map(([name, net, count, ind, late, kinds, ex]) => `
      <h3>${esc(name)} <span class="band">${net ? `${esc(net)}, ` : ""}${count} places within a quarter mile</span></h3>
      <p>${esc(`${ind === count ? "None is a chain" : `${cap(num(ind))} ${plural(ind, "is", "are")} not part of a chain`}${late >= 2 ? `, ${num(late)} post hours to 11 PM or later most nights` : ""}.${kinds.length ? ` Mostly ${and(kinds.map(kindsOf))}.` : ""}`)}</p>${ex.length ? ul(cells(x, ex).map((p) => line({ ...p, x: undefined }, p.h ? R.hoursLine(p.h) : ""))) : ""}`).join(""));
}
/* The campuses in and around town, each with what is a walk from it. */
function campuses(x, { h, intro, n = 6 }) {
  const cs = campusesNear(x.city, n, 9);
  if (!cs.length) return "";
  const rows = cs.map(({ c, d }) => {
    const A = R.aroundFor(`campus/${c.s}`);
    if (!A) return "";
    const X = { slug: `campus/${c.s}`, A, L: A.list, car: A.car };
    const late = find(X, { w: W.any, t: T.late(92), n: 1 })[0], sit = find(X, { w: W.sit, near: true, local: true, n: 1 })[0];
    const say = [sit ? `Nearest table: ${sit.n}, ${away(sit, A.car)}.` : "", late && late !== sit ? `Open late: ${late.n}, ${tillWords(late)}.` : ""].filter(Boolean).join(" ");
    return `<li><a href="/campus/${c.s}"><strong>${esc(c.n.replace(/-Main Campus$/, ""))}</strong></a> <span class="go">${esc(walkWords(c.s))}</span><br><span class="addr">${esc(d < 0.5 ? "in the middle of town" : `${mi(d)} from the center${c.c !== x.name ? `, in ${c.c}` : ""}`)}</span>${say ? `<br><span class="hrs">${esc(say)}</span>` : ""}</li>`;
  }).filter(Boolean);
  return rows.length ? section(h, intro, ul(rows)) : "";
}
/* The hub airport next door, timed from its terminals. */
function airport(x, { h }) {
  const v = x.air;
  if (!v) return "";
  const A = R.aroundFor(`near/${v.s}`);
  if (!A) return "";
  const X = { slug: v.s, A, L: A.list, car: true };
  const ps = once(find(X, { w: W.sit, t: T.known, near: true, local: true, min: 3 })).slice(0, 5);
  const nm = (v.short && v.short[0]) || v.n;
  return section(h, `${esc(nm)} is ${mi(miles(x.city, v))} from the center of ${esc(x.name)}. From the terminals, ${fmt(A.d[0])} open places are within a 5-minute drive and ${fmt(A.d[1])} within 10, without traffic. The closest you can sit down in:`,
    `${ul(ps.map((p) => M.row({ ...x, town: x.name, car: true }, p)))}
      <p><a href="/near/${v.s}">Everything timed from the ${esc(v.code || "airport")} terminals &rarr;</a></p>`);
}
/* The neighbouring cities, each with the one thing that sets it apart. */
const nextTowns = (x, n = 5) => LIVE_CITIES.filter((c) => c.s !== x.city.s && Math.abs(c.lat - x.city.lat) < 1.5 && STATS[c.s]).map((c) => ({ c, d: miles(x.city, c) })).sort((a, b) => a.d - b.d).slice(0, n);
function towns(x, { h, intro, n = 5 }) {
  const near = nextTowns(x, n);
  if (!near.length) return "";
  const why = (c) => {
    const C = STATS[c.s], hi = specialties(C)[0];
    if (hi && hi[1] >= 6 && hi[2] >= 2.5) return `strong on ${foodName(hi[0])}`;
    if (C.hrs >= 40 && C.late / C.hrs >= 0.45) return `${pct(C.late, C.hrs)}% of posted hours run to 11 PM or later`;
    if (C.pk.length) return `most of it around ${C.pk[0][0][0]}`;
    return "";
  };
  return section(h, intro, `
      <ul class="cards">
        ${near.map(({ c, d }) => placeCard(`/eat/${c.s}`, `${c.c}, ${c.r}`, `${mi(Math.max(1, Math.round(d)))} · ${fmt(STATS[c.s].n)} open places · ${pct(STATS[c.s].ind, STATS[c.s].n)}% independent${why(c) ? ` · ${why(c)}` : ""}`, "Restaurants in")).concat(require("./neighbours").regionCards(x.city, 10)).join("\n        ")}
      </ul>`);
}
/* Suburbs with too few confirmed places for a page of their own, folded into this one. */
function folded(x) {
  return (x.folded || []).map((c) => {
    const C = STATS[c.s] || { lo: [], lt: [], el: [], n: 0 }, seen = new Set();
    const ps = [...C.lo, ...C.lt, ...C.el].filter((k) => !seen.has(k[0]) && seen.add(k[0])).slice(0, 7).map((k) => R.loose(k, c)).filter((p) => !p.bad);
    const d = miles(x.city, c);
    return section(`In ${c.c} too`, `${esc(c.c)} is ${mi(d)} ${compass((c.lng - x.city.lng) * Math.cos((c.lat * Math.PI) / 180), c.lat - x.city.lat)} of ${esc(x.name)}. We can confirm ${num(C.n)} places open there, too few for a page of its own, so they are here${ps.length ? ":" : "."}`,
      ps.length ? ul(ps.map((p) => line({ ...p, x: undefined }, p.h ? R.hoursLine(p.h) : ""))) : "");
  }).join("");
}
/* The city in numbers, against the typical one. Each row only where there are enough places to mean something. */
const nth = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return fmt(n) + (s[(v - 20) % 10] || s[v] || s[0]); };
function numbers(x, { h }) {
  const s = x.city.s, C = x.C, rows = [];
  const add = (label, k, show, href) => { const r = rank(k, s); if (r) rows.push([href && !isParked(href) ? `<a href="${href}">${label}</a>` : label, show(r.v), show(r.median), `${nth(r.rank)} of ${fmt(r.of)}`]); };
  const p = (v) => `${Math.round(v * 100)}%`;
  add("Not part of a chain", "ind", p, "/rankings/most-independent-cities");
  add("Cuisine diversity index", "div", (v) => v.toFixed(1), "/rankings/most-diverse-food-cities");
  add("Late places in its busiest late-night spot", "late", (v) => fmt(v), "/rankings/late-night-cities");
  add("Posted hours that run to 11 PM or later", "lateShare", p);
  add("Open on Sundays", "sun", p);
  add("Most places within a third of a mile", "pocket", (v) => fmt(v), "/rankings/densest-restaurant-blocks");
  if (rows.length < 2) return "";
  const d = x.D;
  return section(h, `Counted over the ${fmt(C.n)} places in ${esc(x.name)} we can confirm are open${C.hrs ? `; hours are posted for ${fmt(C.hrs)} of them` : ""}.`, `
      <table class="tbl vf-tbl">
        <thead><tr><th></th><th>${esc(x.name)}</th><th>Typical city</th><th>Rank</th></tr></thead>
        <tbody>
${rows.map(([a, b, c, e]) => `          <tr><th scope="row">${a}</th><td data-label="${esc(x.name)}">${b}</td><td data-label="Typical city">${c}</td><td data-label="Rank">${e}</td></tr>`).join("\n")}
        </tbody>
      </table>
      <p class="note">${rank("div", s) ? "The diversity index is how many equally common cuisines would give the same mix: a city of nothing but pizza and burgers scores 2. " : ""}${d && d.per10k ? `For scale, the Census counts ${d.per10k} food businesses per 10,000 people in ${esc(d.county)} (${x.natl.year}); the national median is ${x.natl.per10k}. ` : ""}${paper(C) >= 0.03 ? `To keep the comparison fair, shares and ranks here leave out places we know only from a health inspection, which few cities publish.` : ""}</p>`.replace(/\s*<p class="note"><\/p>/, ""));
}
/* The hand-written part, for the fifty biggest cities (data/metros.js). */
function written(x) {
  const m = x.metro;
  if (!m) return "";
  return `
      <h2>What to know about eating in ${esc(x.name)}</h2>
${m.identity.map((t) => `      <p>${esc(t)}</p>`).join("\n")}
      <h3>What to order</h3>
      <ul>
${m.dishes.map(([n, t]) => `        <li><strong>${esc(n)}</strong>: ${esc(t.charAt(0).toLowerCase() === t.charAt(0) ? t : t)}</li>`).join("\n")}
      </ul>
      <h3>Which neighborhoods</h3>
      <ul>
${m.areas.map(([n, t]) => `        <li><strong>${esc(n)}</strong>: ${esc(t)}</li>`).join("\n")}
      </ul>
      <p class="note">Written from the city's food history, not from meals we ate there. Before you order: ${m.foods.map((f) => `<a href="/food/${f}">${esc(x.dishName.get(f))}</a>`).join(", ")}.</p>`;
}
Object.assign(M.MODS, { pockets, cityList, special, stops, campuses, airport, towns, folded, numbers, written });

/* ---- answers ------------------------------------------------------------------- */
const pk = (x) => x.C.pk || [];
const nm = (p, t) => `${p.n} (${[p.c ? low(p.c) : "", p.st, t].filter(Boolean).join(", ")})`;
/* A campus is the city's own by its address, or because it is next door in a place with no page of its own: Stanford, University Park. */
const NAMED = new Set(LIVE_CITIES.map((c) => `${c.c}|${c.r}`));
const inTown = (city, o) => o.c.c === city.c || (o.d <= 1.7 && o.c.sz >= 4 && !NAMED.has(`${o.c.c}|${o.c.r}`));
const campusRank = (x) => campusesNear(x.city, 6, 9).map((o) => ({ ...o, own: inTown(x.city, o), A: R.AROUND.pages[`campus/${o.c.s}`] })).filter((o) => o.A).sort((a, b) => b.own - a.own || b.A.w[1] - a.A.w[1]);
const campusName = (o) => o.c.n.replace(/-Main Campus$/, "");
const theCampus = (o) => campusName(o).replace(/^(?=(University|College|Community College|School|Institute) of )/, "the ");   // inside a sentence
const Q = {
  part: (x) => (pk(x).length ? `The blocks around ${streetsOf(pk(x)[0])}: ${pk(x)[0][1]} open places within a third of a mile, ${off(pk(x)[0][5], pk(x)[0][6], R.DOWNTOWN.has(x.city.s))}.${pk(x)[1] ? ` Next is ${streetsOf(pk(x)[1])}, with ${pk(x)[1][1]}.` : ""}` : null),
  chains: (x) => { const s = share(x), r = rank("ind", x.city.s), typical = r && `against ${Math.round(r.median * 100)}% in the typical city. That ranks ${nth(r.rank)} of ${fmt(r.of)} cities`;
    return `${s >= 62 ? "No" : s <= 45 ? "Mostly, yes" : "About half and half"}: ${s}% of the ${fmt(x.C.n)} places we can confirm are independent${!r ? "" : fair(x) === s ? `, ${typical}` : `. Leave out the ones we know only from a health inspection, which few cities publish, and it is ${fair(x)}%, ${typical}`}.`; },
  late: (x) => { const ps = latest(x).slice(0, 3); return ps.length ? `${x.C.late >= 2 ? `${cap(num(x.C.late))} places post hours to 11 PM or later at least four nights a week. ` : ""}Among the latest: ${and(ps.map((p) => nm(p, tillWords(p))))}. Kitchens can stop earlier than the door.` : null; },
  h24: (x) => { const ps = cells(x, x.C.rd).slice(0, 3); return x.C.h24 ? `${cap(num(x.C.h24))} ${plural(x.C.h24, "place posts", "places post")} 24-hour service${ps.length ? `, ${ps.length === x.C.h24 ? "" : "including "}${and(ps.map((p) => nm(p)))}` : ""}.` : `None of the ${fmt(x.C.hrs)} places that post their hours says it is open around the clock.`; },
  early: (x) => { const ps = earliest(x).slice(0, 3); return ps.length ? `${x.C.early >= 2 ? `${cap(num(x.C.early))} places open by 7 AM on at least five mornings. ` : ""}${ps.length > 1 ? "Among the earliest" : "The earliest"}: ${and(ps.map((p) => nm(p, fromWords(p))))}.` : null; },
  sunday: (x) => (x.C.sunk >= 15 ? `${x.C.sun === x.C.sunk ? "All" : `${pct(x.C.sun, x.C.sunk)}% of`} the ${fmt(x.C.sunk)} places that post Sunday hours are open.${x.C.sunk - x.C.sun >= 5 ? ` The other ${fmt(x.C.sunk - x.C.sun)} are shut, so check before a Sunday trip.` : ""}` : null),
  known: (x) => { const hs = (x.C.hi || []).slice(0, 3); return hs.length ? `Going by what there is more of than elsewhere: ${and(hs.map(([l, n, t]) => `${foodName(l)} (${n} places, ${t >= 10 ? Math.round(t) : t} times the national share)`))}.` : null; },
  common: (x) => { const c = x.C.cu.filter((k) => k[0] !== "Coffee").slice(0, 4); return c.length >= 3 ? `By number of places: ${and(c.map(([l, n]) => `${low(l)} (${fmt(n)})`))}.` : null; },
  walk: (x, q) => (x.A.w[3] ? M.ANS.walk(x, q) : `Not from the center: nothing we could confirm is within a 20-minute walk of it.${pk(x).length ? ` The food starts around ${streetsOf(pk(x)[0])}, ${off(pk(x)[0][5], pk(x)[0][6], R.DOWNTOWN.has(x.city.s))}.` : ""}`),
  stop: (x) => { const s = x.C.rl; return s && s.length ? `${s[0][0]}${s[0][1] ? ` (${s[0][1]})` : ""}, with ${s[0][2]} open places within a quarter mile.${s[1] ? ` Then ${and(s.slice(1, 3).map((k) => `${k[0]} with ${k[2]}`))}.` : ""}` : null; },
  campus: (x) => { const cs = campusRank(x), a = cs[0], b = cs[1];
    if (!b || !a.A.w[1]) return null;
    const first = (n) => `${n}, with ${num(a.A.w[1])} open ${plural(a.A.w[1], "place", "places")} within a 10-minute walk`;
    return b.own === a.own ? `${first(campusName(a))}, ahead of ${theCampus(b)} with ${num(b.A.w[1])}.` : `In town, ${first(theCampus(a))}. ${cap(theCampus(b))}, ${mi(b.d)} from the center in ${b.c.c}, has ${num(b.A.w[1])}.`; },
  air: (x) => { const v = x.air, A = v && R.AROUND.pages[`near/${v.s}`]; return A ? `${cap(num(A.d[0]))} ${plural(A.d[0], "place is", "places are")} within a 5-minute drive of the ${v.code} terminals and ${fmt(A.d[1])} within 10, without traffic.` : null; },
  diverse: (x) => { const r = rank("div", x.city.s); return r ? `It scores ${r.v.toFixed(1)} on our diversity index, ${nth(r.rank)} of ${fmt(r.of)} cities: the mix you would get from about ${Math.round(r.v)} equally common cuisines. The typical city scores ${r.median.toFixed(1)}.` : null; },
  table: (x, q = "") => { const all = cells(x, x.C.lo).filter((p) => p.sit), ps = (/parents/.test(q) ? [...all.filter((p) => p.nice), ...all.filter((p) => !p.nice)] : all).slice(0, 3); return ps.length ? `${and(ps.map((p) => nm(p)))} are independent, sit-down and post their hours.` : null; },
};

/* ---- which page a city gets ------------------------------------------------------ */
const HUB_AIR = new Set(["ATL", "DFW", "DEN", "ORD", "LAX", "CLT", "LAS", "PHX", "MCO", "SEA", "MIA", "IAH", "JFK", "EWR", "SFO", "MSP", "BOS", "DTW", "FLL", "PHL", "LGA", "BWI", "SLC", "SAN", "IAD", "TPA", "MDW", "STL", "OAK", "SJC", "HOU", "MSY", "CVG", "PIT", "CLE", "IND", "MKE", "BDL", "ONT", "SNA", "BUR", "RDU"]);
const HUBS = LIVE_VENUES.filter((v) => v.k === "airport" && HUB_AIR.has(v.code));
const airportFor = (c) => HUBS.map((v) => ({ v, d: miles(c, v) })).filter((o) => o.d <= 7.5).sort((a, b) => a.d - b.d).map((o) => o.v)[0] || null;
/* Over 130,000 people a city is seldom about its campus, and in these smaller ones a visitor comes for the beach, the trail or
   the main street instead. Read by hand, Dec 28, 2026. */
const COLLEGE_CITY = new Set("madison-wi lincoln-ne lubbock-tx baton-rouge-la tallahassee-fl tempe-az providence-ri eugene-or fort-collins-co syracuse-ny columbia-sc new-haven-ct".split(" "));
const NOT_COLLEGE = new Set(`santa-barbara-ca santa-cruz-ca wilmington-nc st-george-ut boca-raton-fl burlington-vt hoboken-nj coral-gables-fl newton-ma richardson-tx bellevue-ne
  romeoville-il clifton-nj hackensack-nj west-haven-ct oak-park-il waltham-ma medford-ma salem-ma macon-ga lakeland-fl beaumont-tx manchester-nh irvine-ca rochester-hills-mi`.split(/\s+/));
function kindOfCity(c, C, A) {
  if (!C || C.n < 45) return "small";
  const hi = specialties(C)[0], lateShare = C.hrs >= 40 ? C.late / C.hrs : 0;
  if (hi && hi[1] >= 9 && hi[2] >= 3.5 && hi[1] / C.n >= 0.045) return "special";
  if (lateShare >= 0.45 && C.mid >= 8) return "late";
  /* A college town has a campus people live on, in town, and enough students to notice. */
  const cs = campusesNear(c, 12, 9).filter((o) => o.c.sz >= 2 && inTown(c, o) && !TWO_YEAR(o.c) && !COMMUTES.test(o.c.s)), weight = cs.reduce((a, o) => a + [0, 1, 3, 7, 15, 30][o.c.sz], 0) * 1000;
  if ((c.p < 130000 ? !NOT_COLLEGE.has(c.s) : COLLEGE_CITY.has(c.s)) && weight / c.p >= 0.12 && cs.some((o) => o.c.sz >= 3)) return "college";
  /* An airport town is a small one with the terminals next door, not every suburb a runway can be heard from. */
  const air = airportFor(c);
  if (air && c.p < 120000 && miles(c, air) <= 3.6) return "airport";
  if ((C.rl || []).length >= 3 && C.rl.slice(0, 3).reduce((a, k) => a + k[2], 0) >= 36) return "rail";
  if (C.ind / C.n >= 0.68) return "local";
  if (A && A.w[1] >= 24) return "walk";
  if (A && A.w[1] <= 6) return "drive";
  return "town";
}

/* The same two facts as whole sentences, for the top of a page. */
const line1 = {
  stop: (x) => { const s = x.C.rl; if (s[1] && s[1][2] === s[0][2]) return `${s[0][0]} and ${s[1][0]} tie for the most, each with ${s[0][2]} open places within a quarter mile.`; return `${s[0][0]}${s[0][1] ? ` (${s[0][1]})` : ""} has the most, ${s[0][2]} open places within a quarter mile${s[1] ? `, then ${s[1][0]} with ${s[1][2]}` : ""}.`; },
  campus: (x) => { const all = campusRank(x), cs = all.filter((o) => o.own === all[0].own); return cs.length ? cs[0].A.w[1] ? `${cap(num(cs[0].A.w[1]))} open ${plural(cs[0].A.w[1], "place is", "places are")} a 10-minute walk or less from ${theCampus(cs[0])}${cs[1] ? `; at ${theCampus(cs[1])} it is ${num(cs[1].A.w[1])}` : ""}.` : `Around ${theCampus(cs[0])} the food is a drive, not a walk.` : ""; },
};
module.exports = { STATS, CITY, LIVE_CITIES, nextTowns, line, Q, line1, foodName, specialties, LEAD_NOT, kindOfCity, airportFor, off, mi, pct, share, fair, inTown, kindsOf, streetsOf, cells, nth, compass, miles };
