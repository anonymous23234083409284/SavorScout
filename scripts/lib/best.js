/* "Best restaurants near X": the largest thing people add to a search for food (one search in six for a venue, one in eight for a
 * campus, one in four for a city), and the one a list by minutes does not answer.
 *
 * We rate nobody and have no reviews, so the section says so, and names the place that comes out first at each of a few things that
 * can be checked: the one with an article of its own, the closest with tables that is not a chain, the one that books a table for dinner,
 * the latest to close, the only one of its kitchen, the biggest room. A page with too few of those gets no such section (`worth`).
 *
 * data/known.json (scripts/places/known.py) holds the places with an encyclopedia article of their own and the year they date from,
 * from Wikidata, matched by name and address to listings that passed our open check.
 */
const fs = require("fs");
const path = require("path");
const { esc } = require("./page");
const M = require("./modules");
const R = require("./around");
const { moreHtml } = require("./answers");
const { W, T, once, fmt, num, cap, low, vary, tillWords, fromWords, link, away } = M;

const FILE = path.join(__dirname, "..", "data", "known.json");
const KNOWN = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { places: {}, cities: {} };
/* "Best known: Mai's, Vietnamese. Dates from 1978, and has its own Wikipedia article." The others share a line. */
const since = (y) => (y && y <= 2000 ? y : 0);
const own = (w, y) => `${since(y) ? `Dates from ${y}, and has` : "Has"} its own <a href="${esc(article(w))}" rel="noopener" target="_blank">Wikipedia article</a>.`;
const article = (t) => `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, "_")).replace(/%2C/g, ",").replace(/%28/g, "(").replace(/%29/g, ")")}`;

/* Kitchens uncommon enough that the only one around is worth naming, by how many there are among all the places we hold. */
const KITCHENS = new Set(("Ethiopian|Eritrean|Peruvian|Nepalese|Turkish|Afghan|Uzbek|Georgian|Lebanese|Burmese|Cambodian|Laotian|Colombian|Dominican|Brazilian|Argentine|Venezuelan|Salvadoran|Cuban|Puerto Rican|Haitian|Jamaican|Spanish|Tapas|"
  + "French|German|Polish|Russian|Ukrainian|Portuguese|Persian|Moroccan|Nigerian|Senegalese|African|West African|Taiwanese|Filipino|Indonesian|Malaysian|Singaporean|Sri Lankan|Pakistani|Bangladeshi|Syrian|Israeli|Egyptian|Yemeni|Armenian|"
  + "Hungarian|Austrian|Swiss|Belgian|Scandinavian|Czech|Irish|British|Bolivian|Chilean|Ecuadorian|Guatemalan|Honduran|Nicaraguan|Trinidadian|Cantonese|Sichuan|Shanghainese|Dim sum|Fondue|Korean|Cajun & Creole|Soul food|Greek|Vietnamese").split("|"));
const COMMON = {};
for (const r of R.PLACES.rows) COMMON[r[1]] = (COMMON[r[1]] || 0) + 1;
const rare = (c) => Math.log(R.PLACES.rows.length / (COMMON[c] || 1));      // 5.3 for one place in 200, 8 for one in 3,000

const last = (p) => (p.h24 ? 0 : p.till ? Math.max(0, ...[p.till[4], p.till[5]].filter((q) => q !== null && q !== undefined)) : 0);
const kindOf = (x) => (x.city ? "city" : x.c ? "campus" : x.v.k);
const trip = (x, p) => (x.car && p.w !== null && p.w <= 12 ? p.w : (x.car ? 100 : 0) + p.min);
const DRY = new Set(["hospital", "kids", "cancer", "zoo", "natpark"]);

/* Each job: how much it says for a page (v), who is up for it, and the words that go with it. `strong` is a reason that sets a place apart
   whatever is around it; the others are true of somebody on every page. `first` are words that say nobody beats it ("last to close"), used only
   when `at` says so of the place picked: the one at the top may have been named for something else already. */
