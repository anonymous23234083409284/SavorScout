/* Which searches a page answers, and where on the page it says so.
 *
 * Few people look for "restaurants near Fenway Park" and stop there. They want a bar, a food, breakfast, "open late", "walking
 * distance", something on campus, or they add the town. data/searches.json holds how often, for each kind of page, read from what
 * Google and Bing suggest when someone types the name of one of 266 of our places (scripts/places/README.md, "What people search for").
 *
 * A page answers such a search only where its own places do. For each thing people ask for, the worth of a section is
 *
 *     how often this kind of page is asked for it
 *   x how well this page's own places answer it (none: worth nothing, and no section)
 *   x how much more of it there is here than around the typical page of its kind
 *   x how much of it the page has not said yet
 *   - what it would only repeat of the lists already there
 *
 * and sections are added one at a time, the worthiest first, until the next one is worth too little or the page has enough
 * (choose() below). So two stadium pages do not get the same sections, and no page gets one it cannot fill. Headings then say in
 * plain words what is under them; the line the section used to open with follows, as its first words.
 *
 * The rules of the other files hold here too: nothing is claimed that the listings do not carry. Nobody lists private rooms,
 * holiday hours or prices for most places, so the copy says to call.
 */
const { esc, fitTitle } = require("./page");
const M = require("./modules");
const R = require("./around");
const NOW = require("./now");
const { idOf, moreHtml } = require("./answers");
const SAID = require("./says");
const { LIVE_VENUES } = require("./venue-counts");
const { STATS } = require("./city-ranks");
const BARS = require("./bars");
const BEST = require("./best");
const { W, T, find, once, fmt, num, and, cap, plural, low, vary, tillWords, fromWords, link, away, atLeast } = M;

const { kinds: SEARCHES, fits: FITS } = require("../data/searches.json");
const FOODS = require("../data/needs.json").food;
const LABEL = new Map(Object.entries(FOODS).flatMap(([k, ls]) => ls.map((l) => [l, k])));

/* ---- how often a kind of page is asked for something ------------------------------ */
const kindOf = (x) => (x.city ? "city" : x.c ? "campus" : x.v.k);
const family = (x) => (x.city ? "city" : x.c ? "campus" : "venue");
/* In per cent of the searches that name the place; a trickle for what nobody was seen asking, so that a page with a street of
   ramen shops still says so. */
const asked = (x, k) => { const d = SEARCHES[kindOf(x)] || SEARCHES[family(x)]; return Math.max(0.08, d[k] || 0); };

