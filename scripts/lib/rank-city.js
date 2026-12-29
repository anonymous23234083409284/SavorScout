/* The city rankings at /rankings/, one page for each question a list of
 * restaurants cannot answer: where the chains are not, where the menu is
 * longest, who stays up, which blocks are packed, which centers you can walk,
 * what is outside the terminal, which campuses sit in the middle of it all,
 * who is the capital of what, and which stop to get off at.
 *
 * Each has its own measure, its own table and its own second half; what they
 * share is the source (data/city-stats.json, around.json, dish-stats.json,
 * college-cities.json: confirmed-open places only) and the way a row looks.
 * A city's rank here is the rank its own page quotes (lib/city-ranks.js).
 *
 * Every count that is compared leaves out places only a local inspection file
 * proves open (`even` in lib/city-ranks.js), so no city ranks higher for
 * publishing its paperwork; `proof` says which of the notes in
 * make-ranking-pages.js a page carries.
 */
const fs = require("fs");
const path = require("path");
const { esc } = require("./page");
const M = require("./modules");
const { STATS, CITY, LIVE_CITIES, TABLES, PAGE, even } = require("./city-ranks");
const { cells, line, nth, streetsOf, off, mi, pct, foodName, kindsOf } = require("./city");
const { AROUND, aroundFor } = require("./around");
const { LIVE_VENUES } = require("./venue-counts");
const { BY_SLUG, miles } = require("./neighbours");
const { W, T, find, fmt, num, and, cap, plural, low, tillWords } = M;

const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", f), "utf8"));
const COLLEGE = read("college-cities.json").cities, MAPS = read("block-maps.json"), DISH = read("dish-stats.json");
const DISHES = new Map(fs.readdirSync(path.join(__dirname, "..", "data")).filter((f) => /^dishes.*\.js$/.test(f)).flatMap((f) => require(`../data/${f}`)).map((d) => [d.s, d]));

const place = (s) => `${CITY.get(s).c}, ${CITY.get(s).r}`;
const cityA = (s, t) => `<a href="/eat/${s}">${esc(t || place(s))}</a>`;
const cityOnly = (s) => CITY.get(s).c;
const live = new Set(LIVE_CITIES.map((c) => c.s));
const ctx = (s) => ({ city: CITY.get(s), C: STATS[s], name: CITY.get(s).c });
const wholePct = (v) => `${Math.round(v * 100)}%`;
const around = (k) => (k ? `around ${streetsOf(k)}` : "");

/* ---- the table every ranking shares --------------------------------------------- */
/* Rank, name with a second line, one bar from a single baseline with its value at the tip. Rows carry their own rank. */
function rankTable(rows, { noun, head, sub }) {
  const max = Math.max(...rows.map((r) => r.v)) || 1;
  return `
      <table class="rank-tbl">
        <thead><tr><th scope="col">Rank</th><th scope="col" class="sch-h"${sub ? ` data-sub="${esc(sub)}"` : ""}>${esc(noun)}</th><th scope="col">${head}</th></tr></thead>
        <tbody>
${rows.map((r) => `          <tr><td class="rk">${r.tied ? "T-" : ""}${r.rank}</td><th scope="row" class="sch">${r.a}${r.small ? `<small>${r.small}</small>` : ""}</th><td class="ct"><span class="bar">${r.v > 0 ? `<i style="width:${((66 * r.v) / max).toFixed(1)}%"></i>` : ""}<b>${esc(r.show)}</b></span></td></tr>`).join("\n")}
        </tbody>
      </table>`;
}
/* Ranks where ties share a place and the next one skips ahead: 1, 2, 2, 4. */
function ranked(list, v) {
  const rows = list.slice().sort((a, b) => v(b) - v(a) || (a.key || "").localeCompare(b.key || ""));
  rows.forEach((r, i) => { r.v = v(r); r.rank = i && r.v === rows[i - 1].v ? rows[i - 1].rank : i + 1; });
  const n = new Map();
  rows.forEach((r) => n.set(r.rank, (n.get(r.rank) || 0) + 1));
  rows.forEach((r) => { r.tied = n.get(r.rank) > 1; });
  return rows;
}
/* The rows of one measure in lib/city-ranks.js, dressed for the table. */
const measure = (k, n, show, small, keep = () => true) => ranked(TABLES[k].rows.filter((r) => keep(STATS[r.s], r.s)).map((r) => ({ key: r.s, s: r.s, val: r.v })), (r) => r.val).slice(0, n)
  .map((r) => ({ ...r, a: cityA(r.s), show: show(r.val, STATS[r.s]), small: small(STATS[r.s], r.s) }));
const h = (t, intro) => `
      <h2>${esc(t)}</h2>${intro ? `
      <p>${intro}</p>` : ""}`;
const ul = (lis) => `
      <ul>
${lis.map((l) => `        <li>${l}</li>`).join("\n")}
      </ul>`;