const top = (ps, f) => { const m = ps.length ? Math.max(...ps.map(f)) : 0; return (p) => f(p) === m; };
function jobs(x) {
  const lim = x.car ? +(/\d+/.exec(x.base) || [15])[0] : 20;
  const pool = once([...x.L, ...(x.A.more || [])].filter((p) => !p.shy && !p.bad && p.min !== null && p.min <= lim).sort((a, b) => trip(x, a) - trip(x, b) || a.mi - b.mi));
  const by = (f, s) => pool.filter(f).sort(s || ((a, b) => trip(x, a) - trip(x, b) || a.mi - b.mi)), k = kindOf(x), hrs = (p) => (p.h ? 0 : 4);
  const near = (f) => by(f, (a, b) => trip(x, a) + hrs(a) - trip(x, b) - hrs(b) || a.mi - b.mi), dinner = M.serving([74]), out = [];
  const known = pool.filter((p) => KNOWN.places[p.i]).sort((a, b) => (KNOWN.places[a.i][1] || 2100) - (KNOWN.places[b.i][1] || 2100) || trip(x, a) - trip(x, b));
  if (known[0]) out.push({ k: "known", v: 3, strong: known.length > 1 ? 2 : 1.5, ps: known.slice(0, 1), lab: ["Well known", "A name you may know"], why: (p) => own(...KNOWN.places[p.i]), more: known.slice(1, 5).map((p) => [p, ...KNOWN.places[p.i]]) });
  const sits = near((p) => p.sit && !p.chain);
  out.push({ k: "close", v: 1.6, ps: sits, at: top(sits, (p) => -trip(x, p)), first: ["Closest with tables, not a chain", "Nearest sit-down place that is not a chain"], lab: ["Close, with tables, and not a chain", "A sit-down place nearby that is not a chain"] });
  const book = near((p) => p.nice && p.books && !p.chain && dinner(p));
  out.push({ k: "nice", v: book.length ? 1.5 : 1, strong: book.length ? 1 : 0, ps: book.length ? book : near((p) => p.nice && p.price >= 3 && dinner(p)), lab: ["Best bet for a proper dinner", "For a long dinner", "Best bet for a nice dinner"], why: (p) => (p.books ? "Takes reservations." : `Marks itself ${"$".repeat(p.price)}.`) });
  const late = by((p) => (p.sit || W.bar(p)) && last(p) >= 92, (a, b) => last(b) - last(a) || a.chain - b.chain || trip(x, a) - trip(x, b));
  if (late[0]) out.push({ k: "late", v: last(late[0]) >= 100 ? 1.35 : 1, strong: last(late[0]) >= 100 ? 1 : 0, ps: late, at: top(late, last), first: ["Open latest with a table", "Last to close"], lab: ["Open late with a table", "For a late meal"], when: "late" });
  const count = {}; pool.forEach((p) => { count[p.c] = (count[p.c] || 0) + 1; });
  const only = by((p) => count[p.c] === 1 && KITCHENS.has(p.c) && !p.quick && rare(p.c) >= 5, (a, b) => rare(b.c) - rare(a.c) + (trip(x, a) - trip(x, b)) / 20);
  if (only[0]) out.push({ k: "only", v: 1.1 + (rare(only[0].c) - 5) * 0.12, strong: 1, ps: only.slice(0, 1), lab: `The only ${low(only[0].c)} ${only[0].c === "Tapas" || only[0].c === "Dim sum" || only[0].c === "Fondue" ? "place" : "kitchen"} on this page`, bare: true });
  const eve = (p) => !p.h || dinner(p), big = by((p) => p.sit && p.seats >= 120 && eve(p), (a, b) => Math.min(b.seats, 400) - Math.min(a.seats, 400) || trip(x, a) - trip(x, b)), share = near((p) => p.sit && p.books && p.share && !p.chain && eve(p));
  out.push(big.length ? { k: "group", v: 1, strong: 1, ps: big, lab: ["Room for a group", "Best bet for a big group"], why: (p) => `Licensed for ${fmt(p.seats)} seats${p.books ? ", and takes reservations" : ""}.` } : { k: "group", v: 0.85, strong: 0.5, ps: share, lab: ["Books a table for a group", "Best bet for a group"], why: () => "" });
  const opens = (p) => Math.min(...p.from.slice(0, 5).filter((q) => q !== null), 99), early = by((p) => W.brunch(p) && p.from && T.by(32)(p), (a, b) => opens(a) - opens(b) || a.chain - b.chain || trip(x, a) - trip(x, b));
  out.push({ k: "breakfast", v: /airport|hospital|kids|cancer|convention|youth|cruiseport|station|campus/.test(k) ? 1.2 : 0.8, ps: early, at: top(early, (p) => -opens(p)), first: ["First open for a cooked breakfast", "Earliest cooked breakfast"], lab: ["Best bet for an early breakfast", "Open early for a cooked breakfast"], when: "early" });
  if (!DRY.has(k)) out.push({ k: "bar", v: 0.8, ps: near((p) => W.bar(p) && !p.chain && p.h), lab: ["For a drink with food", "Best bet for a drink and a meal"] });
  out.push({ k: "week", v: 0.75, ps: near((p) => p.sit && !p.chain && p.h && p.h.every((d) => d && d.some(([a, b]) => a <= 50 && b >= 78))), lab: ["Open every day, lunch through dinner", "Open all week, noon to night"] });
  out.push({ k: "fast", v: 0.7, ps: near((p) => p.quick && !p.chain && p.h && T.lunch(p)), lab: ["Quick, and still not a chain", "Fast food that is not a chain"] });
  return { out, pool };
}
const SHOW = 6, LEAST = 4;
/* The picks, each place once: the reasons that say the most first. */
function picks(x) {
  if (x.best) return x.best;
  const seen = new Set(), got = [], { out, pool } = x.city ? cityJobs(x) : jobs(x);
  for (const j of out.sort((a, b) => b.v - a.v)) {
    const p = j.ps.find((q) => !seen.has(q.n));
    if (!p) continue;
    seen.add(p.n); got.push({ ...j, p });
    if (got.length === SHOW) break;
  }
  const strong = got.reduce((s, g) => s + (g.strong || 0), 0);
  return (x.best = { got, strong, known: got.filter((g) => g.k === "known").reduce((s, g) => s + 1 + g.more.length, 0), of: pool.length, ok: (got.length >= LEAST && strong >= 2) || (got.length > LEAST && strong >= 1 && pool.length >= 15) });
}