/* ---- what is usual around a page of its kind --------------------------------------- */
const middle = (v) => { const s = v.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const VKIND = new Map(LIVE_VENUES.map((v) => [`near/${v.s}`, v.k]));
const USUAL = {};
function note(k, n, nd, late, hrs) {
  const u = USUAL[k] = USUAL[k] || { pages: 0, late: [], food: {} };
  u.pages++;
  if (hrs >= 10) u.late.push(late / hrs);
  for (const f in FOODS) (u.food[f] = u.food[f] || []).push(((nd && nd[f]) || [0])[0] / n);
}
for (const [key, A] of Object.entries(R.AROUND.pages)) {
  const k = key.startsWith("campus/") ? "campus" : VKIND.get(key);
  if (k && A.n >= 8) for (const pool of k === "campus" ? [k] : [k, "venue"]) note(pool, A.n, A.nd, A.late, A.hrs);
}
for (const C of Object.values(STATS)) if (C.n >= 30) note("city", C.n, C.nd, C.late, C.hrs);
/* The usual number of bars to a hundred places. */
const BAR_SHARE = {};
for (const [key, b] of Object.entries(BARS.BARS.pages)) { const A = R.AROUND.pages[key], k = key.startsWith("campus/") ? "campus" : VKIND.get(key); if (k && A && A.n >= 8) for (const pool of k === "campus" ? [k] : [k, "venue"]) (BAR_SHARE[pool] = BAR_SHARE[pool] || []).push(BARS.total(b.n) / A.n); }
for (const [s, b] of Object.entries(BARS.BARS.cities)) if (STATS[s] && STATS[s].n >= 30) (BAR_SHARE.city = BAR_SHARE.city || []).push(BARS.total(b) / STATS[s].n);
for (const u of Object.values(USUAL)) { u.lateMid = middle(u.late); u.foodMean = Object.fromEntries(Object.entries(u.food).map(([f, v]) => [f, mean(v)])); }
const usual = (x) => { const u = USUAL[kindOf(x)]; return u && u.pages >= 15 ? u : USUAL[family(x)]; };
/* "stadium", "campus", "zoo": the kind of page, as its neighbours would be called. */
const ONE = { airport: "airport", stadium: "stadium", ballpark: "ballpark", hospital: "hospital", kids: "children's hospital", museum: "museum", convention: "convention center", arena: "arena", campus: "campus",
  mall: "mall", outlet: "outlet mall", casino: "casino", theater: "theater", concert: "concert hall", zoo: "zoo", aquarium: "aquarium", garden: "garden", station: "station", amph: "amphitheater", college: "college stadium",
  collegearena: "college arena", minorballpark: "minor-league park", racetrack: "race track", ski: "ski area", natpark: "park", themepark: "theme park", springtraining: "spring training park", attraction: "sight", hockeyarena: "arena",
  soccer: "soccer stadium", fairground: "fairground", cruiseport: "cruise terminal", capitol: "capitol", board: "boardwalk" };
const aKind = (x) => { const u = USUAL[kindOf(x)], o = u && u.pages >= 15 && ONE[kindOf(x)]; return o ? `${/^[aeiou]/.test(o) ? "an" : "a"} ${o}` : "a place like this"; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---- the place, in a heading --------------------------------------------------------- */
/* "Denver Airport (DEN)", "LAX"; otherwise its name where that is short enough to read, or what the page calls it. */
const named = (x) => (x.city ? x.name : x.v && x.v.k === "wed" ? x.v.c : x.v && x.v.k === "airport" ? x.short.replace(/ \((\w{3})\)$/, (m, c) => `${/airport/i.test(x.short) ? "" : " Airport"} (${c})`) : x.who.length <= 46 ? x.who : x.ref);
const downtown = (x) => !!x.city && R.DOWNTOWN.has(x.city.s);
const center = (x) => (downtown(x) ? `near downtown ${x.name}` : `near the center of ${x.name}`);
const inOrNear = (x) => (x.city || (x.v && x.v.k === "wed") ? "in" : "near");
const at = (x) => `${inOrNear(x)} ${named(x)}`;
/* After the first few, a heading says "near the stadium": a page that repeats its name in every line reads as written for a machine. */
const NAMED = 6;
function where(x, must) {
  x.said = (x.said || 0) + 1;
  if (must || x.said <= NAMED) return at(x);
  return x.city ? "in town" : x.v && x.v.k === "wed" ? "in town" : `near ${x.noun}`;
}

/* ---- the kinds of food people name ----------------------------------------------------- */
/* adj: "14 Mexican places"; h: its own heading; t: in a row of names, before "restaurants"; card: in a title. */
const FOOD = {
  mexican: { adj: "Mexican", h: "Mexican restaurants", t: "Mexican", card: "Mexican" }, italian: { adj: "Italian", h: "Italian restaurants", t: "Italian", card: "Italian" },
  pizza: { adj: "pizza", h: "Pizza", t: "pizza", card: "Pizza" }, chinese: { adj: "Chinese", h: "Chinese food", t: "Chinese", card: "Chinese" },
  japanese: { adj: "Japanese", h: "Sushi and other Japanese food", t: "sushi", card: "Sushi" }, indian: { adj: "Indian", h: "Indian restaurants", t: "Indian", card: "Indian" },
  thai: { adj: "Thai", h: "Thai food", t: "Thai", card: "Thai" }, korean: { adj: "Korean", h: "Korean food", t: "Korean", card: "Korean" }, vietnamese: { adj: "Vietnamese", h: "Vietnamese food and pho", t: "Vietnamese", card: "Vietnamese" },
  seafood: { adj: "seafood", h: "Seafood restaurants", t: "seafood", card: "Seafood" }, steak: { adj: "steak", h: "Steakhouses", t: "steak", card: "Steak" }, bbq: { adj: "barbecue", h: "Barbecue (BBQ)", t: "barbecue", card: "BBQ" },
  burgers: { adj: "burger", h: "Burgers", t: "burger", card: "Burgers" }, wings: { adj: "wing", h: "Wings", t: "wing", card: "Wings" }, mediterranean: { adj: "Mediterranean, Greek or Middle Eastern", h: "Mediterranean, Greek and Middle Eastern food", t: "Mediterranean", card: "Mediterranean" },
  southern: { adj: "Southern, soul food or Cajun", h: "Soul food, Southern and Cajun", t: "soul food", card: "Soul Food" }, caribbean: { adj: "Caribbean or Cuban", h: "Caribbean, Jamaican and Cuban food", t: "Caribbean", card: "Caribbean" },
  vegan: { adj: "vegan or vegetarian", h: "Vegan and vegetarian food", t: "vegan", card: "Vegan" }, halal: { adj: "halal", h: "Halal food", t: "halal", card: "Halal" }, kosher: { adj: "kosher", h: "Kosher food", t: "kosher", card: "Kosher" },
  french: { adj: "French", h: "French restaurants", t: "French", card: "French" },
};
const EAT = Object.keys(FOOD);
/* What is a thing to eat by itself, where "Mexican" needs "food" after it. */
const THINGS = { pizza: "pizza", japanese: "sushi", seafood: "seafood", steak: "steak", bbq: "barbecue", burgers: "burgers", wings: "wings", southern: "soul food" };
/* The places for one food, the shortest trip first, from the page's list and from the ones kept for this (`x.A.more`). */
const trip = (x, p) => (x.car && p.w !== null && p.w <= 12 ? p.w : (x.car ? 100 : 0) + p.min);
function foodPlaces(x, k) {
  const c = (x.byFood = x.byFood || {});
  if (!c[k]) c[k] = once([...x.L, ...(x.A.more || [])].filter((p) => !p.shy && !p.bad && p.min !== null && LABEL.get(p.c) === k).sort((a, b) => trip(x, a) - trip(x, b) || a.mi - b.mi));
  return c[k];
}
const countOf = (x, k) => ((x.city ? x.C.nd : x.A.nd) || {})[k] || [0, 0, 0], totalOf = (x) => (x.city ? x.C.n : x.A.n);
/* The page's share of a food against the usual one: 1 is typical, 2 twice as much of it. */
const times = (x, k) => { const u = usual(x).foodMean[k], n = totalOf(x); return u && n ? countOf(x, k)[0] / n / u : 0; };
/* The same as a scale: 0 for typical, 1 for twice, -1 for half; small numbers count for less. */
const unusual = (x, k) => { const n = countOf(x, k)[0], t = times(x, k); return n && t ? clamp(Math.log2(t) * Math.min(1, n / 4), -1.5, 2) : 0; };
function foodWorth(x, k) {
  if (x.city) { const [n, , cs] = countOf(x, k); return n && cs.length ? asked(x, k) * Math.min(1, n / 4) ** 0.5 * (1 + 0.35 * unusual(x, k)) : 0; }
  const ps = foodPlaces(x, k), n = countOf(x, k)[0];
  return ps.length ? asked(x, k) * Math.min(1, (n + 0.4 * Math.max(0, ps.length - n)) / 4) ** 0.7 * Math.exp(-Math.max(0, ps[0].min - 8) / 14) * (1 + 0.35 * unusual(x, k)) : 0;
}
/* The foods a page gives a list to, and the ones it has a line on. What the layout already has a section for is left to it. */
const LISTED = 4, listed = (x) => (!x.city || x.C.n < 150 ? LISTED : x.C.n < 400 ? 5 : x.C.n < 900 ? 6 : 7);
function foods(x) {
  if (x.foods) return x.foods;
  const skip = new Set(x.own || []);
  if (x.has && x.has.has("special")) (x.C.sp || []).filter(([, cs]) => cs.length >= 2).forEach(([l]) => skip.add(LABEL.get(l)));
  const all = EAT.filter((k) => !skip.has(k)).map((k) => ({ k, v: foodWorth(x, k) })).filter((f) => f.v > 0).sort((a, b) => b.v - a.v);
  const top = all.filter((f) => (x.city ? countOf(x, f.k)[2].length >= 3 : foodPlaces(x, f.k).length >= 2)).slice(0, listed(x)), more = all.filter((f) => !top.includes(f)).slice(0, x.city ? 11 : 7);
  return (x.foods = { top: top.map((f) => f.k), more: more.map((f) => f.k) });
}

/* ---- one true sentence about each ---------------------------------------------------- */
const an = (t) => (/^\d/.test(t) ? `${/^(8|11|18)\b/.test(t) ? "an" : "a"} ${t}` : t);
const trek = (x, p) => an(away(p, x.car).replace(/^(\d+)-min (walk|drive)$/, "$1-minute $2"));
const chainsOf = (n, ind) => (ind === n ? (n === 2 ? ", neither of them a chain" : ", none of them a chain") : !ind ? (n === 2 ? ", both chains" : ", all of them chains") : `, ${num(ind)} of them not ${ind === 1 ? "a chain" : "chains"}`);
const last = (p) => (p.h24 ? 0 : p.till ? Math.max(0, ...p.till.filter((q) => q !== null)) : 0);
/* The one open latest, where one is: not where two shut together. */
function latestOf(ps) { const s = ps.filter((p) => last(p) >= 88).sort((a, b) => last(b) - last(a)); return s[0] && !(s[1] && last(s[1]) === last(s[0])) && ps.filter((p) => p.h).length >= 2 ? s[0] : null; }
const often = (t) => (t >= 3.5 ? "more than three times" : t >= 2.6 ? "about three times" : "about twice");
/* How many, how many are not chains, and then the one thing about them that is least usual. */
function foodLine(x, k, i) {
  const F = FOOD[k], { ps, n, ind, close, shown } = few3(x, k), who = esc(i ? x.noun : named(x)), first = ps[0], say = [], facts = [];
  if (!n) return `No ${F.adj} place within ${x.base} of ${who} passed our open check. The nearest that did is ${esc(first.n)}, ${esc(trek(x, first))}.`;
  if (n === 1) return `${first.min <= +(/\d+/.exec(x.base) || [0])[0] ? esc(first.n) : "One place"} is the only ${F.adj} place we could confirm within ${x.base} of ${who}.${ps[1] ? ` After it, the nearest is ${esc(ps[1].n)}, ${esc(trek(x, ps[1]))}.` : ""}`;
  say.push(vary(x, `f${k}`, [`${cap(num(n))} ${F.adj} places are within ${x.base} of ${who}${chainsOf(n, ind)}.`, `Within ${x.base} of ${who} there are ${num(n)} ${F.adj} places${chainsOf(n, ind)}.`, `We can confirm ${num(n)} ${F.adj} places within ${x.base} of ${who}${chainsOf(n, ind)}.`]));
  const t = n >= 4 ? times(x, k) : 0, late = latestOf(shown), own = close.find((p) => !p.chain), book = shown.find((p) => p.books && p.sit);
  if (t >= 1.7) facts.push([t / 1.7, x.shareSaid ? `Again, ${often(t)} the usual share.` : `That is ${often(t)} the usual share around ${aKind(x)}.`, 1]);
  if (first.chain && own && ind < n) facts.push([1.1, `The ${ind === 1 ? "one" : "nearest"} that is not a chain is ${esc(own.n)}, ${esc(trek(x, own))}.`]);
  if (late) facts.push([1, `Of the ${num(shown.length)} below, ${esc(late.n)} is open latest by posted hours, ${tillWords(late)}.`]);
  if (book) facts.push([0.8, `${esc(book.n)} takes reservations.`]);
  const best = facts.sort((a, b) => b[0] - a[0])[0];
  if (best) { say.push(best[1]); if (best[2]) x.shareSaid = 1; }
  return say.join(" ");
}
/* The nearest, with the nearest that people sit down in and that is nobody's chain always among them. */
function pickFew(ps, n) {
  const own = ps.find((p) => !p.chain && p.sit), out = ps.slice(0, n);
  if (own && !out.includes(own)) out[out.length - 1] = own;
  return out;
}
/* What a food's list is made from: all of it, what is within reach (`close`), and the few that get named. Past the reach only where there are not two within it. */
function few3(x, k) {
  const ps = foodPlaces(x, k), [n, ind] = countOf(x, k), close = ps.slice(0, Math.max(1, n));
  return { ps, n, ind, close, shown: n >= 2 ? pickFew(close, (x.foodPages || {})[k] ? 2 : 3) : ps.slice(0, 3) };
}
const item = (x, p, k) => `<li>${link(p)}${p.c && !(k && FOODS[k][0] === p.c) ? `, ${esc(low(p.c))}` : ""}, ${esc(away(p, x.car))}${p.h ? ` <span class="tg">${esc(R.hoursLine(p.h))}</span>` : ""}</li>`;
const lead = (t) => `<strong class="ss-in">${stop(t)}</strong> `;

/* "Mexican, seafood and Thai restaurants near SoFi Stadium", then each with its own places. Takes the place of the count of kinds
   that some layouts had. A campus with a page of its own for a food sends its readers there. */
function foodsHtml(x, o = {}) {
  const { top, more } = foods(x);
  if (top.length < 2) return "";
  const names = and(top.slice(0, 3).map((k) => FOOD[k].t)), h = `${cap(names)} restaurants ${where(x, true)}`;
  const one = (k, i) => {
    if (x.city) return cityFood(x, k);
    const { shown } = few3(x, k), page = (x.foodPages || {})[k];
    return `
      <h3 id="${idOf(k)}">${esc(FOOD[k].h)}</h3>
      <p>${foodLine(x, k, i)}</p>
      <ul class="ss-short">
        ${shown.map((p) => item(x, p, k)).join("\n        ")}${page ? `
        <li><a href="${page}">All the ${esc(FOOD[k].adj)} places near ${esc(x.who)}, with hours &rarr;</a></li>` : ""}
      </ul>${k === "halal" || k === "vegan" ? SAID.also(x, k, foodPlaces(x, k)) : ""}${moreHtml(x, k)}`;
  };
  const also = x.city ? [] : more.map((k) => { const p = foodPlaces(x, k)[0], page = (x.foodPages || {})[k], n = cap(THINGS[k] || FOOD[k].t); return `<li>${page ? `<a href="${page}"><strong>${esc(n)}</strong></a>` : `<strong>${esc(n)}</strong>`}: ${link(p)}, ${esc(away(p, x.car))}</li>`; });
  return `
      <h2 data-toc="By type of food">${esc(h)}</h2>
      <p>${x.city ? vary(x, "fc", [`Counted over the whole city. The ones named are not chains, nearest the center first.`, `Counted among the ${fmt(x.C.n)} places in ${esc(x.name)} that passed our open check, with a few of each that are not chains.`, `How many of each there are across ${esc(x.name)}, and some that are not chains.`])
    : `${o.lead ? lead(esc(o.lead)) : ""}${vary(x, "fc", [`Within ${x.base}, nearest first.`, "The nearest of each comes first.", `Nearest first, up to ${x.base}.`])}`}</p>${top.map(one).join("")}${also.length ? `
      <h3>${esc(cap(more.slice(0, 3).map((k) => THINGS[k] || FOOD[k].t).join(", ")))}${more.length > 3 ? " and more" : ""}</h3>
      <ul class="ss-short">
        ${also.join("\n        ")}
      </ul>` : ""}${x.city ? cityAlso(x, more) : ""}`;
}
/* The same for a city, counted over the whole of it. */
const cellPlaces = (x, cs) => (cs || []).map((c) => Object.assign(R.loose(c, x.city), { books: !!c[7], seats: c[8] || 0 })).filter((p) => !p.bad);
const cityLine = (...a) => require("./city").line(...a);
const listOf = (ps, words) => `
      <ul class="spots">
        ${ps.map((p) => cityLine(p, words ? words(p) : p.h ? R.hoursLine(p.h) : "")).join("\n        ")}
      </ul>`;
function cityFood(x, k) {
  const [n, ind, cs] = countOf(x, k), F = FOOD[k], ps = cellPlaces(x, cs).slice(0, 3), t = n >= 5 ? times(x, k) : 0, late = latestOf(ps);
  return `
      <h3 id="${idOf(k)}">${esc(F.h)}</h3>
      <p>${vary(x, `f${k}`, [`${esc(x.name)} has ${num(n)} ${F.adj} places we can confirm${chainsOf(n, ind)}.`, `We can confirm ${num(n)} ${F.adj} places in ${esc(x.name)}${chainsOf(n, ind)}.`])}${t >= 1.7 ? (x.shareSaid ? ` Again, ${often(t)} the usual share.` : ((x.shareSaid = 1), ` That is ${often(t)} the share in the typical city.`)) : late ? ` Of the ones below, ${esc(late.n)} is open latest, ${tillWords(late)}.` : ""}</p>${listOf(ps)}${k === "halal" || k === "vegan" ? SAID.also(x, k, cellPlaces(x, cs)) : ""}${moreHtml(x, k)}`;
}
function cityAlso(x, more) {
  const li = more.map((k) => { const [n, , cs] = countOf(x, k), p = cellPlaces(x, cs)[0]; return p ? `${esc(FOOD[k].t)} (${fmt(n)}, among them ${link(p)})` : ""; }).filter(Boolean);
  return li.length ? `
      <p>Also in ${esc(x.name)}: ${and(li)}.</p>` : "";
}

/* ---- food on the grounds themselves ---------------------------------------------------- */
/* "food on campus", "hospital cafeteria", "food inside the zoo": where the outline of the grounds is mapped, what stands inside it. */
const ON = new Set(["campus", "hospital", "kids", "cancer", "themepark", "zoo", "stadium", "ballpark"]);
const onGrounds = (x) => (x.city || !ON.has(kindOf(x)) ? [] : once(x.L.filter((p) => p.we === 0 || (p.we === null && p.w === 0)).sort((a, b) => (a.h ? 0 : 1) - (b.h ? 0 : 1) || b.sit - a.sit)));
function onsite(x) {
  const ps = onGrounds(x), n = ps.length, many = `${cap(num(n))} ${plural(n, "place")}`;
  if (n < 2) return "";
  const k = kindOf(x), [h, say] = k === "campus" ? [`Food on campus at ${x.who.replace(/^the /, "the ")}`, `${many} inside the campus outline passed the same open check as the rest of this page. Dining halls are seldom on a public list; the school's own dining page has their hours.`]
    : /hospital|kids|cancer/.test(k) ? [`Food at ${x.who} itself, without leaving`, `${many} on the hospital's own grounds passed our open check. A hospital cafeteria is seldom on a public list, so ask at the front desk for its hours.`]
      : [`Food inside ${x.who}`, `${many} past the gate passed our open check. You need a ticket to reach ${n === 2 ? "either" : "them"}, and stands that open only on some days are not listed.`];
  x.said = (x.said || 0) + 1;
  return `
      <h2 data-toc="${k === "campus" ? "On campus" : "On the grounds"}">${esc(h)}</h2>
      <p>${say}</p>
      <ul class="ss-short">
        ${ps.slice(0, 9).map((p) => `<li>${link(p)}${p.c ? `, ${esc(low(p.c))}` : ""}${p.h ? ` <span class="tg">${esc(R.hoursLine(p.h))}</span>` : ""}</li>`).join("\n        ")}
      </ul>${n > 9 ? `
      <p>And ${num(n - 9)} more in the list by ${x.car ? "drive" : "minutes"}.</p>` : ""}`;
}

/* ---- bars -------------------------------------------------------------------------------- */
/* "bars near X" is the search most often made after "restaurants near X", so a page's bars are counted and listed from all around
   it, by kind, those that serve food and those that do not (lib/bars.js). A bar past a gate is left out, like everything else there. */
function barsAt(x) {
  if (x.barsAt === undefined) {
    const b = x.city ? null : BARS.around(x.slug, x.car), gate = x.v && require("./compose").TICKET.has(x.v.k), shut = new Set(x.L.filter((p) => p.inside || p.shy).map((p) => p.i));
    x.barsAt = b ? { ...b, list: b.list.filter((p) => !shut.has(p.i) && !(gate && (p.we === 0 || (p.we === null && p.w === 0)))) } : null;
  }
  return x.barsAt;
}
function barPlaces(x) {
  if (!x.bars) { const b = barsAt(x); x.bars = once((b ? b.list : [...x.L, ...(x.A.more || [])].filter((p) => !p.shy && !p.bad && p.min !== null && W.bar(p))).slice().sort((a, b) => trip(x, a) - trip(x, b) || a.mi - b.mi)); }
  return x.bars;
}
/* The page's bars to a hundred places against the usual: 1 is typical. */
const barTimes = (x) => { const u = mean(BAR_SHARE[kindOf(x)] && BAR_SHARE[kindOf(x)].length >= 15 ? BAR_SHARE[kindOf(x)] : BAR_SHARE[family(x)] || []), b = x.city ? BARS.BARS.cities[x.city.s] : (barsAt(x) || {}).n; return u && b && totalOf(x) ? BARS.total(b) / totalOf(x) / u : 0; };
const barCount = (x) => { const b = x.city ? BARS.BARS.cities[x.city.s] : (barsAt(x) || {}).n; return b ? BARS.total(b) : x.city ? ((STATS[x.city.s] || {}).nd || {}).bar ? STATS[x.city.s].nd.bar[0] : 0 : countOf(x, "bar")[0]; };
const bestPlaces = (x) => (BEST.picks(x).ok ? BEST.picks(x).got.map((g) => g.p) : []);
/* The kinds a page gives a list to: how much each is asked for by how many there are. Not a kind of one, and not "other bars". */
const kindsHere = (n, has, most) => BARS.ORDER.filter((k) => k !== "bar" && n[k] && n[k][0] >= 2 && has(k) >= 2).map((k) => [k, BARS.KIND[k].v * Math.min(1, n[k][0] / 5) ** 0.5]).sort((p, q) => q[1] - p[1]).slice(0, most).map(([k]) => k);
const BAR_WORDS = { sports: "sports bars", brew: "breweries", pub: "pubs", cocktail: "cocktail bars", wine: "wine bars", grill: "bar and grills" };
const barHead = (ks) => { const v = ks.filter((k) => k !== "grill" || ks.length < 3).map((k) => BAR_WORDS[k]); return v.length ? `: ${and(v)}` : ""; };
function barsHtml(x, { h }) {
  const all = barPlaces(x), [n, ind, late] = countOf(x, "bar"), who = esc(x.noun), b = barsAt(x);
  if (all.length < 2) return "";
  if (b) return barsByKind(x, all, b.n);
  const ps = all.map((p) => ({ p, s: trip(x, p) + (p.h ? 0 : 4) })).sort((a, b) => a.s - b.s).slice(0, 6).map((o) => o.p).sort((a, b) => trip(x, a) - trip(x, b));
  const late2 = all.filter((p) => T.late(92)(p)).length;
  const say = n >= Math.max(3, all.length) ? `${cap(num(n))} bar and grills and gastropubs are within ${x.base} of ${who}${chainsOf(n, ind)}.${late ? ` ${cap(num(late))} ${plural(late, "posts", "post")} hours to 11 PM or later at least four nights a week.` : ""}`
    : `${cap(num(all.length))} ${plural(all.length, "place", "places")} near ${who} ${plural(all.length, "calls itself", "call themselves")} a bar and grill, pub, tavern or brewery${chainsOf(all.length, all.filter((p) => !p.chain).length)}.${late2 ? ` ${cap(num(late2))} ${plural(late2, "posts", "post")} hours to 11 PM or later on a Friday or Saturday.` : ""}`;
  return `
      <h2>${esc(h)}</h2>
      <p>${say}</p>
      <ul class="ss-short">
        ${ps.map((p) => `<li>${link(p)}${p.c ? `, ${esc(low(p.c))}` : ""}, ${esc(away(p, x.car))}${tillWords(p) ? ` <span class="tg">${esc(tillWords(p))}</span>` : ""}</li>`).join("\n        ")}
      </ul>`;
}

/* "14 sports bars, nine pubs and six breweries", then the nearest of each kind. */
const barItem = (x, p, k) => `<li>${link(p)}${!p.eats || !p.c || /^Bar & grill$|^Gastropub$/.test(p.c) ? "" : `, ${esc(low(p.c))}`}, ${esc(away(p, x.car))}${tillWords(p) ? ` <span class="tg">${esc(tillWords(p))}</span>` : ""}</li>`;
function barsByKind(x, all, n) {
  const total = BARS.total(n), late = BARS.total(n, 1), eats = BARS.total(n, 2), of = (k) => all.filter((p) => p.bar === k), who = esc(x.noun);
  const ks = kindsHere(n, (k) => of(k).length, 3), few = `${cap(num(total))} ${plural(total, "bar")}`, t = barTimes(x), often2 = total >= 8 && t >= 1.7 ? ` That is ${often(t)} the usual number for ${aKind(x)}.` : "", kinds = BARS.kindsLine(n, { num, and });
  const say = total >= 2 ? `${vary(x, "bk", [`${few} are within ${x.base} of ${who}`, `Within ${x.base} of ${who} we can confirm ${num(total)} ${plural(total, "bar")}`, `${few} within ${x.base} of ${who} passed our open check`])}${kinds ? `: ${kinds}` : ""}.${often2}` : `Few bars near ${who} passed our open check; these are the nearest.`;
  const food = total >= 2 && eats ? (eats === total ? " All of them serve food." : ` ${cap(num(eats))} ${plural(eats, "serves", "serve")} food.`) : "", hrs = late ? ` ${cap(num(late))} ${plural(late, "posts", "post")} hours to 11 PM or later at least four nights a week.` : "";
  const list = (ps, k) => `
      <ul class="ss-short">
        ${ps.map((p) => barItem(x, p, k)).join("\n        ")}
      </ul>`;
  const seen = new Set(), take = (k, m) => { const ps = of(k).filter((p) => !seen.has(p.n)).slice(0, m); ps.forEach((p) => seen.add(p.n)); return ps; };
  const parts = ks.map((k) => { const ps = take(k, 3); return ps.length ? `
      <h3>${esc(BARS.KIND[k].h)}${n[k][0] > ps.length ? ` <span class="band">${ps.length} of ${fmt(n[k][0])}</span>` : ""}</h3>${list(ps, k)}` : ""; });
  const also = BARS.ORDER.filter((k) => !ks.includes(k) && of(k).length).map((k) => { const p = take(k, 1)[0]; return p ? `${link(p)} (${BARS.KIND[k].one.replace("other bar", "bar").replace("brewery or taproom", "brewery")}, ${esc(away(p, x.car))})` : ""; }).filter(Boolean);
  return `
      <h2 data-id="${idOf("bar")}" data-toc="Bars">${esc(`Bars ${where(x, true)}${barHead(ks)}`)}</h2>
      <p>${say}${food}${hrs}</p>${ks.length ? parts.join("") : list(all.slice(0, 6), "bar")}${ks.length && also.length ? `
      <p>${vary(x, "bka", ["The nearest of the rest", "Also close", "Other kinds, the nearest of each"])}: ${and(also)}.</p>` : ""}${moreHtml(x, "bar")}`;
}
/* "14 within a 10-minute walk; the nearest are Game On (sports bar, 1-min walk) and ...": for a page whose bars get no section. */
function barAnswer(x) {
  const b = barsAt(x), all = barPlaces(x);
  if (!b) return M.ANS.bar(x, "");
  if (all.length < 2) return null;
  const total = BARS.total(b.n), ps = once(all).slice(0, 3);
  return `${total > 3 ? `${cap(num(total))} are within ${x.base}. ` : ""}${vary(x, "ba", ["The nearest are", "Closest:"])} ${and(ps.map((p) => `${p.n} (${BARS.KIND[p.bar].one.replace("other bar", "bar").replace("brewery or taproom", "brewery")}, ${away(p, x.car)})`))}.`;
}
/* The same for a city, counted over the whole of it. */
function cityBars(x) {
  const g = BARS.inCity(x.city.s, x.city);
  if (!g) return null;
  const n = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, [v.n, v.ind]])), ks = kindsHere(n, (k) => g[k].ps.length, 4);
  return ks.length ? { g, n, ks, total: BARS.total(n), ind: BARS.total(n, 1) } : null;
}
function cityBarsHtml(x) {
  const { g, n, ks, total } = cityBars(x), t = barTimes(x);
  return `
      <h2 data-id="${idOf("bar")}" data-toc="Bars and breweries">${esc(`Bars in ${x.name}${barHead(ks)}`)}</h2>
      <p>${vary(x, "cbk", [`We can confirm ${fmt(total)} bars in ${esc(x.name)}`, `${esc(x.name)} has ${fmt(total)} bars that passed our open check`])}: ${BARS.kindsLine(n, { num: (v) => (v < 10 ? num(v) : fmt(v)), and })}. ${t >= 1.7 ? `For its size that is ${often(t)} the usual number. ` : ""}The ones named are nearest ${downtown(x) ? "downtown" : "the center"}.</p>${ks.map((k) => `
      <h3>${esc(BARS.KIND[k].h)}</h3>${listOf(g[k].ps.slice(0, 3))}`).join("")}`;
}