/* ---- the block maps -------------------------------------------------------------- */
/* A few blocks drawn from the street map, with every confirmed place on them. The dots the page is about are orange. */
let mapNo = 0;
function blockMap(m, late) {
  const id = `bm${++mapNo}`, dots = m.dots.split(" ").map((d) => d.split(".").map(Number));
  const on = (f) => (late ? f & 2 : f & 1), d = (want) => dots.filter((q) => !!on(q[2]) === want).map(([x, y]) => `M${x} ${y}h0`).join("");
  const names = m.names.map((q) => q.slice());
  if (names.length === 2 && Math.abs(names[0][2] - names[1][2]) < 24 && Math.abs(names[0][1] - names[1][1]) < 150) names[1][2] += names[1][2] >= names[0][2] ? 26 : -26;
  const label = `${m.n} places to eat within a third of a mile of ${m.st.join(" and ")} in ${cityOnly(m.s)}, ${late ? `${m.late} of them open to 11 PM or later` : `${m.ind} of them not part of a chain`}`;
  return `<svg viewBox="0 0 400 400" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg"><path class="r2" d="${m.small}"/><path class="r1" d="${m.big}"/><circle class="ring" cx="200" cy="200" r="157"/><g class="k"><path id="${id}c" d="${d(false)}"/></g><use class="c" href="#${id}c"/><g class="u"><path id="${id}" d="${d(true)}"/></g><use class="o" href="#${id}"/>${names.map(([t, x, y]) => `<text class="n" x="${Math.min(330, Math.max(70, x))}" y="${Math.min(388, Math.max(20, y))}">${esc(t)}</text>`).join("")}</svg>`;
}
/* The map recounts from a rounded middle and can be a place or two off: the table's own count is the one to print. */
const own = (m, late) => {
  const k = late ? STATS[m.s].lp : even(STATS[m.s]).pk.find((x) => String(x[0]) === String(m.st));
  if (!k || String(k[0]) !== String(m.st)) return m;
  return late ? { ...m, late: k[1] } : { ...m, n: k[1], ind: k[2], late: k[3] };
};
function maps(list, late, extra) {
  return `
      <p class="bm-key"><span class="bk bk--o"></span>${late ? "Open to 11 PM or later, most nights" : "Not part of a chain"} <span class="bk bk--c"></span>${late ? "Closes earlier, or posts no hours" : "Chain"} <span class="bk bk--r"></span>A third of a mile from the middle</p>
      <div class="bm-grid">
${list.map((m) => own(m, late)).map((m, i) => `        <figure class="bm">
          <h3>${i + 1}. ${esc(m.st.join(" and "))}, ${cityA(m.s, cityOnly(m.s))}</h3>
          ${blockMap(m, late)}
          <figcaption>${late ? `${fmt(m.late)} of the ${fmt(m.n)} places here are open to 11 PM or later most nights.` : `${fmt(m.n)} places, ${fmt(m.ind)} of them not part of a chain and ${m.late ? `${fmt(m.late)} open to 11 PM or later` : "none posting hours past 11 PM"}.`}</figcaption>
          ${extra(m)}
        </figure>`).join("\n")}
      </div>
      <p class="note">Streets &copy; <a href="https://www.openstreetmap.org/copyright" rel="nofollow noopener">OpenStreetMap contributors</a>.</p>`;
}
const three = (s, ex, when) => {
  const ps = cells(ctx(s), ex).slice(0, 3);
  return ps.length ? `<ul class="spots">${ps.map((p) => line({ ...p, x: undefined }, when ? cap(tillWords(p).replace(/^to /, "open to ")) : "")).join("")}</ul>` : "";
};

/* ---- the pages ------------------------------------------------------------------- */
const PAGES = [];
const add = (p) => PAGES.push(p);

/* Where the chains are not. */
{
  const small = (C) => { const E = even(C); return `${fmt(E.ind)} of ${fmt(E.n)} places${E.pk.length ? ` · thickest ${esc(around(E.pk.slice().sort((a, b) => b[2] - a[2])[0]))}` : ""}`; };
  const rows = measure("ind", 40, wholePct, small), big = measure("ind", 20, wholePct, small, (C) => even(C).n >= 800), all = TABLES.ind.rows, last = all.slice(-12).reverse();
  const best = (C) => C.st.filter((k) => k[1] >= 6).sort((a, b) => b[2] / b[1] - a[2] / a[1] || b[1] - a[1])[0];
  add({
    s: PAGE.ind, name: "Fewest chains", q: "Which U.S. cities have the fewest chain restaurants?", lead: `#1: ${place(rows[0].s)}, ${rows[0].show} independent`,
    title: ["U.S. Cities With the Fewest Chain Restaurants, Ranked", "Cities With the Fewest Chain Restaurants"],
    desc: [`${rows[0].show} of the places to eat in ${place(rows[0].s)} are independent, the most of ${all.length} U.S. cities. See the top 40, the big cities, and where chains take over.`],
    lede: `${cityOnly(rows[0].s)}, where ${rows[0].show} of the places to eat are independent. ${place(rows[1].s)} (${rows[1].show}) and ${place(rows[2].s)} (${rows[2].show}) come next. In the typical city it is ${wholePct(TABLES.ind.median)}, and in ${place(last[0].s)} it is ${wholePct(last[0].v)}.`,
    body: `${h(`The 40 most independent of ${all.length} cities`, "The share of confirmed-open places that are not part of a chain, and the blocks where the independents gather.")}${rankTable(rows, { noun: "City", head: "Independent", sub: "where" })}
${h("Big cities only", "A small old town center can keep chains out more easily than a city of a thousand restaurants can. Among the cities with 800 places or more here:")}${rankTable(big, { noun: "City", head: "Independent", sub: "where" })}
${h("Staying in a chain town?", "These twelve have the smallest share of independents. Where one street clearly beats the odds, we name it.")}${ul(last.map((r) => { const C = STATS[r.s], b = best(C); return `${cityA(r.s)}: ${wholePct(r.v)} independent.${b && b[2] / b[1] >= r.v + 0.15 ? ` Try ${esc(b[0])}, where ${b[2]} of ${b[1]} are not chains.` : ""}`; }))}`,
    how: ["<strong>A chain</strong> is a place on a brand's own store list, or one whose name turns up at 15 or more addresses across the country. A name many unrelated restaurants share, like China Wok, does not count as one.", `<strong>A city</strong> is ranked when we can confirm at least 100 places open with that city in their address. ${all.length} cities have that many.`],
    items: rows, credit: "",
  });
}

