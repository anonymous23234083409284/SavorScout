/* What a "What to eat when…" guide shows.
 *
 * Until December 2026 each one was an essay with a search button. Now it opens
 * with the choice (if this is you, do that), a table of the kinds of place that
 * suit the moment, and something counted from open listings: who is open at that
 * hour, who calls itself cheap, how many people the room holds. Then it points
 * to the pages for the places where the situation happens: a hospital for the
 * end of a night shift, a campus for finals week.
 *
 * The choices and tables are written by hand (data/sit-cards). The layouts are
 * in lib/sit-archetypes.js.
 */
const fs = require("fs");
const path = require("path");
const { esc, isParked, isNoindexed, MERGED } = require("./page");
const M = require("./modules");
const R = require("./around");
const { STATS, kindWord } = require("./dish");
const RANK = require("./city-ranks");
const { KINDS, BROADER } = require("./kinds");
const { CAMPUSES } = require("./campuses");
const { fmt, cap, vary } = M;
const app = (craving) => `/#craving=${encodeURIComponent(craving)}&go=1`;

/* ---- the cards ------------------------------------------------------------- */
const DIR = path.join(__dirname, "..", "data", "sit-cards");
const CARDS = new Map();
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith(".txt")).sort()) {
  let cur = null;
  for (const raw of fs.readFileSync(path.join(DIR, f), "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const bad = () => { throw new Error(`sit-cards: ${f}: cannot read "${line}"`); };
    const parts = (s) => s.split("|").map((t) => t.trim());
    if (line[0] === "@") {
      cur = { slug: line.slice(1).trim(), layout: f.replace(/\.txt$/, ""), ifs: [], rows: [], go: [], cols: null };
      if (CARDS.has(cur.slug)) throw new Error(`sit-cards: ${cur.slug} is in two files`);
      CARDS.set(cur.slug, cur);
    } else if (!cur) bad();
    else if (line[0] === "?") { const p = parts(line.slice(1)); if (p.length < 2 || p.length > 3) bad(); cur.ifs.push({ when: p[0], then: p[1], to: (p[2] || "").split(/\s+/).filter(Boolean) }); }
    else if (line[0] === "=") {
      const p = parts(line.slice(1)); if (p.length < 4 || p.length > 5) bad();
      const [, name, to] = /^(.*?)(?:\s*>([a-z0-9-]+))?$/.exec(p[0]);
      cur.rows.push({ name, to: to || "", cells: p.slice(1) });
    } else {
      const m = /^(pick|h\?|h=|cols|note|date|time|price|seats|book|go):\s*(.+)$/.exec(line);
      if (!m) bad();
      const p = parts(m[2]);
      if (m[1] === "go") cur.go.push({ h: p[0], intro: p[1], spec: p[2] });
      else if (m[1] === "cols") cur.cols = p;
      else if (["note", "date", "h?", "h="].includes(m[1])) cur[m[1]] = m[2].trim();
      else cur[m[1]] = p;
    }
  }
}

/* ---- the choice -------------------------------------------------------------- */
const typo = (t) => String(t).replace(/(^|[\s(])"/g, "$1“").replace(/"/g, "”").replace(/'/g, "’");
const first = (t) => typo(t).replace(/^(“?)([a-zà-ÿ])/, (m, q, c) => q + c.toUpperCase());
const say = (t) => esc(first(t));
const link = (href, t) => `<a href="${href}">${esc(t)}</a>`;
const guideHref = (g) => (g.startsWith("diet:") ? `/diet/${g.slice(5)}` : `/food/${g}`);

function pickHtml(x) {
  const [ask, btn] = x.card.pick;
  const chips = [...new Set(x.card.rows.map((r) => r.to).filter(Boolean))].slice(0, 4);
  return `
      <div class="ss-pick">
        <p class="ss-pick__q">${esc(typo(ask))}</p>
        <p class="ss-pick__go"><a class="ss-btn" href="${esc(app(x.query))}">${esc(typo(btn))}</a></p>${chips.length ? `
        <p class="ss-pick__or"><span>Or go straight to</span> ${chips.map((g) => `<a class="pill" href="${esc(app(cap(x.nameOf(g))))}">${esc(cap(x.nameOf(g)))}</a>`).join(" ")}</p>` : ""}
      </div>`;
}
function choice(x) {
  const links = (to) => (to.length ? ` <span class="go">${to.map((g) => `<a href="${guideHref(g)}">${esc(cap(x.nameOf(g)))}</a>`).join(" · ")}</span>` : "");
  return `
      <h2>${esc(typo(x.card["h?"]))}</h2>
      <dl class="ss-if">
        ${x.card.ifs.map((r) => `<dt>${say(r.when)}</dt>\n        <dd>${say(r.then)}${links(r.to)}</dd>`).join("\n        ")}
      </dl>`;
}
const COLS = ["Place", "Noise", "Getting a table", "The bill", "Order in seconds"];
function table(cols, rows) {
  return `
      <table class="tbl">
        <thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>
${rows.map((r) => `          <tr><th scope="row">${r[0]}</th>${r.slice(1).map((v, i) => `<td data-label="${esc(cols[i + 1])}">${v}</td>`).join("")}</tr>`).join("\n")}
        </tbody>
      </table>`;
}
function compare(x) {
  const cols = x.card.cols || COLS;
  return `
      <h2>${esc(typo(x.card["h="]))}</h2>${table(cols, x.card.rows.map((r) => [r.to ? `<a href="${guideHref(r.to)}">${esc(typo(r.name))}</a>` : esc(typo(r.name)), ...r.cells.map(say)]))}`;
}
const note = (x) => (x.card.note ? `
      <p class="note">${esc(typo(x.card.note))}</p>` : "");

/* ---- which day it falls on ----------------------------------------------------- */
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dow = (d) => (d.getUTCDay() + 6) % 7;
const nth = (y, m, day, n) => { const d = new Date(Date.UTC(y, m, 1)); return new Date(Date.UTC(y, m, 1 + ((day - dow(d) + 7) % 7) + 7 * (n - 1))); };
const HOLIDAY = {
  valentines: ["Valentine’s Day", (y) => new Date(Date.UTC(y, 1, 14))],
  mothers: ["Mother’s Day", (y) => nth(y, 4, 6, 2)],
  fathers: ["Father’s Day", (y) => nth(y, 5, 6, 3)],
  thanksgiving: ["Thanksgiving", (y) => nth(y, 10, 3, 4)],
  christmas: ["Christmas Day", (y) => new Date(Date.UTC(y, 11, 25))],
  newyears: ["New Year’s Eve", (y) => new Date(Date.UTC(y, 11, 31))],
};
function nextTwo(key) {
  const now = new Date(), of = HOLIDAY[key][1], y = now.getUTCFullYear();
  const start = of(y) >= new Date(Date.UTC(y, now.getUTCMonth(), now.getUTCDate())) ? y : y + 1;
  return [start, start + 1].map(of);
}
const FIXED = new Set(["valentines", "christmas", "newyears"]);
function dateHtml(x) {
  if (!x.card.date) return "";
  const [a, b] = nextTwo(x.card.date), name = HOLIDAY[x.card.date][0];
  const d = (t) => `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
  return `
      <p class="note">${FIXED.has(x.card.date) ? `${name} is a ${DAYS[dow(a)]} in ${a.getUTCFullYear()} and a ${DAYS[dow(b)]} in ${b.getUTCFullYear()}.`
    : `${name} is ${d(a)} in ${a.getUTCFullYear()} and ${d(b)} in ${b.getUTCFullYear()}, always a ${DAYS[dow(a)]}.`}</p>`;
}

/* ---- who is open at that moment ---------------------------------------------------- */
const COL = { cat: 17, g: 8, hrs: 12, fl: 14, seats: 15 };
const WEEK = R.PLACES.rows.filter((r) => r[COL.hrs]).map((r) => ({ g: r[COL.g], h: R.spans(r[COL.hrs]) })).filter((p) => p.h);
const label = (g) => cap(kindWord(g) || g.replace(/^diet:/, "").replace(/-food$/, " restaurants").replace(/-/g, " "));
const pct = (a, b) => Math.round((100 * a) / Math.max(1, b));
const share = (a, b) => (a && (100 * a) / b < 1 ? "under 1%" : `${pct(a, b)}%`);
const MIN_KNOWN = 25;
function openThen(d, q) {
  const by = new Map(), all = [0, 0];
  for (const p of WEEK) {
    const today = p.h[d], y = p.h[(d + 6) % 7];
    if (today === null || (q < 28 && y === null)) continue;
    const open = today.some(([a, b]) => q >= a && q < b) || !!(y && y.some(([a, b]) => b > 96 && q < b - 96));
    all[0] += open; all[1] += 1;
    if (!p.g) continue;
    const v = by.get(p.g) || [0, 0]; v[0] += open; v[1] += 1; by.set(p.g, v);
  }
  return { by, all };
}
function moment(x) {
  if (!x.card.time) return "";
  const [when, h, kinds] = x.card.time, [, dayName, hh, mm] = /^(\w+) (\d+):(\d+)$/.exec(when);
  const d = dayName === "holiday" ? dow(nextTwo(x.card.date)[0]) : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(dayName);
  if (d < 0) throw new Error(`sit-cards: ${x.s}: day "${dayName}"`);
  const q = Number(hh) * 4 + Math.round(Number(mm) / 15), { by, all } = openThen(d, q);
  const rows = kinds.split(/\s+/).map((g) => ({ g, v: by.get(g) })).filter((r) => r.v && r.v[1] >= MIN_KNOWN).map((r) => ({ ...r, s: r.v[0] / r.v[1] })).sort((a, b) => b.s - a.s);
  if (rows.length < 3) return "";
  const at = `${R.clock(q)} on a ${DAYS[d]}`, best = rows[0], worst = rows[rows.length - 1];
  const lead = best.s < 0.12 ? `Hardly anything: even ${low(best.g)}, the likeliest here, are open only ${share(...best.v)} of the time.`
    : best.s - worst.s < 0.12 ? `There is not much between them: ${share(...worst.v)} to ${share(...best.v)} are open.`
    : vary({ slug: x.s }, "t", [
      `${cap(low(best.g))} are the safest guess and ${low(worst.g)} the riskiest.`,
      `Start with ${low(best.g)}. Call first if you have your heart set on ${low(worst.g)}.`,
      `${cap(low(best.g))} are the most likely to be open, ${low(worst.g)} the least.`]);
  x.counted = true;
  return `
      <h2>${esc(typo(h.replace("{day}", DAYS[d])))}</h2>
      <p>${esc(lead)} Across every kind of place, ${share(...all)} are open at ${esc(at)}.</p>${table(["Kind of place", `Open at ${at}`, "How many we checked"],
    rows.map((r) => [link(`/food/${r.g}`, label(r.g)), `<strong>${share(...r.v)}</strong>`, fmt(r.v[1])]))}
      <p class="note">From the places on this site that post their own hours. A posted closing time is when the door closes; the kitchen can stop earlier.</p>`;
}
const PROPER = /^(Mexican|Chinese|Indian|Thai|Japanese|Korean|Vietnamese|Italian|Mediterranean|Greek|French|American|Ethiopian|Turkish|Lebanese|Persian|Nepali|Filipino|Peruvian|Southern|Tex)/;
const low = (g) => { const l = label(g); return PROPER.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1); };

/* ---- who calls itself cheap, or not ------------------------------------------------- */
function price(x) {
  if (!x.card.price) return "";
  const [h, way, kinds] = x.card.price, hi = way === "high";
  const rows = kinds.split(/\s+/).map((g) => ({ g, p: STATS[g] && STATS[g].price })).filter((r) => r.p)
    .map((r) => ({ ...r, n: r.p.reduce((a, b) => a + b, 0) })).filter((r) => r.n >= 20)
    .map((r) => ({ ...r, s: (hi ? r.p[2] + r.p[3] : r.p[0]) / r.n })).sort((a, b) => b.s - a.s);
  if (rows.length < 3) return "";
  x.counted = true;
  const nm = (g) => (STATS[g].by === "name" ? `Places named for ${x.nameOf(g)}` : label(g));
  return `
      <h2>${esc(typo(h))}</h2>
      <p>The share of each that puts ${hi ? "$$$ or $$$$" : "a single $"} on its own website. The sign is theirs: use it to compare kinds of place, not to guess a bill.</p>${table(["Kind of place", hi ? "Say $$$ or $$$$" : "Say $", "Say $$", hi ? "Say $" : "Say $$$ or more"],
    rows.map((r) => [link(guideHref(r.g), nm(r.g)), `<strong>${share(hi ? r.p[2] + r.p[3] : r.p[0], r.n)}</strong>`, share(r.p[1], r.n), share(hi ? r.p[0] : r.p[2] + r.p[3], r.n)]))}`;
}

/* ---- how big the room is -------------------------------------------------------------- */
const SEATS = new Map();
for (const r of R.PLACES.rows) if (r[COL.seats] && r[COL.g]) SEATS.set(r[COL.g], [...(SEATS.get(r[COL.g]) || []), r[COL.seats]]);
function seats(x) {
  if (!x.card.seats) return "";
  const [h, kinds] = x.card.seats;
  const rows = kinds.split(/\s+/).map((g) => ({ g, a: (SEATS.get(g) || []).slice().sort((p, q) => p - q) })).filter((r) => r.a.length >= 20)
    .map((r) => ({ ...r, mid: r.a[r.a.length >> 1], big: r.a.filter((v) => v >= 150).length })).sort((a, b) => b.mid - a.mid);
  if (rows.length < 3) return "";
  x.counted = true;
  const t = rows[0], b = rows[rows.length - 1];
  return `
      <h2>${esc(typo(h))}</h2>
      <p>Florida records how many seats each restaurant is licensed for, so its rooms can be compared. The typical ${esc(singular(t.g))} there seats ${fmt(t.mid)}; the typical ${esc(singular(b.g))}, ${fmt(b.mid)}.</p>${table(["Kind of place", "Seats, typically", "With 150 or more", "Rooms counted"],
    rows.map((r) => [link(`/food/${r.g}`, label(r.g)), `<strong>${fmt(r.mid)}</strong>`, share(r.big, r.a.length), fmt(r.a.length)]))}
      <p class="note">The median, from state inspection records for the Florida places on this site; we have no seat counts for other states. A very low number usually means a kind of place that is mostly takeout.</p>`;
}
const singular = (g) => low(g).replace(/^coffee shops and cafés$/, "coffee shop").replace(/^buffet restaurants$/, "buffet").replace(/ies$/, "y").replace(/(restaurant|shop|place|house|diner|deli|buffet|bar|steakhouse|gastropub|bagel shop)s$/, "$1").replace(/s$/, "");

/* ---- who says it takes bookings ---------------------------------------------------------- */
const BOOK = new Map();
for (const r of R.PLACES.rows) if (r[COL.g]) { const v = BOOK.get(r[COL.g]) || [0, 0]; v[0] += r[COL.fl] & 8 ? 1 : 0; v[1] += 1; BOOK.set(r[COL.g], v); }
function book(x) {
  if (!x.card.book) return "";
  const [h, kinds] = x.card.book;
  const rows = kinds.split(/\s+/).map((g) => ({ g, v: BOOK.get(g) })).filter((r) => r.v && r.v[1] >= 200).sort((a, b) => b.v[0] / b.v[1] - a.v[0] / a.v[1]);
  if (rows.length < 3) return "";
  x.counted = true;
  return `
      <h2>${esc(typo(h))}</h2>
      <p>Only places that state it on their own site are counted, so the real shares are higher. The order is the useful part: where bookings are normal, and where you should expect to walk in.</p>${table(["Kind of place", "Say they take bookings", "Places counted"],
    rows.map((r) => [link(`/food/${r.g}`, label(r.g)), `<strong>${share(...r.v)}</strong>`, fmt(r.v[1])]))}`;
}

/* ---- the pages where it happens ------------------------------------------------------------ */
const POINTS = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "near-points.json"), "utf8"));
const VEN = new Map(POINTS.map((p) => [`near/${p.s}`, p]));
const CAMP = new Map(CAMPUSES.map((c) => [`campus/${c.s}`, c]));
const RANGE = { w20: "within a 20-minute walk", d10: "within a 10-minute drive", d15: "within a 15-minute drive", d20: "within a 20-minute drive" };
const W = { w5: 0, w10: 1, w15: 2, w20: 3 };
const WORD = { late: "open to 11 PM or later", mid: "open to midnight or later", early: "open by 7 AM", res: "say they take bookings", h24: "never close" };
const CITY_WORD = {
  ind: (r) => `${Math.round(100 * r.v)}% independent`, div: (r) => `scores ${r.v.toFixed(1)}`, late: (r) => `${fmt(r.v)} late places on a few blocks`, lateShare: (r) => `${Math.round(100 * r.v)}% open to 11 PM`, mid: (r) => `${fmt(r.v)} open to midnight or later`,
  h24: (r) => `${fmt(r.v)} never close`, sun: (r) => `${Math.round(100 * r.v)}% open Sundays`, pocket: (r) => `${fmt(r.v)} in one pocket`, stop: (r) => `${fmt(r.v)} around one stop`, walk: (r) => `${fmt(r.v)} in a 10-minute walk`,
};
const LISTED = 8;
/* The most, but spread out: one to a city and two to a state, so the list is some use outside Manhattan. */
function spread(rows, where, n = LISTED) {
  const c = new Set(), st = new Map(), out = [];
  for (const r of rows) {
    const [city, state] = where(r);
    if (c.has(`${city}|${state}`) || (st.get(state) || 0) >= 2) continue;
    c.add(`${city}|${state}`); st.set(state, (st.get(state) || 0) + 1); out.push(r);
    if (out.length === n) break;
  }
  return out;
}
/* Ranked over every page there is a count for, so that "the most" is true. A page that is not on the site, or is kept out
   of search, has its name in the list and no link; when that is most of a list, the list goes. */
const hrefOf = (p) => (isParked(p) || isNoindexed(p) ? "" : p);
const isCity = (s) => RANK.CITY.has(s) && !MERGED.pages[`/eat/${s}`];
function goTo(x) {
  return x.card.go.map(({ h, intro: said, spec }) => {
    let intro = said;
    const [what, m] = spec.split(/\s+/);
    let items = [], more = "";
    if (what === "city") {
      const list = RANK.top(m, 60).filter((r) => isCity(r.s));
      items = spread(list, (r) => [r.city.c, r.city.r]).map((r) => [hrefOf(`/eat/${r.s}`), `${r.city.c}, ${r.city.r}`, CITY_WORD[m](r)]);
      if (RANK.PAGE && RANK.PAGE[m] && !isParked(`/rankings/${RANK.PAGE[m]}`)) more = `<a href="/rankings/${RANK.PAGE[m]}">See the whole ranking</a>`;
    } else if (what.startsWith("dish:")) {
      const g = what.slice(5), s = STATS[g];
      items = (s ? s.top : []).filter(([c]) => isCity(c)).slice(0, LISTED).map(([c, n]) => [hrefOf(`/eat/${c}`), `${RANK.CITY.get(c).c}, ${RANK.CITY.get(c).r}`, `${fmt(n)} places`]);
      more = `<a href="${guideHref(g)}">How to pick a good one</a>`;
    } else {
      const kinds = new Set(what.startsWith("near:") ? what.slice(5).split("+") : []);
      const rows = [];
      for (const [key, p] of Object.entries(R.AROUND.pages)) {
        const v = kinds.size ? VEN.get(key) : CAMP.get(key);
        if (!v || (kinds.size && !kinds.has(v.k)) || MERGED.pages[`/${key}`]) continue;
        const n = m in W ? p.w && p.w[W[m]] : p[m];
        if (n) rows.push({ key, v, n, how: p.how });
      }
      rows.sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
      const at = (r) => [r.v.c, r.v.r];
      /* One yardstick to a list: on foot where enough of these pages are walkable, by car where they are not. */
      const how = m in W ? "" : ["w20", "d10", "d15"].find((k) => spread(rows.filter((r) => r.how === k), at).length >= LISTED) || "";
      items = spread(how ? rows.filter((r) => r.how === how) : rows, at).map((r) => [hrefOf(`/${r.key}`), `${(r.v.short && r.v.short[0]) || r.v.n.split(";")[0]}`, m in W || m === "n" ? `${fmt(r.n)} places` : `${fmt(r.n)} ${WORD[m]}`, `${r.v.c}, ${r.v.r}`]);
      if (how && !/walk|drive/i.test(intro)) intro = `${intro} Counted ${RANGE[how]}.`;
      if (kinds.size) more = [...new Set([...kinds].map((k) => (isParked(`/near/${KINDS[k].hub}`) ? BROADER[k] : k)).filter(Boolean))].map((k) => `<a href="/near/${KINDS[k].hub}">All ${esc(KINDS[k].crumb.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase()))}</a>`).join(" · ");
      else more = `<a href="/campus/">Find your campus</a>`;
    }
    const out = items.filter(([href]) => href).length;
    if (process.env.GOTO) console.log(`${out}/${items.length} ${out < 4 || out < 0.6 * items.length ? "DROPPED" : ""} ${x.s}: ${h} [${items.map(([p, n]) => (p ? n : `(${n})`)).join(", ")}]`);
    if (out < 4 || out < 0.6 * items.length) return "";
    return `
      <h2>${esc(typo(h))}</h2>
      <p>${esc(typo(intro))}</p>
      <ul class="spots">
        ${items.map(([href, name, n, at]) => `<li>${href ? `<a href="${href}"><strong>${esc(name)}</strong></a>` : `<strong>${esc(name)}</strong>`}${at ? ` <span class="addr">${esc(at)}</span>` : ""} <span class="go">${esc(n)}</span></li>`).join("\n        ")}
      </ul>${more ? `
      <p>${more}</p>` : ""}`;
  }).filter(Boolean).join("\n");
}

function situation(x, { nameOf }) {
  const card = CARDS.get(x.s);
  return card ? { ...x, card, nameOf } : null;
}
module.exports = { CARDS, situation, pickHtml, choice, compare, note, dateHtml, moment, price, seats, book, goTo, typo, table, spread };
