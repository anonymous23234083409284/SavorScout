/* What places say on their own websites that no listing tells: brunch, outdoor seating, halal food, vegan or vegetarian dishes, a buffet.
 *
 * People add these words to a search ("brunch near Fenway Park", "restaurants in Savannah with outdoor seating") and a list by minutes
 * does not answer them. data/says.json (scripts/places/says.py) holds what the restaurants' own sites say, read in December 2026. A page
 * gets a list only where two or more places around it say so themselves (three for outdoor seating), and the text says whose word it is.
 * Where nobody does, the page says nothing: a site that does not mention a patio may still have one.
 */
const fs = require("fs");
const path = require("path");
const { esc } = require("./page");
const M = require("./modules");
const R = require("./around");
const { idOf, moreHtml } = require("./answers");
const { once, num, cap, plural, low, vary, link, away } = M;

const FILE = path.join(__dirname, "..", "data", "says.json");
const SAYS = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")).places : {};
const said = (p, k) => (SAYS[p.i] || {})[k] || 0;

/* Where they are: by the twentieth of a degree for a venue or a campus, by town for a city. */
const CELL = 20, GRID = new Map(), TOWN = new Map(), town = (c, r) => `${c}|${r}`.toLowerCase();
for (const i of Object.keys(SAYS).map(Number)) {
  const r = R.PLACES.rows[i];
  if (!r) continue;
  for (const [m, k] of [[GRID, `${Math.floor(r[6] * CELL)},${Math.floor(r[7] * CELL)}`], [TOWN, town(r[3], r[4])]]) { if (!m.has(k)) m.set(k, []); m.get(k).push(i); }
}
const offset = (p, o) => [(p.lng - o.lng) * 69.17 * Math.cos((o.lat * Math.PI) / 180), (p.lat - o.lat) * 69.05];
/* As far as the page's own list goes: a 20-minute walk, a 10, 15 or 20-minute drive. */
const REACH = { "a 20-minute walk": 0.9, "a 10-minute drive": 3, "a 15-minute drive": 4, "a 20-minute drive": 5 };
/* Brunch at a place whose posted hours have it shut until the evening, or all Sunday where it names Sunday: one of the two is out of date. */
const by = (p, days, q) => days.some((d) => p.from[d] !== null && p.from[d] !== undefined && p.from[d] <= q);
const clash = (p, k) => k === "b" && !!p.h && !!p.from && !by(p, said(p, "b") === "s" ? [6] : said(p, "b") === "w" ? [5, 6] : [0, 1, 2, 3, 4, 5, 6], 49);
const fine = (k) => (p) => (said(p, k) || (k === "p" && p.patio)) && !p.bad && !p.shy && !clash(p, k);

/* The places that say so, nearest first. The ones on the page's own list come with their minutes, the others with their miles. */
function places(x, k) {
  const c = (x.saysOf = x.saysOf || {});
  if (c[k]) return c[k];
  if (x.city) {
    const all = (TOWN.get(town(x.city.c, x.city.r)) || []).map((i) => { const p = R.place(i), [e, n] = offset(p, x.city); return { ...p, x: e, y: n, mi: Math.hypot(e, n), dt: R.DOWNTOWN.has(x.city.s) }; });
    return (c[k] = once(all.filter(fine(k)).sort((a, b) => a.mi - b.mi)));
  }
  const own = [...x.L, ...(x.A.more || [])].filter((p) => p.min !== null && !p.inside), has = new Set([...x.L, ...(x.A.more || []), ...(x.A.inn || [])].map((p) => p.i)), out = own.filter(fine(k));
  const gate = x.v && require("./compose").TICKET.has(x.v.k), far = REACH[x.base] || 3, a = Math.floor(x.lat * CELL), b = Math.floor(x.lng * CELL);
  for (let i = -2; i <= 2; i++) for (let j = -3; j <= 3; j++) for (const n of GRID.get(`${a + i},${b + j}`) || []) {
    if (has.has(n)) continue;
    const p = R.place(n), mi = Math.hypot(...offset(p, x));
    if (mi <= far && !(gate && mi < 0.15)) { const q = { ...p, mi, w: null, wc: null, we: null, d: null, min: null }; if (fine(k)(q)) out.push(q); }
  }
  return (c[k] = once(out.sort((p, q) => p.mi - q.mi)));
}