/* ---- the same for a whole city ------------------------------------------------------------------ */
const cells = (x, cs) => (cs || []).map((c) => Object.assign(R.loose(c, x.city), { books: !!c[7], seats: c[8] || 0 })).filter((p) => !p.bad && !p.shy);
function cityJobs(x) {
  const C = x.C, out = [], half = (p) => Math.hypot(p.x, p.y), { off, streetsOf } = require("./city");
  const all = (KNOWN.cities[x.city.s] || []).map((k) => ({ p: cells(x, [k.slice(0, 9)])[0], w: k[9], y: k[10] })).filter((o) => o.p);
  if (all[0]) out.push({ k: "known", v: 3, strong: all.length > 1 ? 2 : 1.5, n: all.length, ps: [all[0].p], lab: ["Well known", "A name you may know"], why: () => own(all[0].w, all[0].y), more: all.slice(1, 7).map((o) => [o.p, o.w, o.y]) });
  const ni = cells(x, (C.ni || [0, []])[1]).filter((p) => p.nice), book = ni.filter((p) => p.books);
  if (ni.length) out.push({ k: "nice", v: book.length ? 1.6 : 1, strong: book.length ? 1 : 0, ps: book.length ? book : ni, lab: ["Best bet for a proper dinner", "For a long dinner", "Best bet for a nice dinner"], why: (p) => (p.books ? "Takes reservations." : "") });
  const late = cells(x, C.lt).filter((p) => !p.chain && last(p) >= 92).sort((a, b) => last(b) - last(a) || half(a) - half(b));
  if (late[0]) out.push({ k: "late", v: last(late[0]) >= 100 ? 1.35 : 1, strong: last(late[0]) >= 100 ? 1 : 0, ps: late, lab: ["Open late", "For a late meal"], when: "late" });
  const sp = (C.sp || []).filter(([, cs]) => cs.length >= 2)[0], hi = sp && (C.hi || []).find((h) => h[0] === sp[0]);
  if (sp && hi && hi[2] >= 2) out.push({ k: "special", v: 1.3, strong: 1, ps: cells(x, sp[1]), lab: `For ${low(sp[0])}${/s$|food$|Pizza|Seafood|Barbecue|Sushi/i.test(sp[0]) ? "" : " food"}, which ${esc(x.name)} has more of than most cities`, bare: true });
  const eve = M.serving([76]), big = cells(x, (C.gr || [0, []])[1]).filter((p) => !p.h || eve(p)), roomy = big.filter((p) => p.seats >= 120).sort((a, b) => Math.min(400, b.seats) - Math.min(400, a.seats));
  if (big.length) out.push({ k: "group", v: 1, strong: roomy.length ? 1 : 0.5, ps: roomy.length ? roomy : big, lab: roomy.length ? "Room for a group" : "Books a table for a group", why: (p) => (p.seats >= 120 ? `Licensed for ${fmt(p.seats)} seats${p.books ? ", and takes reservations" : ""}.` : "") });
  const nb = ((C.nd || {}).breakfast || [0, 0, []])[2]; if (nb.length) out.push({ k: "breakfast", v: 0.95, ps: cells(x, nb).filter((p) => p.from && !p.chain && T.by(34)(p)), lab: ["For breakfast", "Best bet for breakfast"], when: "early" });
  const pk = (C.pk || [])[0]; if (pk && pk[1] >= 12) out.push({ k: "spot", v: 1.05, strong: 0.5, spot: pk, ps: [{ n: `spot ${pk[0].join()}` }], lab: "Most choice on a few blocks" });
  return { out, pool: { length: C.n }, off, streetsOf };
}