/* ---- what people add besides a food --------------------------------------------------- */
const LATE = 92;
const EGGS = (p) => W.brunch(p) || p.morning;
/* How to find it, what else it answers, and its share of a heading. `h`: plain words, in a few forms; `toc`: the menu's name for it. */
const NEED = {
  late: { q: { w: W.any, t: T.late(LATE), late: true, n: 6 }, also: { h24: 0.4, now: 0.2 }, toc: "Open late", h: ["Open late {}", "Restaurants open late {}", "Late-night food {}"] },
  h24: { q: { w: W.any, t: T.h24, n: 5 }, also: { late: 0.4, now: 0.3 }, toc: "Open 24 hours", h: ["Open 24 hours {}", "Food open 24 hours {}"] },
  breakfast: { q: { w: EGGS, t: T.by(34), early: true, n: 6 }, also: { brunch: 0.6, early: 0.7, coffee: 0.4 }, toc: "Breakfast", h: ["Breakfast {}", "Breakfast and coffee {}", "Breakfast places {}"] },
  early: { q: { w: W.any, t: T.by(28), early: true, n: 6 }, also: { breakfast: 0.7, coffee: 0.3 }, toc: "Open early", h: ["Open early {}, for breakfast or coffee", "Early breakfast {}"] },
  brunch: { q: { w: W.brunch, t: T.by(44), early: true, n: 6 }, also: { breakfast: 0.8 }, toc: "Brunch", h: ["Brunch and breakfast {}"] },
  fast: { q: { w: W.quick, t: T.lunch, n: 6 }, also: { lunch: 0.8, cheap: 0.4 }, toc: "Fast food", h: ["Fast food and quick lunch {}", "Fast food {}, for a quick lunch"] },
  dt: { q: { w: W.dt, n: 6 }, also: { fast: 0.7 }, toc: "Drive-thrus", h: ["Drive-thru fast food {}", "Drive-thrus {}"] },
  group: { q: { w: W.big, local: true, n: 6 }, also: { book: 0.7, dinner: 0.3 }, toc: "Large groups", h: ["Restaurants {} for large groups", "Restaurants for large groups {}", "Group dining {}"] },
  book: { q: { w: (p) => p.sit && p.books, local: true, n: 6 }, also: { group: 0.5, dinner: 0.4 }, toc: "Reservations", h: ["Restaurants {} that take reservations"] },
  nice: { q: { w: W.nice, local: true, t: M.serving([74]), n: 6 }, also: { dinner: 0.9, book: 0.4, sit: 0.4 }, toc: "Nice dinners", h: ["Nice restaurants {} for dinner", "Nice dinner restaurants {}"] },
  kids: { q: { w: W.kids, n: 6 }, also: { sit: 0.2 }, toc: "With kids", h: ["Kid-friendly restaurants {}", "Family restaurants {}, for eating with kids"] },
  bar: { q: { w: W.bar, late: true, n: 6 }, also: { late: 0.2 }, toc: "Bars and pubs", h: ["Bars and pubs with food {}", "Bars {} that serve food", "Bars, pubs and grills {}"] },
  coffee: { q: { w: W.coffee, early: true, n: 6 }, also: { breakfast: 0.3 }, toc: "Coffee", h: ["Coffee {}", "Coffee shops {}"] },
  cheap: { q: { w: W.cheap, n: 6 }, also: { fast: 0.7, lunch: 0.4 }, toc: "Cheap eats", h: ["Cheap food {}", "Cheap eats {}"] },
  sit: { q: { w: W.sit, n: 6 }, also: { dinner: 0.7 }, toc: "Sit-down", h: ["Sit-down restaurants {}"] },
  local: { q: { w: W.local, n: 6 }, also: { sit: 0.7, dinner: 0.5 }, toc: "Local restaurants", h: ["Local restaurants {}, not chains", "Independent local restaurants {}"] },
  sweet: { q: { w: W.sweet, late: true, n: 5 }, also: {}, toc: "Dessert", h: ["Ice cream and dessert {}", "Dessert {}"] },
  sunday: { q: { w: W.sit, t: T.sun, n: 6 }, also: { sit: 0.4 }, toc: "Open Sunday", h: ["Restaurants {} open on Sunday"] },
  carry: { also: { lunch: 0.5, fast: 0.4 }, toc: "Food to go", h: ["Sandwiches and food to go {}"] },
  plain: { also: {}, toc: "Something light", h: ["Soup, breakfast and plain food {}"] },
  light: { also: { healthy: 0.9 }, toc: "Lighter food", h: ["Salads, soup and lighter food {}"] },
  patio: { also: { patio: 1 }, toc: "Outdoor seating", h: ["Restaurants {} with outdoor seating"] },
  wifi: { also: { coffee: 0.5 }, toc: "Wi-Fi", h: ["Places to eat {} with Wi-Fi"] },
  cafe: { also: { coffee: 1 }, toc: "Coffee shops", h: ["Coffee shops {} to sit and work in", "Coffee shops {} with Wi-Fi or late hours"] },
  toroom: { also: { fast: 0.7, deliver: 0.8 }, toc: "Take-out", h: ["Take-out and delivery {}"] },
  hearty: { also: { burgers: 0.5, pizza: 0.5, mexican: 0.3 }, toc: "Burgers and pizza", h: ["Burgers, pizza, tacos and barbecue {}"] },
  soul: { also: { southern: 1, bbq: 0.7, caribbean: 0.6, wings: 0.4 }, toc: "Soul food and barbecue", h: ["Soul food, barbecue and Caribbean food {}"] },
  seafood: { also: { seafood: 1 }, toc: "Seafood", h: ["Seafood restaurants {}", "Seafood and sushi {}"] },
  pizza: { also: { pizza: 1 }, toc: "Pizza", h: ["Pizza {}"] },
};
/* The foods a layout's own list stands for, so that the foods block leaves them to it. */
const STANDS = { seafood: ["seafood"], pizza: ["pizza"], soul: ["southern", "bbq", "caribbean"] };
/* What each kind of short list is for, by the rule it picks with. */
const BY_RULE = new Map([[W.big, "group"], [W.share, "group"], [W.nice, "nice"], [W.quick, "fast"], [W.dt, "dt"], [W.kids, "kids"], [W.bar, "bar"], [W.local, "local"], [W.coffee, "coffee"], [W.morning, "breakfast"], [W.brunch, "brunch"],
  [W.cheap, "cheap"], [W.carry, "carry"], [W.sit, "sit"], [W.sweet, "sweet"], [W.treat, "sweet"], [W.plain, "plain"], [W.counterOrCoffee, "fast"]]);