const here = (x) => (x.city ? `in ${esc(x.name)}` : x.v && x.v.k === "wed" ? "in town" : `near ${esc(x.noun)}`);
const head = (x) => (x.city ? `in ${x.name}` : require("./longtail").at(x));
/* "Saturdays and Sundays, opens 10 AM". */
const DAYS = { d: "every day", w: "Saturdays and Sundays", s: "Sundays" };
const sunday = (p) => (p.from && p.from[6] !== null && p.from[6] !== undefined && p.from[6] > 0 ? `opens ${R.clock(p.from[6])}${DAYS[said(p, "b")] ? "" : " on Sunday"}` : "");
const brunchTag = (p) => [cap(DAYS[said(p, "b")] || ""), sunday(p)].filter(Boolean).join(", ").replace(/^o/, "O");
const rows = (x, ps, tag) => (x.city ? `
      <ul class="spots">
        ${ps.map((p) => require("./city").line(p, tag(p))).join("\n        ")}
      </ul>` : `
      <ul class="ss-short">
        ${ps.map((p) => `<li>${link(p)}${p.c ? `, ${esc(low(p.c))}` : ""}, ${esc(away(p, x.car))}${tag(p) ? ` <span class="tg">${esc(tag(p))}</span>` : ""}</li>`).join("\n        ")}
      </ul>`);

/* Brunch: under the breakfast section where the page has one, or a section of its own. */
function brunch(x, h) {
  const all = places(x, "b"), n = all.length, ps = all.slice(0, x.city ? 6 : 4), any = ps.filter((p) => DAYS[said(p, "b")]).length, daily = ps.filter((p) => said(p, "b") === "d");
  if (n < 2) return "";
  const say = vary(x, "br", [`We found ${num(n)} places ${here(x)} that say on their own websites that they serve brunch.`, `Of the restaurant websites we could read, ${num(n)} ${here(x)} mention brunch.`, `On their own websites, ${num(n)} places ${here(x)} say they serve brunch.`]);
  const more = n > ps.length ? ` These are the ${num(ps.length)} nearest${x.city ? " the center" : ""}.` : "";
  const when = daily.length === ps.length ? "" : daily.length && any > 1 ? ` ${daily.length === 1 ? `${esc(daily[0].n)} has` : `${cap(num(daily.length))} have`} it every day; for the rest, go by the days beside each.` : any === ps.length ? vary(x, "brd", [" The days are the ones each place names.", " Brunch is mostly a weekend meal, so the days they name are beside each."]) : any * 2 >= ps.length ? vary(x, "brd", [" Where a place names the days, they are beside it.", " Not all of them name the days; where one does, they are beside it."]) : " Few give the days, so call first if it is not a weekend.";
  return `
      <h${h}${h === 2 ? ` data-id="${idOf("brunch")}" data-toc="Brunch"` : ` id="${idOf("brunch")}"`}>${esc(`Brunch ${head(x)}`)}</h${h}>
      <p>${say}${more}${when}</p>${rows(x, ps, brunchTag)}${moreHtml(x, "brunch")}`;
}

/* Outdoor seating, where three or more say they have it. */
function patio(x) {
  const all = places(x, "p"), n = all.length, ps = all.slice(0, 6);
  if (n < 3) return "";
  const say = vary(x, "pt", [`${cap(num(n))} places ${here(x)} mention a patio, outdoor tables or a rooftop on their own websites.`, `By their own websites, ${num(n)} places ${here(x)} have tables outside: a patio, a sidewalk or a rooftop.`, `We looked for patios and outdoor tables on restaurants' own websites, and ${num(n)} ${here(x)} have them.`]);
  return `
      <h2 data-id="${idOf("patio")}" data-toc="Outdoor seating">${esc(`Restaurants ${head(x)} with outdoor seating`)}</h2>
      <p>${say}${n > ps.length ? ` These are the ${num(ps.length)} nearest${x.city ? " the center" : ""}.` : ""} ${vary(x, "pt2", ["Others may have some and not say so. Ask when you call, since weather and season decide.", "Weather and season decide when it is open, so ask when you call.", "Many places do not mention it either way, so ask the one you like."])}</p>${rows(x, ps, (p) => (p.h ? R.hoursLine(p.h) : ""))}${moreHtml(x, "patio")}`;
}