/* The longest menu. */
{
  const kinds = (C) => C.cu.filter((k) => !/^(Coffee|American|Fast food)$/.test(k[0])).slice(0, 3).map((k) => low(k[0]));
  const small = (C) => `${C.kinds} kinds of food · most common: ${esc(and(kinds(C)))}`;
  const v1 = (v) => v.toFixed(1), rows = measure("div", 30, v1, small), little = measure("div", 12, v1, small, (C) => C.n < 400), all = TABLES.div.rows, last = all.slice(-10).reverse();
  add({
    s: PAGE.div, name: "Most varied food", q: "Which U.S. city has the most varied food?", lead: `#1: ${place(rows[0].s)}, diversity index ${rows[0].show}`,
    title: ["The Most Diverse Food Cities in the U.S., Ranked", "Most Diverse Food Cities in the U.S."],
    desc: [`${rows[1].show === rows[0].show ? `${place(rows[0].s)} and ${place(rows[1].s)} have` : `${place(rows[0].s)} has`} the most varied food of ${all.length} U.S. cities by cuisine diversity index. See the top 30 and the small cities that beat big ones.`],
    lede: rows[1].show === rows[0].show
      ? `${place(rows[0].s)} and ${place(rows[1].s)}, level at ${rows[0].show}: a mix as varied as ${Math.round(rows[0].val)} equally common cuisines would be. ${place(rows[2].s)} (${rows[2].show}) is next; the typical city scores ${v1(TABLES.div.median)}.`
      : `${cityOnly(rows[0].s)}. Its mix of restaurants is as varied as ${Math.round(rows[0].val)} equally common cuisines would be. ${place(rows[1].s)} (${rows[1].show}) and ${place(rows[2].s)} (${rows[2].show}) are next; the typical city scores ${v1(TABLES.div.median)}.`,
    body: `${h("What the number means", "A city could have a thousand restaurants and still offer you the same four dinners. The cuisine diversity index counts how many equally common kinds of food would give a city the mix it has. A town of nothing but pizza and burger places scores 2. One where every kitchen in the world has an equal share scores in the hundreds, and no city does.")}
${h(`The 30 most varied of ${all.length} cities`)}${rankTable(rows, { noun: "City", head: "Diversity index", sub: "kinds" })}
${h("What the leaders have more of", "Kinds of food far more common there than in the rest of the country.")}${ul(rows.filter((r) => STATS[r.s].hi.filter((k) => k[1] >= 5).length).slice(0, 8).map((r) => `${cityA(r.s)}: ${esc(and(STATS[r.s].hi.filter((k) => k[1] >= 5).slice(0, 3).map(([l, n, t]) => `${foodName(l)} (${n} places, ${t >= 10 ? Math.round(t) : t} times the national share)`)))}`))}
${h("Small cities, long menus", "You do not need a metropolis. Among cities where we can confirm fewer than 400 places:")}${rankTable(little, { noun: "City", head: "Diversity index", sub: "kinds" })}
${h("Where a few foods do most of the work", "The lowest scores belong to cities where one or two kinds of food lead everything else.")}${ul(last.map((r) => { const C = STATS[r.s], lab = C.cu.filter((k) => k[0] !== "Coffee").slice(0, 2), total = C.n; return `${cityA(r.s)}: ${v1(r.v)}. ${esc(cap(and(lab.map(([l, n]) => `${kindsOf(l)} are ${pct(n, total)}% of its places`))))}.`; }))}`,
    how: ["<strong>The index</strong> is the exponential of the Shannon entropy of the city's restaurant types, a measure ecologists use to compare how varied two forests are.", `<strong>A city</strong> is ranked when we can confirm at least 150 places open there. A place whose type we do not know is left out of the index.`],
    items: rows, credit: "",
  });
}