function purpose(m, o) {
  if (o && o.k) return o.k;
  if (m === "cityList") return o.from === "lt" ? "late" : o.from === "el" ? "early" : "local";
  if (m !== "short") return m;
  const t = o.t && o.t.k, w = BY_RULE.get(o.w);
  if (w === "bar") return "bar";
  if (t === "h24") return "h24";
  if (t === "late") return "late";
  if (t === "sun") return "sunday";
  if (t === "by") return w === "breakfast" || w === "coffee" || w === "brunch" ? w : "early";
  return w || "";
}

/* ---- headings in plain words ------------------------------------------------------------ */
/* What the three moments at the top of a page are: "Breakfast, a quick lunch and late-night food". */
function moments(items) {
  const one = (it) => (it.when === "late" ? "late-night food" : it.when === "early" ? (it.t && it.t.q > 36 ? "lunch" : "breakfast") : it.t === T.sun ? "Sunday dinner" : it.w === W.bar ? "bars" : it.w === W.dt ? "drive-thrus" : it.w === W.coffee ? "coffee"
    : it.w === W.sweet || it.w === W.treat ? "dessert" : it.w === W.big || it.w === W.share ? "tables for a group" : it.w === W.kids ? "food for kids" : it.w === W.quick || it.w === W.counterOrCoffee || it.w === W.cheap ? (it.t === T.lunch || /lunch|noon|midday|class|break/i.test(`${it.at} ${it.say}`) ? "a quick lunch" : "fast food")
      : it.w === W.nice ? "a nice dinner" : it.w === W.carry ? "food to go" : /lunch|noon|midday|aboard|between/i.test(`${it.at} ${it.say}`) ? "lunch" : "dinner");
  return cap(and([...new Set(items.map(one))]));
}
/* The nearest 48 of 118: how much of what is close the list holds. */
function listHead(x, m, o) {
  const c = x.city ? center(x) : "";
  if (m === "min") return x.car ? [`Restaurants ${c || where(x)} by drive time`, "By drive time"] : [downtown(x) ? `Restaurants within walking distance of downtown ${x.name}` : x.city ? `Restaurants within walking distance of the center of ${x.name}` : `Restaurants within walking distance of ${where(x).replace(/^near /, "")}`, "Walking distance"];
  if (m === "clock") return [`Restaurants ${c || where(x)} by closing time`, "By closing time"];
  if (m === "side") return [`Restaurants ${c || where(x)} by direction`, "By direction"];
  if (m === "street") return [vary(x, "ls", [`Restaurants ${c || where(x)}, street by street`, `Restaurants by street ${c || where(x)}`]), "Street by street"];
  if (m === "need") return [`Sit-down restaurants, fast food and coffee ${c || where(x)}`, "Sit-down, fast food, coffee"];
  if (m === "kind") return [`Restaurants ${c || where(x)} by cuisine`, "By cuisine"];
  return [`Restaurants ${c || where(x)} compared by ${(o.cols || []).includes("back") ? "round trip" : "trip"}, food and hours`, "Compared"];
}
const LISTS = new Set(["min", "clock", "side", "street", "need", "kind", "table"]);
function headFor(x, m, o) {
  const k = purpose(m, o);
  if (LISTS.has(m)) return listHead(x, m, o);
  if (m === "strip") return [`${moments(o.items)} ${where(x)}`, "At a glance"];
  if (m === "barriers") return [vary(x, "hb", [`Not walkable from ${x.noun}, even if it looks close`, `Close to ${x.noun} on the map, but a long walk`]), "Looks close, is not"];
  if (m === "streets") return [vary(x, "hs", [`Streets with the most restaurants ${where(x)}`, `Restaurant streets ${where(x)}`]), "Restaurant streets"];
  if (m === "inside") return [`Restaurants and food inside ${named(x)}`, "Inside the airport"];
  if (m === "map") return [`Map of restaurants ${where(x)}`, "Map"];
  /* The whole city's own sections. */
  if (m === "pockets") return o.by === "late" ? [`Where to eat late in ${x.name}: the busiest blocks`, "Late-night blocks"] : o.by === "ind" ? [`Where the independent restaurants are in ${x.name}`, "Independent blocks"] : [vary(x, "hp", [`Where the restaurants are in ${x.name}`, `Restaurant districts of ${x.name}`]), "Restaurant districts"];
  if (m === "special") { const l = (x.C.sp || []).filter(([, cs]) => cs.length >= 2).slice(0, 3).map(([c]) => require("./city").kindsOf(c)); return l.length ? [`${cap(and(l))} in ${x.name}`, "What it is known for"] : null; }
  if (m === "stops") return [`Restaurants near train stations in ${x.name}`, "By train stop"];
  if (m === "campuses") return [`Restaurants near campuses in ${x.name}`, "By campus"];
  if (m === "airport") return [`Restaurants near ${x.airName || "the airport"}${x.air && x.air.code && !(x.airName || "").includes(x.air.code) ? ` (${x.air.code})` : ""} in ${x.name}`, "By the airport"];
  /* Said by the distance: the next town can be a mile away or a hundred. */
  if (m === "towns") { const [t] = require("./city").nextTowns(x); return !t ? null : t.d > 30 ? [`Restaurants in the cities nearest ${x.name}`, "Nearest cities"] : [t.d > 8 ? `Restaurants in towns near ${x.name}` : vary(x, "ht", [`Restaurants in towns near ${x.name}`, `Restaurants just outside ${x.name}`]), "Nearby towns"]; }
  if (m === "cityList") {
    return k === "late" ? [`${vary(x, "cl", [`Restaurants open late in ${x.name}`, `Late-night food in ${x.name}`])}${o.w ? ", not chains" : ""}`, "Open late"]
      : k === "early" ? ((x.added || []).includes("breakfast") ? [`Open early in ${x.name}: coffee and fast food`, "Open early"] : [vary(x, "ce", [`Breakfast in ${x.name}, open by 7 AM`, `Early breakfast and coffee in ${x.name}`]), "Breakfast"])
        : [vary(x, "co", [`Local restaurants in ${x.name}, not chains`, `Independent restaurants in ${x.name}`]), "Local restaurants"];
  }
  const N = NEED[k];
  return N ? [vary(x, `h${k}`, N.h).replace("{}", x.city ? center(x) : where(x)), N.toc] : null;
}
/* "After the final whistle" + ".": the section's old heading, now its first words. Left out where it only says the new one again. */
const stop = (s) => (/[.?!…:]$/.test(s) ? s : `${s}.`);
const DULL = new Set("a an the of and or to in on at by for from with near nearby around is it its are be who what where which that this you your as not no one all every close closest nearest open places place food eat restaurants restaurant".split(" "));
const stem = (w) => w.replace(/(?:ing|ies|es|s)$/, "");
function same(old, now) {
  const w = (s) => s.toLowerCase().replace(/&[a-z0-9#]+;/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t && !DULL.has(t)).map(stem);
  const a = w(old), b = new Set(w(now));
  return !a.length || a.filter((t) => b.has(t)).length * 2 >= a.length;
}
/* Puts the plain heading on a finished section, and its old one at the start of its first line. */
function dress(x, m, o, html) {
  if (!html || !o || o.done || /^\s*<h2 data-id=/.test(html)) return html;
  const was = /<h2>([\s\S]*?)<\/h2>/.exec(html), now = was && headFor(x, m, o);
  if (!now) return html;
  const first = o.plain || same(was[1], now[0]) ? "" : lead(was[1]), more = LISTS.has(m) ? held(x) : "";
  const k = purpose(m, o), id = m === "strip" || LISTS.has(m) ? "" : idOf(k);
  let out = html.replace(was[0], () => `<h2${id ? ` data-id="${id}"` : ""} data-toc="${esc(now[1])}">${esc(now[0])}</h2>`) + (id ? moreHtml(x, k) : "") + (k && k === x.brunchUnder ? SAID.brunch(x, 3) : "");
  if (!first && !more) return out;
  if (/<\/h2>\s*<p>/.test(out)) return out.replace(/(<\/h2>\s*<p>)([\s\S]*?)<\/p>/, (t, a, b) => `${a}${first}${b.trim()}${more ? ` ${more}` : ""}</p>`);
  const said = [first || m === "short" ? opener(x, m, o) : "", more].filter(Boolean).join(" ");
  return first || said ? out.replace("</h2>", () => `</h2>\n      <p>${first}${said}</p>`) : out;
}
/* "The nearest 48 of the 118 within a 20-minute walk." */
function held(x) {
  const n = (x.shown || []).length, all = x.A.n;
  return n >= 20 && all > n ? vary(x, "held", [`The nearest ${n} of the ${fmt(all)} we can confirm within ${x.base}.`, `${cap(x.base)} or less gets you to ${fmt(all)} open places; these are the nearest ${n}.`, `These ${n} are the nearest of ${fmt(all)} within ${x.base}.`]) : "";
}
/* A section that had only its heading gets a line on what is in it. */
function opener(x, m, o) {
  if (m === "strip") return "";
  if (m === "map") return "";
  if (m === "cityList") return o.from === "lt" ? vary(x, "ol", ["By posted closing time, the latest first.", "The latest to close comes first."]) : o.from === "el" ? "By posted weekday opening time." : "None of these is part of a chain.";
  return !LISTS.has(m) ? "" : x.car ? "One-way minutes by car, without traffic." : "Minutes on foot along real streets.";
}

/* ---- choosing what else a page should answer ------------------------------------------------ */
/* What a list by minutes, by closing time and so on answers already. */
const GIVES = { min: (x) => (x.car ? {} : { walk: 1 }), clock: () => ({ late: 0.6, h24: 0.5 }), need: () => ({ sit: 0.8, fast: 0.6, coffee: 0.6, sweet: 0.3 }), map: () => ({ map: 1 }) };
const fills = (x, m, o) => (m === "bars" ? true : m === "short" ? once(find(x, { ...o, n: 60 })).length >= (o.need || 2) : m === "cityList" ? ((x.C || {})[o.from] || []).length >= (o.need || 3) : m === "inside" ? (x.A.inn || []).length >= 2 : true);
function answered(x, body, strip) {
  const have = {}, put = (k, v) => { have[k] = Math.max(have[k] || 0, v); };
  for (const [m, o] of body) {
    if (!fills(x, m, o || {})) continue;
    const k = purpose(m, o || {});
    if (NEED[k]) { put(k, 1); for (const [j, v] of Object.entries(NEED[k].also)) put(j, k === "early" && j === "breakfast" && !x.city ? 0.95 : v); }
    if (m === "inside") put("inside", 1);
    if (GIVES[m]) for (const [j, v] of Object.entries(GIVES[m](x))) put(j, v);
  }
  /* Two places for a moment are a start, not an answer. */
  for (const it of (strip && strip.items) || []) for (const j of it.when === "late" ? ["late"] : it.when === "early" ? ["breakfast"] : it.w === W.bar ? ["bar"] : it.w === W.quick ? ["fast", "lunch"] : it.w === W.dt ? ["dt"] : it.w === W.sit ? ["sit", "dinner"] : it.w === W.big ? ["group"] : []) put(j, 0.3);
  return have;
}
const MAY = ["bar", "late", "h24", "breakfast", "fast", "dt", "group", "nice", "kids", "coffee", "cheap", "local", "sweet", "sunday", "sit", "book"];
/* How many of the page's places fit, and that share against what is usual for its kind (data/searches.json): 1 for twice as much,
   -1 for half. A page then leads with what its surroundings have more of than the others, not with what every page has. */
const fitting = (x, k) => (k === "bar" ? barPlaces(x).length : once(find(x, { ...NEED[k].q, n: 90 })).length);
function above(x, k) {
  if (k === "late") return lateHere(x);
  if (k === "bar") return clamp(Math.log2(Math.max(0.2, barTimes(x) || times(x, "bar"))), -1, 1.5);
  const u = (FITS[kindOf(x)] || FITS[family(x)] || {})[k];
  return u === undefined ? 0 : clamp(Math.log2((fitting(x, k) / once(x.L).length + 0.03) / (u + 0.03)), -1, 1.5);
}
/* A section is worth its place at about a third of a per cent of the searches. Most pages get two or three; one that already answers nearly everything gets none. */
const LEAST = 0.3, MOST = 3;
function choose(x, body, strip) {
  const have = answered(x, body, strip), named = new Set(), out = [];
  /* The places the page's short lists name already. */
  for (const [m, o] of body) if (m === "short" && o && o.w) once(find(x, { ...o, n: 60 })).slice(0, o.n || 6).forEach((p) => named.add(p.i));
  const pool = MAY.map((k) => { const all = k === "bar" ? barPlaces(x) : once(find(x, { ...NEED[k].q, n: 60 })); return { k, all, ps: all.slice(0, NEED[k].q.n) }; }).filter((c) => c.ps.length >= 3 && !(have[c.k] >= 0.9));
  while (out.length < MOST && pool.length) {
    for (const c of pool) {
      const fill = Math.min(1, c.ps.length / 5), close = Math.exp(-Math.max(0, c.ps[0].min - 8) / 16);
      const gain = asked(x, c.k) * (1 - (have[c.k] || 0)) + Object.entries(NEED[c.k].also).reduce((s, [j, v]) => s + asked(x, j) * Math.max(0, v - (have[j] || 0)), 0);
      const old = c.ps.filter((p) => named.has(p.i)).length / c.ps.length;
      if (c.u === undefined) c.u = above(x, c.k);
      c.v = gain * fill * close * (1 - 0.7 * old) * (1 + 0.4 * c.u);
    }
    pool.sort((a, b) => b.v - a.v);
    const c = pool.shift();
    if (c.v < LEAST) break;
    out.push(c);
    have[c.k] = 1;
    for (const [j, v] of Object.entries(NEED[c.k].also)) have[j] = Math.max(have[j] || 0, v);
    c.ps.forEach((p) => named.add(p.i));
  }
  return { add: out, have };
}
/* How late it is here against the usual: 1 for twice the share open to 11 PM, -1 for half. */
const lateShare = (x) => (x.city ? (x.C.hrs >= 40 ? x.C.late / x.C.hrs : null) : x.A.hrs >= 10 ? x.A.late / x.A.hrs : null);
const lateHere = (x) => { const s = lateShare(x); return s === null ? 0 : clamp(Math.log2(Math.max(0.05, s) / Math.max(0.05, usual(x).lateMid)), -1, 2); };
/* The line under a section added here: how many, then what stands out. */
function needLine(x, k, all) {
  const n = all.length, ind = all.filter((p) => !p.chain).length, book = all.filter((p) => p.books).length, first = find(x, { ...NEED[k].q, near: true, n: 1 })[0] || all[0], near = `${esc(first.n)}, ${esc(trek(x, first))}`;
  const some = `${atLeast(x, n)} ${plural(n, "place")} near ${esc(x.noun)}`;
  const chains = ind === n ? "none of them a chain" : ind ? `${num(ind)} of them not ${ind === 1 ? "a chain" : "chains"}` : "all of them chains";
  if (k === "late") {
    const s = lateShare(x), u = usual(x).lateMid;
    return `${vary(x, "nl", [`${cap(some)} post hours to 11 PM or later on a Friday or Saturday.`, `On a Friday or Saturday, ${some} stay open to 11 PM or later by posted hours.`])} ${s !== null && x.A.hrs >= 20 && Math.abs(s - u) >= 0.08 ? `At least four nights a week, ${Math.round(100 * s)}% of those with posted hours do, against ${Math.round(100 * u)}% around ${aKind(x).replace(/^an? /, (m) => (m === "a " || m === "an " ? "the typical " : m))}.` : `The nearest is ${near}.`} Kitchens can stop before the doors do.`;
  }
  if (k === "h24") return `${cap(some)} post 24-hour service. The nearest is ${near}. Dining rooms sometimes shut overnight while the counter or window stays open.`;
  if (k === "breakfast") return `${cap(some)} serve breakfast or coffee by 8:30 AM on most days, ${chains}. The nearest is ${near}.`;
  if (k === "fast") return vary(x, "nf", [`${cap(some)} serve a weekday lunch over the counter, ${chains}. The nearest is ${near}.`, `Counter service, open for a weekday lunch: ${some}, ${chains}. The nearest is ${near}.`, `For lunch without a wait for the bill, ${some} have a counter, ${chains}. The nearest is ${near}.`]);
  if (k === "dt") return `${cap(some)} have a drive-thru we could confirm. The nearest is ${near}.`;
  if (k === "group") return `${cap(some)} book tables or seat a hundred or more${book ? `; ${num(book)} ${plural(book, "takes", "take")} reservations` : ""}. No listing says who has a private room, so ask when you call.`;
  if (k === "nice") return `Sit-down kitchens a step up from casual, open for dinner${book ? `; ${num(book)} of the ${num(n)} ${plural(book, "takes", "take")} reservations` : ""}.`;
  if (k === "kids") return `Pizza, burgers, tacos, pancakes: ${some} serve food most children eat. The nearest is ${near}.`;
  if (k === "coffee") return `${cap(some)} pour coffee, ${chains}. The nearest is ${near}.`;
  if (k === "cheap") return "Counter service, or a place that marks itself $. Few post a menu we can read, so take this as where to look, not a promise about the bill.";
  if (k === "local") return `${M.indep(x)} The nearest with tables:`.trim();
  if (k === "sweet") return `Closing times are here because dessert comes last. The nearest is ${near}.`;
  if (k === "sunday") return `${cap(atLeast(x, n))} sit-down places near ${esc(x.noun)} post Sunday hours. The nearest is ${near}.`;
  if (k === "book") return `${cap(some)} take reservations, by their own listing. The nearest is ${near}.`;
  return `${cap(some)} fit. The nearest is ${near}.`;
}

/* ---- the same for a city, from the whole of it ------------------------------------------------ */
const noted = (p) => [p.books ? "takes reservations" : "", p.seats >= 60 ? `${p.seats} seats` : ""].filter(Boolean).join(" · ");
const nd = (x, k) => (x.C.nd || {})[k] || [0, 0, []];
const CITY_NEED = {
  nice: { ps: (x) => cellPlaces(x, (x.C.ni || [0, []])[1]).filter((p) => p.nice).slice(0, 6), also: { dinner: 0.9, book: 0.4 }, toc: "Nice dinners", h: ["Nice restaurants in {} for dinner", "Nice dinner restaurants in {}"],
    say: (x, ps) => vary(x, "cn", [`Sit-down kitchens a step up from casual, none of them a chain, and open into the evening${ps.some((p) => p.books) ? "; those that take reservations say so" : ""}.`, `For a birthday or an anniversary: sit-down, open into the evening, and not a chain.`, `A step up from casual, independent, and open for dinner${ps.some((p) => p.books) ? ", with a note where one takes reservations" : ""}.`]) },
  group: { ps: (x) => cellPlaces(x, (x.C.gr || [0, []])[1]).slice(0, 6), also: { book: 0.8, dinner: 0.2 }, toc: "Large groups", h: ["Restaurants in {} for large groups and birthdays", "Group dining in {}: who books tables"],
    say: (x) => vary(x, "cg", [`${cap(num(x.C.gr[0]))} places in ${esc(x.name)} list reservations or a hundred seats or more. No listing says who has a private room, so ask these first.`, `These book tables or seat a hundred, as ${num(x.C.gr[0])} places in ${esc(x.name)} do. Ask about a private room when you call.`]) },
  breakfast: { ps: (x) => cellPlaces(x, nd(x, "breakfast")[2]).filter((p) => !p.from || p.from.some((q) => q !== null && q <= 40)).slice(0, 5), also: { brunch: 0.7, early: 0.3 }, toc: "Breakfast", h: ["Breakfast and brunch in {}", "Breakfast restaurants in {}"],
    say: (x) => { const [n, ind] = nd(x, "breakfast"); return `${cap(num(n))} breakfast houses, diners and pancake places in ${esc(x.name)} pass our open check${chainsOf(n, ind)}.${x.C.early >= 2 ? ` ${vary(x, "cb", [`Counting coffee shops, ${fmt(x.C.early)} places open by 7 AM most mornings.`, `By 7 AM ${fmt(x.C.early)} places are open, coffee shops included.`])}` : ""}`; } },
  bar: { ps: (x) => { const b = cityBars(x); return b ? b.ks.flatMap((k) => b.g[k].ps.slice(0, 3)) : cellPlaces(x, nd(x, "bar")[2]).slice(0, 5); }, html: (x) => (cityBars(x) ? cityBarsHtml(x) : ""), also: { late: 0.2, sports: 1, brew: 1 }, toc: "Bars and pubs", h: ["Bars and pubs with food in {}", "Bars in {} that serve food"],
    say: (x) => { const [n, ind] = nd(x, "bar"); return `${cap(num(n))} bar and grills and gastropubs we can confirm in ${esc(x.name)}${chainsOf(n, ind)}.`; } },
  late: { ps: (x) => cellPlaces(x, x.C.lt).filter((p) => p.h).sort((a, b) => (b.h24 ? 999 : last(b)) - (a.h24 ? 999 : last(a))).slice(0, 6), when: "late", also: { h24: 0.4, now: 0.2 }, toc: "Open late", h: ["Restaurants open late in {}", "Late-night food in {}"],
    say: (x) => `${x.C.late >= 2 ? `${fmt(x.C.late)} places in ${esc(x.name)} post hours to 11 PM or later at least four nights a week. ` : ""}These keep the latest hours.` },
  h24: { ps: (x) => cellPlaces(x, x.C.rd).slice(0, 5), also: { late: 0.3, now: 0.3, holiday: 0.4 }, toc: "Open 24 hours", h: ["Restaurants open 24 hours in {}"],
    say: (x) => `${cap(num(x.C.h24))} ${plural(x.C.h24, "place", "places")} in ${esc(x.name)} ${plural(x.C.h24, "posts", "post")} 24-hour service. On Thanksgiving, Christmas or another holiday these are the likeliest to be open, but nobody posts holiday hours months ahead, so call.` },
};
const CITY_MOST = 3;
function chooseCity(x, body, strip) {
  const have = answered(x, body, strip), out = [];
  const pool = Object.keys(CITY_NEED).map((k) => ({ k, ps: once(CITY_NEED[k].ps(x)) })).filter((c) => c.ps.length >= (c.k === "h24" ? 2 : 3) && !(have[c.k] >= 0.9));
  while (out.length < CITY_MOST && pool.length) {
    for (const c of pool) c.v = Math.min(1, c.ps.length / 5) * (asked(x, c.k) * (1 - (have[c.k] || 0)) + Object.entries(CITY_NEED[c.k].also).reduce((s, [j, v]) => s + asked(x, j) * Math.max(0, v - (have[j] || 0)), 0));
    pool.sort((a, b) => b.v - a.v);
    const c = pool.shift();
    if (c.v < LEAST) break;
    out.push(c); have[c.k] = 1;
    for (const [j, v] of Object.entries(CITY_NEED[c.k].also)) have[j] = Math.max(have[j] || 0, v);
  }
  return { add: out, have };
}
function cityNeed(x, { k, ps }) {
  const N = CITY_NEED[k], own = N.html && N.html(x);
  if (own) return own + moreHtml(x, k);
  return `
      <h2 data-id="${idOf(k)}" data-toc="${esc(N.toc)}">${esc(vary(x, `c${k}`, N.h).replace("{}", x.name))}</h2>
      <p>${N.say(x, ps)}</p>${listOf(ps, (p) => [N.when === "late" ? cap(tillWords(p).replace(/^to /, "open to ")) : p.h ? R.hoursLine(p.h) : "", noted(p)].filter(Boolean).join(" · "))}${moreHtml(x, k)}${k === x.brunchUnder ? SAID.brunch(x, 3) : ""}`;
}

/* ---- the page's sections, in order ------------------------------------------------------------- */
/* The layout's own sections keep their order. The foods follow the main list (a city's first section), what stands on the grounds
   comes before them, and what was chosen above goes after, the most asked for first. */
function arrange(x, spec, body, strip) {
  const old = x.city ? -1 : body.findIndex(([m, o]) => m === "short" && purpose(m, o) === "bar"), wide = !x.city && barPlaces(x).length >= 3;
  if (old >= 0 && wide) body = body.map((s, i) => (i === old ? ["bars", { k: "bar", h: s[1].h }] : s));
  x.has = new Set(body.map(([m]) => m));
  x.own = body.filter(([m, o]) => m === "short" && fills(x, m, o)).flatMap(([m, o]) => STANDS[purpose(m, o)] || []);
  const got = x.city ? chooseCity(x, body, strip) : choose(x, body, strip);
  x.have = got.have; x.added = got.add.map((c) => c.k);
  const best = BEST.picks(x);
  if (best.ok) x.have.best = 1;
  const out = body.filter(([m]) => m !== "bars"), c = out.findIndex(([m]) => m === "cravings"), f = foods(x), own = body.filter(([m]) => m === "bars");
  const extra = got.add.map((a) => (x.city ? ["asked", { ...a, done: true }] : a.k === "bar" ? ["bars", { k: "bar", h: NEED.bar.toc, plain: true }] : ["short", { ...NEED[a.k].q, k: a.k, h: NEED[a.k].toc, plain: true, need: 3, intro: () => needLine(x, a.k, a.all) }]));
  extra.unshift(...own);
  /* What places say on their own websites: brunch under the breakfast section, or by itself where three say so; outdoor seating where three do. */
  const secs = [...body.filter(([m, o]) => fills(x, m, o || {})).map(([m, o]) => purpose(m, o || {})), ...x.added], eggs = ["breakfast", "early"].find((k) => secs.includes(k)), br = SAID.places(x, "b").length;
  if (br >= (eggs ? 2 : 3) && !secs.includes("brunch")) { x.brunchUnder = eggs || ""; x.have.brunch = 1; if (!eggs) extra.push(["brunch", { done: true }]); }
  if (SAID.places(x, "p").length >= 3 && !secs.includes("patio")) { extra.push(["patio", { done: true }]); x.have.patio = 1; }
  if (asked(x, "now") >= (x.c ? 0.5 : 2) && NOW.posting(x).length >= 12) { extra.unshift(["now", { done: true }]); x.have.now = 1; }
  if (onGrounds(x).length >= 2) { extra.unshift(["onsite", { done: true }]); x.have.inside = 1; }
  const first = best.ok ? [["best", { h: bestHead(x), done: true }]] : [];
  if (f.top.length < 2) { const i = out.findIndex(([m]) => LISTS.has(m)); out.splice(i < 0 ? 1 : i + 1, 0, ...extra); return [...first, ...out]; }
  const block = ["foods", { lead: c >= 0 ? out[c][1].h : "", done: true }];
  if (c >= 0) out.splice(c, 1);
  f.top.forEach((k) => { x.have[k] = 1; }); f.more.forEach((k) => { x.have[k] = Math.max(x.have[k] || 0, 0.4); });
  const main = out.findIndex(([m]) => LISTS.has(m)), i = x.city && !(main === 0) ? (out[1] && out[1][0] === "written" ? 2 : 1) : main + 1;
  if (c === 0) { out.unshift(block); out.splice(main < 0 ? 1 : main + 2, 0, ...extra); } else out.splice(i, 0, block, ...extra);
  return [...first, ...out];
}
/* "Our best bets for restaurants near Fenway Park, and why". */
const bestHead = (x) => vary(x, "hbest", ["Our best bets for restaurants {}, and why", "Best bets for restaurants {}, each for a reason", "Restaurants {}: our best bets and the reasons"]).replace("{}", where(x, true));

/* ---- questions --------------------------------------------------------------------------------- */
/* The layout's own questions name the place where they do not already, and what nothing on the page answers yet is asked last. */
const HERE = /\bnear\b|\bnearby\b|\bclosest\b|\bnearest\b|\bclose by\b|\bclose\b|\bhere\b|\baround\b|\bcampus\b|\bin town\b|\bfrom the\b|\bwalk\b|\bthe center\b|\bdowntown\b|\bto the\b|\bat the\b|\bthe (?:terminals?|airport|stadium|ballpark|city|port|gate|park|mall|hotel|hospital|venue|arena|ballroom|resort)\b/i;
const few = (x, ps, n, when) => and(once(ps).slice(0, n).map((p) => `${p.n} (${[p.c ? low(p.c) : "", away(p, x.car), when === "late" ? tillWords(p) : when === "early" ? fromWords(p) : ""].filter(Boolean).join(", ")})`));
const diet = (k) => (x) => {
  const ps = x.city ? once(cellPlaces(x, nd(x, k)[2])) : foodPlaces(x, k), own = k === "kosher" ? [] : SAID.places(x, k === "vegan" ? "v" : "h").filter((p) => !ps.some((q) => q.n === p.n)), at2 = SAID.inOwn(Math.min(3, own.length)), one = own.length === 1;
  if (!ps.length && !own.length) return null;
  const kind = ps.length ? `${ps.length === 1 ? "Yes, one we could confirm:" : `Yes. ${x.city ? "Among them are" : "The nearest are"}`} ${SAID.few(x, ps, own.length ? 2 : 3)}.` : "";
  if (k === "vegan") return `${kind}${own.length ? `${kind ? " " : ""}${SAID.few(x, own, 3)} ${kind ? "also " : ""}${one ? "mentions" : "mention"} vegan or vegetarian dishes on ${at2}.` : " Many other kitchens have a dish or two, but listings do not say which."}`;
  return `${kind}${own.length ? `${kind ? " " : ""}${SAID.few(x, own, 3)} ${one ? "says" : "say"} on ${at2} that ${one ? "it serves" : "they serve"} halal food.` : ""} ${kind && !own.length ? "That goes by how each place describes itself, so ask" : "Ask"} to see a certificate if you need one.`;
};
const BRUNCH = (p) => p.c === "Breakfast & brunch" || /\bbrunch\b/i.test(p.n);
const ASK = {
  walk: [(w) => `Are there restaurants within walking distance of ${w.replace(/^(?:near|in) /, "")}?`, "walk"], late: [(w) => `What is open late ${w}?`, "late"], h24: [(w) => `Is anything open 24 hours ${w}?`, "h24"],
  breakfast: [(w) => `Where can you get breakfast ${w}?`, "breakfast"], fast: [(w) => `What fast food is ${w}?`, (x) => { const ps = once(find(x, { w: (p) => p.quick && (p.chain || p.dt), near: true })); return ps.length ? `The closest ${plural(Math.min(3, ps.length), "is", "are")} ${few(x, ps, 3)}.` : null; }],
  dt: [(w) => `Is there a drive-thru ${w}?`, "dt"], nice: [(w) => `Where is a nice dinner ${w}?`, "nice"], group: [(w) => `Which restaurants ${w} can seat a large group?`, "group"],
  book: [(w) => `Which restaurants ${w} take reservations?`, (x) => { const ps = once(find(x, { w: (p) => p.sit && p.books, near: true })); return ps.length >= 2 ? `${cap(atLeast(x, ps.length))} places nearby list reservations. The nearest: ${few(x, ps, 3)}.` : null; }],
  kids: [(w) => `Where can you eat ${w} with kids?`, "kids"], bar: [(w) => `Are there bars ${w}?`, barAnswer], coffee: [(w) => `Where is the nearest coffee ${w.replace(/^(?:near|in) /, "to ")}?`, "coffee"], cheap: [(w) => `Where is cheap food ${w}?`, "cheap"],
  sunday: [(w) => `Are restaurants ${w} open on Sunday?`, "sunday"], halal: [(w) => `Is there halal food ${w}?`, diet("halal")], vegan: [(w) => `Is there vegan or vegetarian food ${w}?`, diet("vegan")], kosher: [(w) => `Is there kosher food ${w}?`, diet("kosher")],
  brunch: [(w) => `Where can you get brunch ${w}?`, (x) => SAID.ANS.brunch(x, once(find(x, { w: BRUNCH, near: true })))], patio: [(w) => `Which restaurants ${w} have outdoor seating?`, SAID.ANS.patio],
  buffet: [(w) => `Is there a buffet ${w}?`, (x) => SAID.ANS.buffet(x, once(find(x, { w: (p) => p.c === "Buffet", near: true })))],
};
/* Is there food on campus? Said only where the outline of the campus is mapped, and only where the answer is short: two places or more get a section (onsite above). */
ASK.inside = [() => "", (x) => {
  const ps = onGrounds(x), out = once(find(x, { w: (p) => p.we > 0, near: true }));
  if (!x.c || ps.length > 1 || !x.L.some((p) => p.we !== null) || out.length < 2) return null;
  const off = few(x, out, 2), on = ps[0] && `${ps[0].n}${ps[0].c ? ` (${low(ps[0].c)})` : ""}`;
  return ps.length ? vary(x, "qi1", [`Besides the dining halls, one place we could confirm: ${on}. Just off campus are ${off}.`, `${on} is inside the campus outline. The next closest are ${off}, and the dining halls keep their own hours.`])
    : vary(x, "qi0", [`Nothing on our list is inside the campus outline; ${off} are the closest outside it. For dining halls, see the school's own hours.`, `Not that we could confirm, dining halls aside. Just off it: ${off}.`, `The school runs its own dining halls, which we do not list. The first places off campus are ${off}.`]);
}];
/* For a city: what it is asked that its sections seldom answer. */
const CITY_ASK = {
  patio: [(x) => `Which restaurants in ${x.name} have outdoor seating?`, SAID.ANS.patio], vegan: [(x) => `Where can you get vegan or vegetarian food in ${x.name}?`, (x) => (diet("vegan")(x) || "").replace(/^Yes\. Among them are/, "Among the ones we could confirm are").replace(/^Yes, one/, "One") || null],
  brunch: [(x) => `Where can you get brunch in ${x.name}?`, (x) => SAID.ANS.brunch(x, once(cellPlaces(x, nd(x, "breakfast")[2]).filter(BRUNCH)))], buffet: [(x) => `Is there a buffet in ${x.name}?`, (x) => SAID.ANS.buffet(x, [])],
  lunch: [(x) => vary(x, "ql", [`Where can you get lunch in ${x.name}?`, `What is open for lunch in ${x.name}?`]), (x) => {
    const ps = once(find(x, { t: T.lunch, near: true })), sit = ps.filter((p) => p.sit && !p.chain), quick = ps.filter((p) => p.quick);
    return ps.length >= 6 && sit.length >= 2 ? `${cap(atLeast(x, ps.length))} places around the center are open for a weekday lunch. To sit down: ${few(x, sit, 3)}.${quick.length >= 2 ? ` At a counter: ${few(x, quick, 2)}.` : ""}` : null;
  }],
  holiday: [(x) => vary(x, "qh", [`What restaurants in ${x.name} are open on Christmas or Thanksgiving?`, `Are restaurants in ${x.name} open on holidays?`]), (x) => {
    const ps = once(cellPlaces(x, x.C.rd));
    return ps.length >= 2 ? vary(x, "qh2", ["Nobody posts holiday hours months ahead, so call first. The likeliest are the ones that never close: {}.", "Start with the ones that post 24-hour service all year: {}. Call before you go, because holiday hours are seldom listed.", "Holiday hours are not in any listing this far ahead. Your best chance is a place that never closes: {}."]).replace("{}", () => and(ps.slice(0, 4).map((p) => `${p.n}${p.c ? ` (${low(p.c)})` : ""}`))) : null;
  }],
  kids: [(x) => vary(x, "qk", [`Where can you eat with kids in ${x.name}?`, `Which restaurants in ${x.name} are easy with kids?`]), (x) => {
    const ps = once(find(x, { w: (p) => W.kids(p) && p.sit, near: true }));
    return ps.length >= 3 ? `${vary(x, "qk2", ["Food most children eat, with a table, near the center:", "For eating with children, the sit-down places nearest the center:", "A table and food most children know, nearest the center first:"])} ${few(x, ps, 4)}.` : null;
  }],
};
const OF_ANSWER = { team: "group", walk: "walk", late: "late", h24: "h24", early: "breakfast", breakfast: "breakfast", group: "group", sit: "sit", quick: "fast", dt: "dt", coffeeEarly: "coffee", coffee: "coffee", kids: "kids", sunday: "sunday", sunMorning: "sunday", local: "local", cheap: "cheap", bar: "bar", nice: "nice", sweet: "sweet" };
function questions(x, qs) {
  /* A page with a list of who serves brunch does not also need the layout's question; one with a single place that says so answers with it. */
  const isBrunch = (q) => /\bbrunch\b/i.test(typeof q === "function" ? q(x) : q);
  qs = qs.filter(([q]) => !(x.brunchUnder !== undefined && isBrunch(q))).map(([q, a]) => (isBrunch(q) && SAID.places(x, "b").length ? [q, (y) => SAID.ANS.brunch(y, once(find(y, { w: BRUNCH, near: true })))] : [q, a]));
  const w = at(x), name = x.city ? x.name : x.who;
  let left = 3;
  const own = qs.map(([q, a]) => {
    const ask = typeof q === "function" ? q(x) : q;
    if (left && !HERE.test(ask) && !ask.includes(name) && /\?$/.test(ask) && ask.length + w.length < 88) { left--; return [`${ask.slice(0, -1)} ${w}?`, a]; }
    return [ask, a];
  });
  if (x.city) {
    const has = (k) => (x.have || {})[k] || 0;
    const extra = Object.keys(CITY_ASK).map((k) => ({ k, v: asked(x, k) * (1 - has(k)) })).filter((c) => c.v >= 0.2 && CITY_ASK[c.k][1](x)).sort((a, b) => b.v - a.v).slice(0, 3);
    return [...own.slice(0, 8 - extra.length), ...extra.map(({ k }) => [CITY_ASK[k][0](x), CITY_ASK[k][1]])];
  }
  const done = new Set(qs.map(([, a]) => (typeof a === "string" ? OF_ANSWER[a] : "")));
  const more = Object.keys(ASK).filter((k) => !done.has(k)).map((k) => ({ k, v: asked(x, k) * (1 - ((x.have || {})[k] || 0)) })).filter((c) => c.v >= 0.2 && (typeof ASK[c.k][1] !== "function" || ASK[c.k][1](x))).sort((a, b) => b.v - a.v).slice(0, Math.max(3, 8 - own.length)).map(({ k }) => [k === "inside" ? vary(x, "qi", [`Is there food on campus at ${x.who}?`, `Can you eat on campus at ${x.who}?`]) : ASK[k][0](w), ASK[k][1]]);
  return [...own, ...more];
}

/* ---- the title and the description ---------------------------------------------------------------- */
const TAG = { walk: "Walkable", late: "Open Late", h24: "24 Hours", breakfast: "Breakfast", fast: "Fast Food", dt: "Drive-Thrus", group: "Big Groups", nice: "Nice Dinners", kids: "Kid-Friendly", cheap: "Cheap Eats", local: "Local Spots", coffee: "Coffee" };
const TAGGED = Object.keys(TAG).filter((k) => k !== "walk" && k !== "coffee");
/* "bars near Fenway Park" is a search of its own, and nearly as common: a page with bars to list says so first. */
const SOBER = new Set(["hospital", "kids", "cancer", "zoo", "natpark"]);
const hasBars = (x) => !x.city && !SOBER.has(kindOf(x)) && ((x.have || {}).bar || 0) >= 0.9 && barPlaces(x).length >= 4 && asked(x, "bar") >= 4;
/* What the page answers best, by how often it is asked and how unusual it is here, as two or three words for a title. */
function tags(x) {
  if (x.tags) return x.tags;
  const v = {}, have = x.have || {};
  if (x.city) {
    const s = lateShare(x);
    if (s !== null) v["Open Late"] = asked(x, "late") * clamp(s / Math.max(0.05, usual(x).lateMid), 0.4, 2);
    if (x.C.n >= 40 && x.C.ind / x.C.n >= 0.6) v["Local Spots"] = asked(x, "local") * 2 * (x.C.ind / x.C.n);
    if (have.nice >= 0.9) v["Nice Dinners"] = asked(x, "nice");
    if (have.group >= 0.9) v["Big Groups"] = asked(x, "group");
    if (BEST.picks(x).ok && BEST.picks(x).known >= 2) v["Best Bets"] = asked(x, "best") * 0.5;
  } else {
    if (BEST.picks(x).ok && (BEST.picks(x).known || BEST.picks(x).strong >= 4.5)) v["Best Bets"] = asked(x, "best") * 0.35;
    for (const k of TAGGED) if ((have[k] || 0) >= 0.9) { const c = fitting(x, k); const u = above(x, k); if (c >= 4 && u > -0.4) v[TAG[k]] = asked(x, k) * Math.min(1, c / 6) * (1 + 0.6 * u); }
    if (!x.car && x.A.w[1] >= 8) v.Walkable = asked(x, "walk") * (x.A.w[1] >= 20 ? 1.4 : 1);
    if (x.A.n >= 12 && x.A.ind / x.A.n >= 0.68) v["Local Spots"] = Math.max(v["Local Spots"] || 0, 0.7);
  }
  const br = have.brunch >= 1 ? SAID.places(x, "b").length : 0;
  if (br >= 5 && asked(x, "brunch") >= 0.9) v.Brunch = asked(x, "brunch") * Math.min(1, br / 8);
  /* A food only where there is a good deal more of it than usual. */
  for (const k of [...foods(x).top, ...(x.own || [])]) { const n = countOf(x, k)[0], t = times(x, k); if (n >= 5 && t >= 1.6) v[FOOD[k].card] = asked(x, k) * Math.min(2, t / 1.4); }
  return (x.tags = Object.entries(v).sort((a, b) => b[1] - a[1]).slice(0, 7));
}
/* The main heading: an airport by its name and its letters, a venue by its full name and what people call it, and "and bars" where there are bars to list. */
function heading(x, h) {
  if (x.v && x.v.k === "airport") h = h.replace(x.short, () => named(x));
  if (x.whole) h = h.includes(x.who) ? h.replace(x.who, () => x.whole) : h.replace(x.name, () => x.whole.replace(/^the /, ""));
  return hasBars(x) ? h.replace(/^Restaurants ((?:at and )?near)\b/, "Restaurants and bars $1") : h;
}
const row = (ts) => (ts.length < 2 ? ts.join("") : `${ts.slice(0, -1).join(", ")} & ${ts[ts.length - 1]}`);
const TITLE_MAX = 60;
/* What a title ends in. Foods named by an adjective go last and share one "Food": "Open Late, Mexican & Thai Food". */
const ADJ = new Set(["mexican", "italian", "chinese", "indian", "thai", "korean", "vietnamese", "mediterranean", "caribbean", "vegan", "halal", "kosher", "french"].map((k) => FOOD[k].card));
const ending = (ts) => { const a = ts.filter((t) => ADJ.has(t)); return row([...ts.filter((t) => !ADJ.has(t)), ...a]) + (a.length ? " Food" : ""); };
/* Every lead with every one, two or three of the tags; the heaviest that fits. */
function best(leads, ts) {
  const all = [];
  for (const [l, v] of leads) {
    all.push([l, v]);
    ts.forEach(([a, p], i) => { all.push([`${l}: ${ending([a])}`, v + 0.5 + p]); ts.slice(i + 1).forEach(([b, q], j) => { all.push([`${l}: ${ending([a, b])}`, v + 0.6 + p + q]); ts.slice(i + j + 2).forEach(([c, r]) => all.push([`${l}: ${ending([a, b, c])}`, v + 0.6 + p + q + r])); }); });
  }
  return all.filter(([t]) => t.length <= TITLE_MAX).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([t]) => t)[0] || "";
}
/* The fullest title that fits: the name people search by, "bars" where they are, the town (one search in nine adds it), then what the page answers best. */
function titleOf(x, names) {
  const town = x.town.toLowerCase(), has = (n) => n.toLowerCase().includes(town), leads = [], ts = tags(x), v = Object.fromEntries(ts);
  /* "bars near X", "breakfast near X", "fast food near X": said the way they are typed, next to "restaurants", two at most. Bars before
     the town or "best bets" where they do not all fit: "best restaurants near X" finds "Restaurants Near X", "bars near X" does not. */
  const also = [...(hasBars(x) ? [["Bars", asked(x, "bar") * 0.7]] : []), ...["Breakfast", "Fast Food"].filter((t) => v[t] > 0).map((t) => [t, v[t]])], sets = [[]];
  also.forEach((a, i) => { sets.push([a]); also.slice(i + 1).forEach((b) => sets.push([a, b])); });
  names.forEach((n, i) => { for (const s of sets) for (const w of has(n) ? [0] : [1, 0]) leads.push([`${row(["Restaurants", ...s.map((a) => a[0])])} Near ${n}${w ? `, ${x.town}` : ""}`, 24 - 6 * i + (x.nick && /\)$/.test(n) ? 12 : 0) + s.reduce((t, a) => t + a[1] + 0.2, 0) + (w || has(n) ? asked(x, "+city") * 0.4 : 0)]); });
  return best(leads, ts.filter(([t]) => t !== "Breakfast" && t !== "Fast Food")) || fitTitle(names.map((n) => `Restaurants Near ${n}`));
}
/* A city's says bars or breakfast only where it has at least its share of them. */
function cityTitle(x) {
  const also = [["Bars", "bar"], ["Breakfast", "breakfast"]].filter(([, k]) => ((x.have || {})[k] || 0) >= 0.7 && countOf(x, k)[0] >= 4 && times(x, k) >= 0.95).map(([t, k]) => [t, asked(x, k) * 0.2 * Math.min(2, times(x, k))]);
  const sets = [[], ...also.map((a) => [a]), ...(also.length > 1 ? [also] : [])];
  return best(sets.map((s) => [`${row(["Restaurants", ...s.map((a) => a[0])])} in ${x.place}`, s.reduce((t, a) => t + a[1] + 0.2, 0)]), tags(x));
}