/* In a sentence: "Harry's (gastropub, 4-min walk) and Trina's (American, 0.6 miles)". */
const { and } = M;
const few = (x, ps, n, tag) => and(ps.slice(0, n).map((p) => `${p.n} (${[p.c ? low(p.c) : "", x.city ? "" : away(p, x.car), tag ? tag(p) : ""].filter(Boolean).join(", ")})`));
const inOwn = (n) => (n === 1 ? "its own website" : "their own websites");

/* The questions, each asked only where somebody's own site answers it. `kind` are the places whose kitchen is that kind to begin with. */
/* A steakhouse that says "buffet" means a private party's; an Indian or Chinese kitchen means lunch. */
const SPREAD = /Buffet|Indian|Chinese|Asian|Nepalese|Pakistani|Bangladeshi|Pizza|Korean|Sushi|Japanese|Southern|Soul|Brazilian|Thai|Vietnamese|Vegetarian|Filipino|Comfort/;
const ANS = {
  brunch: (x, kind) => {
    const ps = places(x, "b"), more = kind.filter((p) => !ps.some((q) => q.n === p.n));
    if (!ps.length && more.length < 2) return null;
    const own = ps.length ? `${few(x, ps, 3, (p) => (DAYS[said(p, "b")] ? DAYS[said(p, "b")].toLowerCase().replace("saturdays", "Saturdays").replace("sundays", "Sundays") : ""))} ${ps.length === 1 ? "says" : "say"} so on ${inOwn(ps.slice(0, 3).length)}.` : "";
    return `${own}${more.length ? `${own ? " " : ""}${own ? "Listed as breakfast and brunch houses:" : "The nearest listed as breakfast and brunch houses are"} ${few(x, more, own ? 2 : 3)}.` : ""}`;
  },
  patio: (x) => { const ps = places(x, "p"); return ps.length ? `${few(x, ps, 3)} ${ps.length === 1 ? "mentions" : "mention"} a patio or outdoor tables on ${inOwn(Math.min(3, ps.length))}. ${vary(x, "pq", ["Most places do not say either way, so ask the one you like.", "Others may have some without saying so."])}` : null; },
  buffet: (x, kind) => { const ps = once([...kind, ...places(x, "u").filter((p) => SPREAD.test(p.c))]); return ps.length ? `${ps.length === 1 ? "One we could confirm:" : "Yes, by how they describe themselves:"} ${few(x, ps, 3)}. Many buffets run at lunch or on some days only, so call first.` : null; },
};
/* Under a page's halal or vegan places: the other kitchens around that say they serve it. */
function also(x, k, skip = []) {
  const ps = places(x, k === "vegan" ? "v" : "h").filter((p) => !skip.some((q) => q.n === p.n)), n = ps.length, one = n === 1, w = k === "vegan" ? "vegan or vegetarian dishes" : "halal food";
  return !n ? "" : `
      <p>${n > 3 ? `${cap(num(n))} other kitchens ${here(x)} say on their own websites that they serve ${w}, among them ${ps.slice(0, 3).length ? and(ps.slice(0, 3).map((p) => `${link(p)} (${[p.c ? esc(low(p.c)) : "", x.city ? "" : esc(away(p, x.car))].filter(Boolean).join(", ")})`)) : ""}.`
    : `${and(ps.map((p) => `${link(p)} (${[p.c ? esc(low(p.c)) : "", x.city ? "" : esc(away(p, x.car))].filter(Boolean).join(", ")})`))} ${one ? "says" : "say"} on ${inOwn(n)} that ${one ? "it serves" : "they serve"} ${w} too.`}</p>`;
}
module.exports = { also, SAYS, said, places, brunch, patio, few, inOwn, ANS };