/* Who stays up. */
{
  const small = (C) => `${esc(around(C.lp[0] && [C.lp[0]]))} · ${fmt(C.late)} citywide, ${fmt(C.mid)} past midnight`;
  const show = (v) => fmt(v), rows = measure("late", 40, show, small), little = measure("late", 12, show, small, (C) => C.n < 300), all = TABLES.late.rows;
  const clock = LIVE_CITIES.filter((c) => STATS[c.s] && STATS[c.s].h24 >= 3).map((c) => ({ s: c.s, n: STATS[c.s].h24 })).sort((a, b) => b.n - a.n).slice(0, 10);
  const lp = (s) => STATS[s].lp;
  add({
    s: PAGE.late, name: "Late-night food", q: "Which U.S. cities are best for late-night food?", lead: `#1: ${place(rows[0].s)}, ${rows[0].show} late places on a few blocks`,
    title: ["The Best U.S. Cities for Late-Night Food, Ranked", "Best U.S. Cities for Late-Night Food"],
    desc: [`${place(rows[0].s)} has ${rows[0].show} places open past 11 PM within a third of a mile. ${all.length} U.S. cities ranked by late-night food on foot, with maps of the best blocks.`],
    lede: `At eleven at night, what matters is whether the next place is open too. ${place(rows[0].s)} has the most: ${rows[0].show} places open to 11 PM or later within a third of a mile, ${around([lp(rows[0].s)[0]])}. ${place(rows[1].s)} (${rows[1].show}) and ${place(rows[2].s)} (${rows[2].show}) are next.`,
    body: `${h("The blocks that stay up", "The best late-night spot in each of the twelve cities at the top, and three places to try in each.")}${maps(MAPS.late, true, (m) => three(m.s, (lp(m.s) || [0, 0, 0, 0, 0, []])[5], true))}
${h("The top 40", `Places open to 11 PM or later at least four nights a week, counted in the busiest third of a mile of each city.`)}${rankTable(rows, { noun: "City", head: "Late places<span class=\"lbl\"> on its best few blocks</span>", sub: "where" })}
${h("Smaller cities that stay up", "Fewer than 300 places in the whole city, and still a spot to go after the game or the last shift:")}${rankTable(little, { noun: "City", head: "Late places<span class=\"lbl\"> on its best few blocks</span>", sub: "where" })}
${clock.length ? `${h("Where someone is always open", "The most places posting 24-hour service. Many are diners, donut shops and drive-thrus.")}${ul(clock.map((c) => `${cityA(c.s)}: ${c.n}`))}` : ""}`,
    how: ["<strong>Open late</strong> means the place posts hours to 11 PM or later on at least four nights a week. Kitchens can stop before the door does, so call ahead for anything after midnight.", "<strong>Why not the share of places open late?</strong> Because that favors suburbs with a few dozen drive-thrus. Someone out late on foot needs a second door when the first one is shut.", `<strong>Hours</strong> come from restaurants' own websites and brands' store lists. A place that posts none is not counted as late. ${all.length} cities have enough posted hours to rank.`],
    items: rows, credit: "osm", proof: "hours",
  });
}

/* The packed blocks. */
{
  const per = {}, spots = LIVE_CITIES.filter((c) => STATS[c.s]).flatMap((c) => even(STATS[c.s]).pk.map((k) => ({ s: c.s, key: c.s, k }))).sort((a, b) => b.k[1] - a.k[1]).filter((o) => (per[o.s] = (per[o.s] || 0) + 1) <= 3).slice(0, 50);
  const rows = ranked(spots, (o) => o.k[1]).map((o) => ({ ...o, a: `${esc(streetsOf(o.k))}, ${cityA(o.s, cityOnly(o.s))}`, show: fmt(o.k[1]), small: `${fmt(o.k[2])} not chains${o.k[3] >= 2 ? ` · ${o.k[3]} open late` : ""}${o.k[4].length ? ` · ${esc(o.k[4].slice(0, 2).map(low).join(", "))}` : ""}` }));
  const exOf = (m) => { const k = even(STATS[m.s]).pk.find((q) => q[0].join() === m.st.join()); return k ? k[7] : []; };
  const top = rows[0], other = rows.find((r) => r.s !== top.s);
  add({
    s: PAGE.pocket, name: "Densest blocks", q: "Where are the most restaurants packed onto a few blocks?", lead: `#1: ${streetsOf(top.k)}, ${cityOnly(top.s)}, ${top.show} places`,
    title: ["The Densest Restaurant Blocks in America, Mapped", "America's Densest Restaurant Blocks"],
    desc: [`${top.show} places to eat within a third of a mile: the densest restaurant blocks in America, mapped street by street, with the 50 busiest spots in the country.`],
    lede: `Around ${streetsOf(top.k)} in ${cityOnly(top.s)}, where ${top.show} open places sit within a third of a mile of each other. Outside ${cityOnly(top.s)} the most is ${other.show}, around ${streetsOf(other.k)} in ${place(other.s)}. If a group cannot agree on dinner, these are the places to stand.`,
    body: `${h("The twelve densest spots, drawn", "Each dot is a place to eat, on the street it is on. No city has more than two maps.")}${maps(MAPS.dense, false, (m) => three(m.s, exOf(m)))}
${h("The top 50", "The number of open places within a third of a mile, about a seven-minute walk. No more than three spots for any one city.")}${rankTable(rows, { noun: "Spot", head: "Places<span class=\"lbl\"> within a third of a mile</span>", sub: "what's there" })}`,
    how: ["<strong>A spot</strong> is a circle a third of a mile from its middle to its edge, placed where it holds the most places. Spots in one city do not overlap.", "<strong>The streets</strong> named are the two with the most of those places on them."],
    items: rows.map((r) => ({ name: `${streetsOf(r.k)}, ${place(r.s)}`, s: r.s })), credit: "osm",
  });
}