/* "Mexican, seafood and Thai food, bars, what is open late": what is on the page, for its description, longest first. */
const SAYS = { best: "our best bets", bar: "bars", late: "what is open late", h24: "what never closes", breakfast: "breakfast", fast: "fast food", dt: "drive-thrus", group: "tables for a group", nice: "nice dinners", kids: "food for kids", coffee: "coffee", cheap: "cheap eats", local: "local places", sunday: "Sunday hours", inside: "food on the grounds" };
const foodWords = (ks) => { const c = ks.filter((k) => !THINGS[k]).map((k) => FOOD[k].t); return [...(c.length ? [`${and(c)} food`] : []), ...ks.filter((k) => THINGS[k]).map((k) => THINGS[k])]; };
function whatIsHere(x) {
  const f = foods(x).top.slice(0, 3), s = Object.keys(SAYS).filter((k) => ((x.have || {})[k] || 0) >= 0.9 && !(k === "inside" && kindOf(x) === "airport")).sort((a, b) => asked(x, b) - asked(x, a)).map((k) => (k === "inside" && x.c ? "food on campus" : SAYS[k])), out = [];
  for (const [i, j] of [[3, 3], [3, 2], [2, 3], [2, 2], [3, 1], [2, 1], [0, 3], [1, 1], [0, 2], [0, 1]]) { const fs = f.slice(0, i), ss = s.slice(0, j); if (fs.length === i && ss.length === j && i + j >= 1) out.push(cap(and([...foodWords(fs), ...ss]))); }
  return [...new Set(out)];
}
function descOf(x, who) {
  if (x.v && x.v.k === "airport") who = named(x);
  const near = require("./archetypes").near(x), { a, b, s, l, w } = near, f = (n) => fmt(n), place = x.city ? "" : who.toLowerCase().includes(x.town.toLowerCase()) ? who : `${who} in ${x.town}`;
  const counts = x.city ? [`Restaurants in ${x.place}: ${fmt(x.C.n)} places we can confirm are open.`, `Restaurants in ${x.place}, ${fmt(x.C.n)} confirmed open.`]
    : b ? [...new Set([place, who])].flatMap((p) => (a && b > a ? [`Restaurants near ${p}: ${f(a)} open within a ${s}-minute ${w}, ${f(b)} within ${l}.`] : [`Restaurants near ${p}: ${f(b)} open within a ${l}-minute ${w}.`])) : [];
  /* The fullest that fits: as much of what is on the page as there is room for, then the town. */
  const all = whatIsHere(x).flatMap((t, i) => counts.map((c, j) => [`${c} ${t}, with hours.`, i * 2 + j]));
  return all.filter(([t]) => t.length <= 160).sort((p, q) => p[1] - q[1]).map(([t]) => t)[0] || "";
}