const hoursOf = (g) => { const { p } = g; return g.when === "late" ? cap(tillWords(p).replace(/^to /, "open to ")) : g.when === "early" ? cap(fromWords(p)) : p.h ? R.hoursLine(p.h) : ""; };
function line(x, g) {
  const { p } = g, words = g.first && g.at(p) ? g.first : g.lab, lab = Array.isArray(words) ? vary(x, `lb${g.k}`, words) : words, at = (q) => (x.city ? require("./city").off(q.x, q.y, q.dt) : away(q, x.car));
  if (g.spot) { const { streetsOf } = require("./city"), k = g.spot; return `<li><strong>${esc(lab)}:</strong> around ${esc(streetsOf(k))}, ${fmt(k[1])} open places within a third of a mile, ${num(k[2])} of them not chains.</li>`; }
  const what = p.c && !g.bare ? `, ${esc(low(p.c))}` : "", where = at(p), also = g.more && g.more.length ? `\n        <li><strong>${vary(x, "lbm", ["Also well known", "Others with an article of their own"])}:</strong> ${M.and(g.more.map(([q, w, y]) => `${link(q)} (${[q.c ? esc(low(q.c)) : "", since(y) ? `since ${y}` : "", esc(at(q))].filter(Boolean).join(", ")})`))}.</li>` : "", why = g.why ? g.why(p) : "", t = hoursOf(g);
  return `<li><strong>${lab.includes("&") ? lab : esc(lab)}:</strong> ${link(p)}${what}, ${esc(where)}.${why ? ` ${why}` : ""}${t ? ` <span class="tg">${esc(t)}</span>` : ""}</li>${also}`;
}
/* `h` is the heading, from lib/longtail.js. */
function html(x, { h }) {
  const b = picks(x);
  if (!b.ok) return "";
  const of = `${fmt(x.city ? x.C.n : x.A.n)} open places ${x.city ? `in ${esc(x.name)}` : `within ${x.base}`}`;
  return `
      <h2>${esc(h)}</h2>
      <p>${vary(x, "best", [`We do not rate food. Out of ${of}, each of these is here for something that can be checked.`, `No stars here, only facts: out of ${of}, these stand out for their history, hours, tables or distance.`,
    `None of these is best by reviews, which we do not have. Each has a reason we could check, out of ${of}.`, `Out of ${of}, these are the ones with a reason to pick them. We do not score the cooking.`])}</p>
      <ul class="ss-short">
        ${b.got.map((g) => line(x, g)).join("\n        ")}
      </ul>${moreHtml(x, "best")}`;
}

module.exports = { picks, html, KNOWN, article };