/* Which centers you can walk. */
{
  const A = (s) => AROUND.pages[`eat/${s}`], walk = LIVE_CITIES.filter((c) => A(c.s) && STATS[c.s]).map((c) => ({ key: c.s, s: c.s }));
  const small = (C, s) => `${fmt(A(s).ev.w[0])} within 5 minutes · ${fmt(A(s).ev.w[3])} within 20`;
  const show = (v) => fmt(v), rows = measure("walk", 40, show, small), little = measure("walk", 12, show, small, (C) => C.n < 200), all = TABLES.walk.rows;
  const car = walk.filter((o) => STATS[o.s].n >= 300 && A(o.s).ev.w[1] <= 8 && STATS[o.s].pk.length).sort((a, b) => STATS[b.s].n - STATS[a.s].n).slice(0, 14);
  const none = walk.filter((o) => A(o.s).ev.w[1] === 0).length;
  add({
    s: PAGE.walk, name: "Walkable centers", q: "In which cities can you eat your way around the center on foot?", lead: `#1: ${place(rows[0].s)}, ${rows[0].show} places within a 10-minute walk`,
    title: ["Most Walkable U.S. City Centers for Food, Ranked", "Most Walkable City Centers for Food"],
    desc: [`From the center of ${place(rows[0].s)}, ${rows[0].show} open places are a 10-minute walk or less. ${fmt(all.length)} U.S. city centers ranked, and the ones where you will need a car.`],
    lede: `Standing in the middle of ${cityOnly(rows[0].s)}, you can walk to ${rows[0].show} open places in 10 minutes. ${place(rows[1].s)} has ${rows[1].show} and ${place(rows[2].s)} ${rows[2].show}. The typical center has ${fmt(TABLES.walk.median)}, and in ${none} of ${fmt(all.length)} cities there is nothing to eat within that walk at all.`,
    body: `${h("The 40 best centers to eat in without a car", "Minutes on foot along real streets and paths, not a circle on a map.")}${rankTable(rows, { noun: "City", head: "Within a 10-minute walk", sub: "5 and 20 minutes" })}
${h("Small cities you can do on foot", "Fewer than 200 places in the whole city, and still plenty near the middle:")}${rankTable(little, { noun: "City", head: "Within a 10-minute walk", sub: "5 and 20 minutes" })}
${car.length ? `${h("Plenty of food, but not at the center", "These cities have hundreds of places to eat and almost none of them near the middle. If you are staying downtown here, this is where to drive.")}${ul(car.map((o) => { const C = STATS[o.s], k = C.pk[0], n = A(o.s).ev.w[1]; return `${cityA(o.s)}: ${fmt(C.n)} places, ${n ? num(n) : "none"} within a 10-minute walk of the center. Head for ${esc(streetsOf(k))}, ${esc(off(k[5], k[6]))}, with ${k[1]}.`; }))}` : ""}`,
    how: ["<strong>The center</strong> is the point where mapmakers write the city's name. Where a city's own restaurants gather somewhere else altogether, we measure from there and say so on its page.", "<strong>The walk</strong> is timed along streets and paths open to people on foot, at 3 miles an hour. A freeway or a river with no bridge counts against a city, as it would against you."],
    items: rows, credit: "osm",
  });
}