const nowHtml = (x) => NOW.nowHtml(x, { h: `Restaurants open now ${where(x, true)}`, low, cap, num, fmt, vary, note: x.city && once(cellPlaces(x, x.C.rd)).length < 2 ? vary(x, "hol", ["Nobody posts holiday hours far ahead, so call first on Thanksgiving, Christmas and New Year's Day.", "These are the usual hours. On Christmas, Thanksgiving or another holiday, call first."]) : "" });

Object.assign(M.MODS, { now: nowHtml, foods: foodsHtml, asked: cityNeed, onsite, bars: barsHtml, brunch: (x) => SAID.brunch(x, 2), patio: (x) => SAID.patio(x), best: (x, o) => BEST.html(x, o).replace("<h2>", `<h2 data-id="${idOf("best")}" data-toc="Best bets">`) });

/* A title without room for the town leaves it to the first heading that says what the page is near: "Late-night food near Mass General, Boston". */
function withTown(html, x, title, h1) {
  const t = x.town, e = t && esc(t); if (!t || title.includes(t) || h1.includes(t) || x.short.includes(t) || html.split("<h2").slice(1).some((h) => h.slice(0, h.indexOf("</h2>")).includes(e))) return html;
  let done = false;
  return html.replace(/<h2([^>]*)>([^<]*\bnear [^<,:]*)<\/h2>/g, (all, a, h) => (done || h.length + e.length > 86 ? all : ((done = true), `<h2${a}>${h}, ${e}</h2>`)));
}

module.exports = { withTown, barCount, bestPlaces, downtown, MAY, fitting, arrange, dress, questions, heading, titleOf, cityTitle, descOf, hasBars, foods, foodPlaces, barPlaces, named, at, asked, FOOD, NEED, CITY_NEED, LABEL, tags, times };