/* Outside the terminal. */
{
  /* What is inside the airport is in none of these counts (at_airport() in places/travel-times.py). */
  const air = LIVE_VENUES.filter((v) => v.k === "airport" && v.code && AROUND.pages[`near/${v.s}`]).map((ven) => {
    const A = aroundFor(`near/${ven.s}`);
    return { ven, key: ven.s, A, d: A.ev.d, late: A.late, h24: A.h24 };
  });
  const sit = ({ ven: v, A }) => { const X = { slug: v.s, A, L: A.list, car: true }; return find(X, { w: W.sit, t: T.known, local: true, n: 1 })[0]; };
  const nm = (v) => (v.short && v.short[0] !== v.code && v.short[0]) || v.n;
  const dress = (o) => { const p = sit(o); return { ...o, a: `<a href="/near/${o.ven.s}">${esc(nm(o.ven))}</a>`, show: fmt(o.v), small: `${o.ven.code} · ${fmt(o.d[1])} within 10 minutes${p ? ` · nearest table: ${esc(p.n)}, ${p.d} min` : ""}` }; };
  const rows = ranked(air, (o) => o.d[0]).slice(0, 40).map(dress);
  const late = air.filter((o) => o.A.how === "d10").sort((a, b) => b.late - a.late).slice(0, 10);
  const far = air.filter((o) => o.d[0] <= 0).sort((a, b) => a.d[1] - b.d[1] || a.d[2] - b.d[2]).slice(0, 12);
  add({
    s: "airport-food", name: "Airport food", q: "Which airports have the most food just outside the terminal?", lead: `#1: ${nm(rows[0].ven)}, ${rows[0].show} places within a 5-minute drive`,
    title: ["Airports With the Most Food Near the Terminal, Ranked", "Airports With the Most Food Near the Terminal"],
    desc: [`${nm(rows[0].ven)} has ${rows[0].show} open places within a 5-minute drive of its terminals. ${air.length} U.S. airports ranked, with the closest table to each and who is open late.`],
    lede: `You have landed, you are hungry, and you do not want another terminal sandwich. At ${nm(rows[0].ven)}, ${rows[0].show} open places are within a 5-minute drive of the terminals. ${nm(rows[1].ven)} (${rows[1].show}) and ${nm(rows[2].ven)} (${rows[2].show}) are next. At ${far.length >= 12 ? "a dozen others or more" : num(far.length)}, there is nothing that close.`,
    body: `${h(`The 40 best of ${air.length} airports`, "Drive times start at the terminal doors and follow the road out, without traffic.")}${rankTable(rows, { noun: "Airport", head: "Within a 5-minute drive", sub: "10 minutes" })}
${late.length ? `${h("Landing after eleven", "The most places open to 11 PM or later within 10 minutes of the terminals.")}${ul(late.map((o) => `<a href="/near/${o.ven.s}">${esc(nm(o.ven))}</a>: ${o.late}${o.h24 > 0 ? `, ${num(o.h24)} of them around the clock` : ""}`))}` : ""}
${far.length ? `${h("Eat before you get there", "Nothing we can confirm is within a 5-minute drive of these terminals. Fill up first, or plan on the airport's own food.")}${ul(far.map((o) => `<a href="/near/${o.ven.s}">${esc(nm(o.ven))}</a>: ${o.d[1] > 0 ? `${num(o.d[1])} within 10 minutes` : o.d[2] > 0 ? `${num(o.d[2])} within 15 minutes` : "none within 15 minutes"}`))}` : ""}`,
    how: ["<strong>The clock starts</strong> at the airport's terminal buildings, not at the middle of its runways, so a place across the field counts as far away as it is.", "<strong>Food at the airport itself</strong> is not counted, since you may not be able to reach it without a boarding pass. We go by the address: the airport's own, or one that names a terminal, a concourse or a gate."],
    items: rows.map((r) => ({ name: r.ven.n, url: `/near/${r.ven.s}` })), credit: "osm",
  });
}

/* Campuses in the middle of it. */
{
  const nice = (c) => c.n.replace(/-Main Campus$/, "");
  const all = Object.entries(COLLEGE).filter(([s]) => live.has(s)).map(([s, o]) => ({ s, key: s, ...o, c: o.c.filter(([k]) => BY_SLUG.has(k)) })).filter((o) => o.c.length);
  const many = ranked(all.filter((o) => o.c.length >= 3), (o) => o.n), rows = many.slice(0, 30).map((o) => { const c = BY_SLUG.get(o.c[0][0]); return { ...o, a: cityA(o.s), show: fmt(o.v), small: `${o.c.length} campuses · most by <a href="/campus/${c.s}">${esc(nice(c))}</a>, ${fmt(o.c[0][1])}` }; });
  /* where the campus district is the restaurant district */
  const town = all.filter((o) => STATS[o.s].n >= 60 && STATS[o.s].n < 700).map((o) => ({ ...o, share: Math.min(1, o.n / even(STATS[o.s]).n) })).filter((o) => o.share >= 0.3).sort((a, b) => b.share - a.share).slice(0, 15);
  add({
    s: "college-food-cities", name: "College cities", q: "Which city puts the most food within a walk of its campuses?", lead: `#1: ${place(rows[0].s)}, ${rows[0].show} places near ${rows[0].c.length} campuses`,
    title: ["Best College Cities for Food Near Campus, Ranked", "Best College Cities for Food Near Campus"],
    desc: [`${rows[0].show} open places in ${place(rows[0].s)} are a 10-minute walk or less from a campus. College cities ranked, campus by campus, and the towns where campus is downtown.`],
    lede: `If food matters in where you study, or where you visit someone who does: in ${cityOnly(rows[0].s)}, ${rows[0].show} open places are within a 10-minute walk of at least one of ${rows[0].c.length} campuses. ${place(rows[1].s)} has ${rows[1].show} and ${place(rows[2].s)} ${rows[2].show}.`,
    body: `${h(`Cities with three campuses or more`, "Each place is counted once, however many campuses it is near.")}${rankTable(rows, { noun: "City", head: "Within a 10-minute walk of a campus", sub: "best campus" })}
${h("Campus by campus in the top cities", "Open places within a 10-minute walk of each.")}${rows.slice(0, 6).map((o) => `
      <h3>${cityA(o.s, cityOnly(o.s))} <span class="band">${o.c.length} campuses</span></h3>${ul(o.c.slice(0, 7).map(([k, n]) => `<a href="/campus/${k}">${esc(nice(BY_SLUG.get(k)))}</a>: ${fmt(n)}`))}`).join("")}
${town.length ? `${h("Towns where campus is downtown", "In these smaller places, a big part of everything there is to eat is a short walk from class.")}${ul(town.map((o) => { const c = BY_SLUG.get(o.c[0][0]); return `${cityA(o.s)}: ${fmt(o.n)} of about ${fmt(even(STATS[o.s]).n)} places, ${o.c.length === 1 ? "around" : "most of them around"} <a href="/campus/${c.s}">${esc(nice(c))}</a>`; }))}` : ""}`,
    how: ["<strong>A 10-minute walk</strong> starts at the edge of campus where the map has its outline, and at the middle where it does not, and follows real streets and paths.", "<strong>A campus belongs</strong> to the city in its postal address. Brooklyn, Queens, the Bronx and Staten Island count as New York. Schools that teach only online are left out."],
    items: rows, credit: "osm",
  });
}

/* The capital of each food. */
{
  const FAMILY = [
    ["From Mexico and the Americas", /^(argentinian|brazilian|colombian|cuban|dominican|ecuadorian|guatemalan|haitian|honduran|jamaican|caribbean|mexican|peruvian|puerto-rican|salvadoran|trinidadian|venezuelan|tex-mex|oaxacan)-food$|^(tacos|mariscos|birria|burritos|tamales|fish-tacos|jerk-chicken|cuban-sandwich|empanadas|pupusas|arepas|ceviche)$/],
    ["From Asia", /^(bangladeshi|burmese|cambodian|chinese|cantonese|filipino|indian|indonesian|japanese|korean|laotian|malaysian|mongolian|nepali|pakistani|sichuan|sri-lankan|taiwanese|thai|tibetan|vietnamese|uzbek|hawaiian)-food$|^(sushi|ramen|dim-sum|hot-pot|korean-bbq|teriyaki|banh-mi|poke|dumplings|boba|chaat|dosa|biryani|noodles)$/],
    ["From Europe, the Middle East and Africa", /^(afghan|armenian|egyptian|ethiopian|french|georgian|german|greek|hungarian|irish|israeli|italian|lebanese|mediterranean|moroccan|nigerian|persian|polish|portuguese|russian|spanish|syrian|turkish|ukrainian|west-african|yemeni|halal)-food$|^(kebabs|falafel|tapas|pierogi|gyros|shawarma|pasta|diet:kosher)$/],
    ["American regional", /^(cajun|soul|southern|new-mexican|barbecue|american)-food$|^(bbq|cheesesteak|hot-dogs|oysters|po-boys|chili|deli|diner|hot-chicken|lobster-rolls|crab|smash-burgers|fried-chicken|wings|steak|seafood|brisket|biscuits-and-gravy|meat-and-three|italian-beef)$/],
    ["Morning and sweet", /^(bagels|donuts|bakery|coffee|ice-cream|gelato|dessert|pancakes|beignets|breakfast|shaved-ice|smoothies|acai-bowls|crepes|waffles|frozen-custard|pretzels|matcha|boba)$/],
  ];
  const rows = Object.entries(DISH.guides).map(([g, d]) => {
    if (d.by === "via" || !d.hi) return null;
    const need = d.n >= 400 ? 8 : 5, hi = d.hi.filter((k) => live.has(k[0]) && k[1] >= need).sort((a, b) => b[2] - a[2]);
    if (!hi.length || hi[0][2] < 2.5) return null;
    const diet = g.startsWith("diet:"), dish = DISHES.get(g), name = diet ? cap(g.slice(5).replace(/-/g, " ")) : dish ? dish.n : null;
    return name ? { g, d, hi, name, href: diet ? `/diet/${g.slice(5)}` : `/food/${g}` } : null;
  }).filter(Boolean);
  const used = new Set(), groups = FAMILY.map(([t, rx]) => [t, rows.filter((r) => !used.has(r.g) && rx.test(r.g) && used.add(r.g)).sort((a, b) => b.hi[0][2] - a.hi[0][2])]).filter(([, g]) => g.length);
  const shown = groups.flatMap(([, g]) => g), times = (t) => (t >= 10 ? fmt(Math.round(t)) : t);
  const lead = ["armenian-food", "portuguese-food", "cambodian-food", "new-mexican-food", "lebanese-food"].map((g) => shown.find((r) => r.g === g)).filter(Boolean).slice(0, 3);
  const wins = new Map();
  shown.forEach((r) => wins.set(r.hi[0][0], [...(wins.get(r.hi[0][0]) || []), r]));
  const multi = [...wins.entries()].filter(([, g]) => g.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 10);
  const capName = (n) => cap(n);
  add({
    s: "food-capitals", name: "Food capitals", q: "Which U.S. city is the capital of each kind of food?", lead: lead.length ? `${capName(lead[0].name)}: ${place(lead[0].hi[0][0])}` : `${shown.length} foods, ${wins.size} capitals`,
    title: [`The Food Capitals of America: ${shown.length} Foods, City by City`, `The Food Capitals of America`],
    desc: [`${lead.length ? `${capName(lead[0].name)} in ${place(lead[0].hi[0][0])}, ${low(lead[1] ? lead[1].name : "")} in ${place(lead[1] ? lead[1].hi[0][0] : lead[0].hi[0][0])}: ` : ""}the U.S. city with the most of each kind of food for its size, for ${shown.length} foods.`],
    lede: `New York has more of nearly everything, which tells you little. Ask instead where a food takes up far more of the city than it does of the country, and other names come up: ${lead.map((r) => `${place(r.hi[0][0])} for ${/food$/i.test(r.name) ? r.name.replace(/^[a-z]/, (c) => c.toUpperCase()) : low(r.name)}`).join(", ")}.`,
    body: `${groups.map(([t, g]) => `${h(t)}
      <table class="tbl vf-tbl">
        <thead><tr><th>Food</th><th>Its capital</th><th>Places there</th><th>Also strong</th></tr></thead>
        <tbody>
${g.map((r) => `          <tr><th scope="row"><a href="${r.href}">${esc(capName(r.name))}</a></th><td data-label="Its capital">${cityA(r.hi[0][0])}</td><td data-label="Places there">${r.hi[0][1]}, ${times(r.hi[0][2])} times the national share</td><td data-label="Also strong">${r.hi.slice(1, 3).map((k) => cityA(k[0])).join(", ") || "Nowhere close"}</td></tr>`).join("\n")}
        </tbody>
      </table>`).join("\n")}
${multi.length ? `${h("Cities that lead in more than one")}${ul(multi.map(([s, g]) => `${cityA(s)}: ${esc(and(g.map((r) => (/food$/i.test(r.name) ? r.name : low(r.name)))))}`))}` : ""}`,
    how: ["<strong>The capital</strong> of a food is the city where it makes up the largest share of all places to eat, compared with its share nationally. A city needs at least five confirmed places for it, or eight for a common food.", "<strong>It measures concentration, not quality.</strong> We have not eaten our way through them, and one great kitchen in a city that is not listed will beat an average one in a city that is."],
    items: shown.map((r) => ({ name: `${capName(r.name)}: ${place(r.hi[0][0])}`, url: `/eat/${r.hi[0][0]}` })), credit: "", proof: "share",
  });
}

/* Which stop. */
{
  const spots = LIVE_CITIES.filter((c) => STATS[c.s]).flatMap((c) => even(STATS[c.s]).rl.map((k) => ({ s: c.s, key: `${c.s} ${k[0]}`, k })));
  const per = {}, best = spots.slice().sort((a, b) => b.k[2] - a.k[2]).filter((o) => (per[o.s] = (per[o.s] || 0) + 1) <= 6);
  const rows = ranked(best.slice(0, 40), (o) => o.k[2]).map((o) => ({ ...o, a: `${esc(o.k[0])}, ${cityA(o.s, cityOnly(o.s))}`, show: fmt(o.k[2]), small: `${o.k[1] ? `${esc(o.k[1])} · ` : ""}${fmt(o.k[3])} not chains${o.k[4] >= 2 ? ` · ${o.k[4]} open late` : ""}` }));
  const nets = new Map();
  spots.filter((o) => o.k[1]).forEach((o) => nets.set(o.k[1], [...(nets.get(o.k[1]) || []), o]));
  const lines = [...nets.entries()].map(([n, g]) => [n, g.sort((a, b) => b.k[2] - a.k[2])]).filter(([, g]) => g.length >= 3 && g[0].k[2] >= 10).sort((a, b) => b[1][0].k[2] - a[1][0].k[2]).slice(0, 24);
  const other = rows.find((r) => r.s !== rows[0].s);
  add({
    s: PAGE.stop, name: "Train stops", q: "Which train stops have the most to eat right outside?", lead: `#1: ${rows[0].k[0]}, ${cityOnly(rows[0].s)}, ${rows[0].show} places`,
    title: ["Train and Subway Stops With the Most Food, Ranked", "Train Stops With the Most Food"],
    desc: [`${rows[0].k[0]} in ${cityOnly(rows[0].s)} has ${rows[0].show} open places within a quarter mile. The 40 best U.S. train and subway stops for food, and the best on each system.`],
    lede: `If you are choosing where to get off, choose by what is upstairs. ${rows[0].k[0]} in ${cityOnly(rows[0].s)} has ${rows[0].show} open places within a quarter mile. Outside ${cityOnly(rows[0].s)}, the most is ${other.show}, at ${other.k[0]} in ${place(other.s)}.`,
    body: `${h("The 40 best stops", "Open places within a quarter mile, about a five-minute walk. No more than six stops for any one city.")}${rankTable(rows, { noun: "Stop", head: "Places<span class=\"lbl\"> within a quarter mile</span>", sub: "system" })}
${h("On your line", "The three best stops on each system, by the number of places outside.")}${ul(lines.map(([n, g]) => `<strong>${esc(n)}</strong>: ${and(g.slice(0, 3).map((o) => `${esc(o.k[0])} (${o.k[2]}${lines.length && o.s !== g[0].s ? `, ${esc(cityOnly(o.s))}` : ""})`))}`))}`,
    how: ["<strong>The stops</strong> are the rail, subway and light-rail stations on OpenStreetMap. Two stations at one corner count once.", "<strong>A quarter mile</strong> is measured in a straight line from the station's point on the map, so a big station with exits blocks apart reaches a little farther than its number says."],
    items: rows.map((r) => ({ name: `${r.k[0]}, ${place(r.s)}`, url: `/eat/${r.s}` })), credit: "osm",
  });
}

module.exports = { PAGES, rankTable, ranked, h, ul };
