/* /rankings/: the questions a list of restaurants cannot answer, each with the
 * whole table behind it.
 *
 * WHY THESE PAGES EXIST
 * The first ones started as TikTok countdowns and did better than anything
 * else the account posted: people stay to see where their school lands and
 * send it to friends at the others. A video can't be cited, though. A student
 * paper writing "our campus has the most restaurants within walking distance
 * in the Big Ten", or a local reporter writing "ours is one of the least
 * chain-heavy cities in the country", needs a page that shows every row, says
 * how it was counted and can be linked to.
 *
 * THREE GROUPS
 *   cities     lib/rank-city.js: chains, variety, late nights, dense blocks,
 *              walkable centers, airports, college cities, food capitals, stops
 *   nation     two below: every campus by its walk, and by who is open late
 *   by group   data/rankings.js: a conference, a state, a university system
 *
 * The figures come from the files the city, campus and venue pages read:
 * places confirmed open (data/around.json, city-stats.json), and for a campus
 * the real 10-minute walk along streets and paths, not a circle on a map.
 *
 * ONE DIFFERENCE FROM THOSE PAGES
 * A ranking has to hold everyone to the same proof. New York, Florida, Chicago,
 * Seattle, Boston and a few others publish restaurant inspections, which prove
 * thousands of small places open that nothing else would. Their own pages list
 * those places; the counts here (`ev`) leave them out, or a school in Florida
 * would beat one in Ohio on paperwork alone.
 */
const fs = require("fs");
const path = require("path");
const {
  BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, fitTitle, isParked,
} = require("./lib/page");
const { AROUND, MONTH } = require("./lib/around");
const { LIVE_CAMPUSES } = require("./lib/neighbours");
const { CAMPUSES } = require("./lib/campuses");
const { fmt, num, and, cap } = require("./lib/modules");
const { PAGES: CITY_PAGES, rankTable, ranked, h, ul } = require("./lib/rank-city");
const RANKINGS = require("./data/rankings");
const STATES = require("./data/states");

const WHO = "make-ranking-pages";
const shell = shellOrDie(WHO);
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const HUB = { name: "Rankings", url: `${ORIGIN}/rankings/` };
const ORDINAL = ["", "first", "second", "third", "fourth", "fifth"];
const nouns = (n) => (n === "campus" ? "campuses" : n === "university" ? "universities" : `${n}s`);
/* A conference is ranked whole: a member whose own page is off the site keeps its place, without a link. */
const BY_SLUG = new Map(CAMPUSES.map((c) => [c.s, c]));
const pageOf = (slug) => AROUND.pages[`campus/${slug}`];
const nice = (c) => c.n.replace(/-Main Campus$/, "");
const campusA = (slug, t) => (isParked(`/campus/${slug}`) ? esc(t) : `<a href="/campus/${slug}">${esc(t)}</a>`);
/* The busiest street of the walk being ranked, not of the 20 minutes the campus page describes. */
const street = (A, k = 1) => (A.top ? A.top[k] : "");
const share = (A) => (A.ev.n ? Math.round((100 * A.ev.ind) / A.ev.n) : 0);

/* ---- one conference, state or system ----------------------------------------- */
/* Every member with its counts, most places first. A member missing its campus
   page or its counts stops the build: a ranking with a school quietly left out
   would be wrong, not just incomplete. */
function rowsFor(g) {
  const list = g.members.map(([short, slug]) => {
    const c = BY_SLUG.get(slug), A = pageOf(slug);
    if (!c || !A) { console.error(`${WHO}: ${g.s}: no campus page or counts for ${slug}`); process.exit(1); }
    return { key: short, short, slug, c, A, w: A.ev.w[1] };
  });
  return ranked(list, (r) => r.w);
}
const question = (g) => (g.big
  ? `Which big ${g.name} university has the most restaurants within a 10-minute walk?`
  : `Which ${g.name} ${g.noun} has the most restaurants within a 10-minute walk?`);
const inGroup = (g) => (g.big ? `among big ${g.name} universities` : g.noun === "campus" ? `among ${g.name} campuses` : `in the ${g.name}`);
const groupWords = (g) => (g.big ? `${g.name} universities` : g.noun === "campus" ? `${g.name} campuses` : `${g.name} schools`);

/* The answer, in the words a reporter would quote: who leads, who follows, who trails. Ties included. */
function answer(rows) {
  const ranks = [...new Set(rows.map((r) => r.rank))], at = (k) => rows.filter((r) => r.rank === k), names = (rs) => and(rs.map((r) => r.short));
  const lead = at(ranks[0]);
  const out = [lead.length > 1
    ? `${names(lead)} tie for the most, with ${fmt(lead[0].w)} open places to eat each within a 10-minute walk of campus.`
    : `${names(lead)} has the most: ${fmt(lead[0].w)} open places to eat within a 10-minute walk of campus.`];
  const next = ranks.slice(1, ranks.length > 3 ? 3 : 2).map((k) => {
    const rs = at(k), place = ORDINAL[k] || `No. ${k}`;
    return rs.length > 1 ? `${names(rs)} tie for ${place} with ${fmt(rs[0].w)} each` : `${names(rs)} is ${place} with ${fmt(rs[0].w)}`;
  });
  if (next.length) out.push(`${next.join(", and ")}.`);
  if (ranks.length > 2) {
    const last = at(ranks[ranks.length - 1]), n = last[0].w, many = last.length > 1;
    out.push(n === 0 ? `${names(last)} ${many ? "have" : "has"} none.` : `${names(last)} ${many ? "have" : "has"} the fewest, with ${fmt(n)}${many ? " each" : ""}.`);
  }
  return out.join(" ");
}

/* The table answers who has the most. What changes from group to group is what comes after it: who stays open, whose
   food is local, where the walk is short. A line only appears where the group has something to say. */
function groupPage(g) {
  const rows = rowsFor(g), top = rows.filter((r) => r.rank === 1), walk = rows.filter((r) => r.A.how === "w20" && r.A.n >= 15);
  const lates = walk.filter((r) => r.A.late >= 3).sort((a, b) => b.A.late - a.A.late), local = walk.slice().sort((a, b) => share(b.A) - share(a.A));
  const near = rows.filter((r) => r.A.ev.w[0] >= 3).sort((a, b) => b.A.ev.w[0] - a.A.ev.w[0]), far = rows.filter((r) => r.w <= 5);
  const more = [];
  if (lates.length >= 3) more.push(`${h("After the library closes", "Places within a 20-minute walk that post hours to 11 PM or later, at least four nights a week.")}${ul(lates.slice(0, 5).map((r) => `${campusA(r.slug, r.short)}: ${fmt(r.A.late)}${r.A.mid >= 2 ? `, ${num(r.A.mid)} of them to midnight or later` : ""}`))}`);
  if (local.length >= 4) more.push(`${h("Least likely to be a chain", "The share of places within a 20-minute walk that are independent.")}${ul([...local.slice(0, 3), ...(local.length >= 7 ? [local[local.length - 1]] : [])].map((r, i) => `${campusA(r.slug, r.short)}: ${share(r.A)}%${i === 3 ? `, the lowest ${inGroup(g)}` : ""}`))}`);
  if (near.length >= 4) more.push(`${h("Ten minutes between classes?", "Then what counts is a 5-minute walk.")}${ul(near.slice(0, 4).map((r) => `${campusA(r.slug, r.short)}: ${fmt(r.A.ev.w[0])}${street(r.A, 0) ? `, with ${esc(street(r.A, 0))} the street to know` : ""}`))}`);
  if (far.length && far.length <= rows.length / 2) more.push(`${h(far.length === 1 ? "The one where you will want a car" : "Where you will want a car", "Little or nothing is within a 10-minute walk. By car:")}${ul(far.slice(0, 6).map((r) => `${campusA(r.slug, r.short)}: ${r.w ? num(r.w) : "none"} on foot, ${r.A.d[1] >= 3 ? `${fmt(r.A.d[1])} within a 10-minute drive` : r.A.d[2] ? `${fmt(r.A.d[2])} within a 15-minute drive` : "and none within a 15-minute drive either"}`))}`);
  const words = groupWords(g), T = (t) => t.replace(/\b(schools|campuses|universities)\b/, (m) => cap(m)), who = and(top.map((r) => r.short)), has = top.length > 1 ? "have" : "has";
  return {
    s: g.s, name: g.name, q: question(g), group: "group", crumb: g.group || g.name, lead: `#1: ${who}, ${fmt(top[0].w)} places · ${rows.length} ${nouns(g.noun)}`,
    title: [`${words} Ranked by Restaurants Within a 10-Minute Walk`, `${words} by Restaurants Within a 10-Minute Walk`, `${words}: Restaurants Within a 10-Minute Walk`].map(T),
    desc: [`${who} ${has} the most restaurants within a 10-minute walk of campus ${inGroup(g)}: ${fmt(top[0].w)}. All ${rows.length} ${nouns(g.noun)} ranked, plus who stays open late.`,
      `${who} ${has} the most restaurants within a 10-minute walk of campus ${inGroup(g)}: ${fmt(top[0].w)}. All ${rows.length} ranked, plus who stays open late.`,
      `${who} ${has} the most restaurants within a 10-minute walk of campus: ${fmt(top[0].w)}. All ${rows.length} ${words} ranked.`],
    lede: answer(rows),
    body: `${h(`All ${rows.length} ${words}, ranked`)}${rankTable(rows.map((r) => ({ ...r, v: r.w, a: campusA(r.slug, r.short), show: fmt(r.w), small: !r.w ? [r.A.ev.w[3] ? `${fmt(r.A.ev.w[3])} within 20 minutes` : "The food is a drive away"] : [street(r.A) ? `Most on ${esc(street(r.A))}` : "", r.A.ev.w[0] ? `${fmt(r.A.ev.w[0])} within 5 minutes` : ""].filter(Boolean).join(" · ") })), { noun: cap(g.noun), head: "Places to eat<span class=\"lbl\"> within a 10-minute walk</span>", sub: "busiest street" })}
      <p class="note">${esc(g.scope)} Each name opens that campus's page, with the places to eat closest to it.</p>${more.join("")}`,
    how: CAMPUS_HOW, items: rows.map((r) => ({ name: nice(r.c), url: `/campus/${r.slug}` })), credit: "osm",
  };
}
const CAMPUS_HOW = ["<strong>The walk</strong> starts at the edge of campus where the map has its outline, and at the middle where it does not. It follows real streets and paths at 3 miles an hour, so a place behind a freeway counts as far away as it is.",
  "<strong>The campus</strong> is the main one. We start from the address the U.S. Department of Education lists, and move it where that is an office away from the students."];

/* ---- every campus in the country ---------------------------------------------- */
const ALL = LIVE_CAMPUSES.filter((c) => pageOf(c.s)).map((c) => ({ key: c.s, c, A: pageOf(c.s) }));
const where = (c) => `${c.c}, ${c.r}`;
/* A city with many campuses would fill a table on its own: at most `k` from each. */
const spread = (list, k) => { const n = {}; return list.filter((o) => (n[where(o.c)] = (n[where(o.c)] || 0) + 1) <= k); };
function nationWalk() {
  const all = ranked(ALL, (o) => o.A.ev.w[1]), dress = (o, small) => ({ ...o, a: campusA(o.c.s, nice(o.c)), show: fmt(o.v), small: small || `${esc(where(o.c))} · ${fmt(o.A.ev.w[0])} within 5 minutes` });
  const rows = all.slice(0, 50).map((o) => dress(o));
  const NY = /^(New York|Brooklyn|Bronx|Queens|Staten Island|Long Island City|Flushing|Jamaica), NY$/;
  const outside = ranked(spread(ALL.filter((o) => !NY.test(where(o.c))).sort((a, b) => b.A.ev.w[1] - a.A.ev.w[1]), 2), (o) => o.A.ev.w[1]).slice(0, 30).map((o) => dress(o));
  const none = ALL.filter((o) => o.A.ev.w[1] === 0).length, med = ALL.map((o) => o.A.ev.w[1]).sort((a, b) => a - b)[ALL.length >> 1];
  const st = new Map(); all.forEach((o) => { if (!st.has(o.c.r)) st.set(o.c.r, o); });
  const byState = [...st.values()].filter((o) => o.A.ev.w[1] >= 5).sort((a, b) => a.c.r.localeCompare(b.c.r));
  return {
    s: "college-campuses", name: "All campuses", q: "Which U.S. college has the most food within a 10-minute walk?", group: "nation", lead: `#1: ${nice(rows[0].c)}, ${rows[0].show} places`,
    title: ["U.S. Colleges With the Most Food in Walking Distance", "Colleges With the Most Food in Walking Distance"],
    desc: [`${nice(rows[0].c)} has ${rows[0].show} open places within a 10-minute walk. ${fmt(ALL.length)} U.S. campuses ranked, with the winner in every state and the best outside New York.`,
      `${nice(rows[0].c)} has ${rows[0].show} open places within a 10-minute walk. ${fmt(ALL.length)} U.S. campuses ranked, with the winner in every state.`],
    lede: `${nice(rows[0].c)} in ${where(rows[0].c)}, with ${rows[0].show} open places within a 10-minute walk of campus. The typical campus has ${num(med)}, and ${fmt(none)} of the ${fmt(ALL.length)} we measured have none at all. Below is the national top 50, then the best outside New York, then the winner in each state.`,
    body: `${h("The national top 50", "Manhattan takes most of it, as you would expect.")}${rankTable(rows, { noun: "Campus", head: "Within a 10-minute walk", sub: "city" })}
${h("Outside New York City", "The next 30, with no more than two campuses from any one city.")}${rankTable(outside, { noun: "Campus", head: "Within a 10-minute walk", sub: "city" })}
${h("The winner in your state")}
      <ul class="cols">
${byState.map((o) => `        <li><strong>${esc(STATES[o.c.r] || o.c.r)}</strong>: ${campusA(o.c.s, nice(o.c))}, ${fmt(o.A.ev.w[1])}</li>`).join("\n")}
      </ul>`,
    how: CAMPUS_HOW, items: rows.map((r) => ({ name: nice(r.c), url: `/campus/${r.c.s}` })), credit: "osm",
  };
}
function nationLate() {
  const pool = ALL.filter((o) => o.A.how === "w20" && o.A.hrs >= 15), all = ranked(pool, (o) => o.A.late);
  const some = (list, n, k) => ranked(spread(list.slice().sort((a, b) => b.A.late - a.A.late), k), (o) => o.A.late).slice(0, n)
    .map((o) => ({ ...o, a: campusA(o.c.s, nice(o.c)), show: fmt(o.v), small: `${esc(where(o.c))}${o.A.mid ? ` · ${fmt(o.A.mid)} to midnight or later` : ""}` }));
  const rows = some(pool, 40, 3), clock = pool.filter((o) => o.A.h24 >= 2).sort((a, b) => b.A.h24 - a.A.h24 || b.A.late - a.A.late).slice(0, 10);
  const share11 = pool.filter((o) => o.A.hrs >= 30 && !rows.some((r) => r.key === o.key)).map((o) => ({ o, p: o.A.late / o.A.hrs })).sort((a, b) => b.p - a.p).slice(0, 12);
  const quiet = ALL.filter((o) => o.c.sz >= 4 && o.A.w[3] >= 15 && o.A.how === "w20" && o.A.hrs >= 15 && o.A.late <= 1).sort((a, b) => b.A.w[3] - a.A.w[3]).slice(0, 8);
  return {
    s: "late-night-campuses", name: "Late-night campuses", q: "Which U.S. campus has the most food open after 11 PM?", group: "nation", lead: `#1: ${nice(all[0].c)}, ${fmt(all[0].v)} places`,
    title: ["U.S. Campuses With the Most Late-Night Food, Ranked", "Campuses With the Most Late-Night Food"],
    desc: [`${nice(all[0].c)} has ${fmt(all[0].v)} places open past 11 PM within a 20-minute walk. The 40 best U.S. campuses for late-night food, and where the kitchens close early.`,
      `The 40 best U.S. campuses for late-night food, counted by places open past 11 PM within a 20-minute walk, and the campuses where kitchens close early.`],
    lede: `${nice(rows[0].c)}, where ${rows[0].show} places within a 20-minute walk post hours to 11 PM or later. ${nice(rows[1].c)} (${rows[1].show}) and ${nice(rows[2].c)} (${rows[2].show}) are next. If your problem set is due at midnight, this matters more than how many places there are at noon.`,
    body: `${h("The 40 best campuses for eating late", "No more than three from any one city.")}${rankTable(rows, { noun: "Campus", head: "Open to 11 PM<span class=\"lbl\"> or later</span>", sub: "city" })}
${clock.length >= 3 ? `${h("Open all night", "Campuses with the most places posting 24-hour service within a 20-minute walk.")}${ul(clock.map((o) => `${campusA(o.c.s, nice(o.c))}, ${esc(where(o.c))}: ${num(o.A.h24)}`))}` : ""}
${share11.length ? `${h("Smaller places that stay up", "Not enough restaurants for the table above, but a big share of them open late.")}${ul(share11.map(({ o, p }) => `${campusA(o.c.s, nice(o.c))}, ${esc(where(o.c))}: ${o.A.late} of the ${o.A.hrs} that post hours, ${Math.round(100 * p)}%`))}` : ""}
${quiet.length >= 3 ? `${h("Eat before ten here", "Big campuses with plenty nearby and next to nothing posting late hours.")}${ul(quiet.map((o) => `${campusA(o.c.s, nice(o.c))}, ${esc(where(o.c))}: ${fmt(o.A.w[3])} within a 20-minute walk, ${o.A.late ? "one" : "none"} open to 11 PM most nights`))}` : ""}`,
    how: ["<strong>Open late</strong> means the place posts hours to 11 PM or later on at least four nights a week. Kitchens can stop before the door does.", ...CAMPUS_HOW.slice(0, 1), "<strong>Hours</strong> come from restaurants' own websites and brands' store lists. A place that posts none is not counted as late, so every number here is a minimum."],
    items: rows.map((r) => ({ name: nice(r.c), url: `/campus/${r.c.s}` })), credit: "osm", proof: "hours",
  };
}

/* ---- the page around any of them ------------------------------------------------ */
const PAGES = [...CITY_PAGES.map((p) => ({ ...p, group: "city" })), nationWalk(), nationLate(), ...RANKINGS.map(groupPage)].filter((p) => !isParked(`/rankings/${p.s}`));
/* What makes a place count, and what is done about cities that publish more proof than others. */
const COUNTS = "<strong>A place counts</strong> when we can confirm it is open: from the brand's own store list, its own website, or a map record its owner keeps up. <a href=\"/about/data\">How we check</a>.";
const PAPER = "New York, Florida, Chicago, Seattle, Boston and a few others publish their restaurant inspections as data, which proves more small places open there than we can prove elsewhere.";
const PROOF = {
  even: [COUNTS, `<strong>Everyone is held to the same proof.</strong> ${PAPER} Places we know only that way are on our other pages but not in these counts, so a number here can be lower than on the page it links to.`],
  hours: [COUNTS, "<strong>No hours, no credit.</strong> Only a place that posts its hours can count as late, and hours come from restaurants' own websites and brands' store lists, so a city that publishes health inspections has no edge here."],
  share: [COUNTS, `<strong>Every city is held to the same proof.</strong> ${PAPER} Places we know only that way are in the number of places but not in the comparison with the country.`],
};
const pageUrl = (p) => `${ORIGIN}/rankings/${p.s}`;
const write = (rel, html) => {
  const f = path.join(BUILD, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html);
};
const itemUrl = (r) => (r.url && isParked(r.url) ? undefined : `${ORIGIN}${r.url || `/eat/${r.s}`}`);
const itemName = (r) => r.name || require("./lib/city-ranks").CITY.get(r.s).c;
const ORG = { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` };

/* Three more to read: the next two in its own group, and one from another. */
function others(p) {
  const same = PAGES.filter((o) => o.group === p.group), i = same.indexOf(p), next = [1, 2, 3].map((k) => same[(i + k) % same.length]).filter((o) => o !== p);
  const rest = PAGES.filter((o) => o.group !== p.group), j = PAGES.indexOf(p);
  return [...new Set([...next, ...(rest.length ? [rest[j % rest.length], rest[(j * 7 + 3) % rest.length]] : [])])];
}

function rankingPage(p) {
  const url = pageUrl(p), trail = [HOME, HUB, { name: p.crumb || p.name, url }], title = fitTitle(p.title), desc = p.desc.find((d) => d.length <= 160) || p.desc[p.desc.length - 1];
  const body = `      ${crumbHtml(trail)}
      <h1>${esc(p.q)}</h1>
      <p class="lede">${esc(p.lede)}</p>
${p.body}

      <h2>How we counted</h2>
      <ul>
        ${p.how.map((t) => `<li>${t}</li>`).join("\n        ")}
        ${PROOF[p.proof || "even"].map((t) => `<li>${t}</li>`).join("\n        ")}
      </ul>
      <p>No list of restaurants is ever complete, so read these as a fair comparison, not a census.</p>

      <h2>Share or cite this ranking</h2>
      <p>You're welcome to share it or use it in a story. Please credit Savor Scout and link to this page.</p>
      <p class="note">Savor Scout, &ldquo;${esc(p.q)}&rdquo; ${esc(url.replace("https://www.", ""))}. Counted ${esc(MONTH)}${p.credit === "osm" ? `, with walking and driving times or station points from &copy; <a href="https://www.openstreetmap.org/copyright" rel="nofollow noopener">OpenStreetMap contributors</a>` : ""}.</p>

      <h2>More rankings</h2>
      <ul>
${others(p).map((o) => `        <li><a href="/rankings/${o.s}">${esc(o.q)}</a></li>`).join("\n")}
      </ul>
      <hr>
      <p><a href="/rankings/">All rankings</a> &middot; <a href="/eat/">Cities</a> &middot; <a href="/campus/">Campuses</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Article", headline: p.q, description: desc, url, author: ORG, publisher: ORG, mainEntityOfPage: url,
        isBasedOn: { "@type": "Dataset", name: "Overture Maps places", url: "https://overturemaps.org/",
          /* Google reads this as a Dataset even as a reference, and asks for a description, a license and a creator. */
          description: "Open map data of places, restaurants and cafés among them, published by the Overture Maps Foundation.",
          license: "https://cdla.dev/permissive-2-0/", creator: { "@type": "Organization", name: "Overture Maps Foundation", url: "https://overturemaps.org/" } } },
      { "@type": "ItemList", name: p.q, itemListOrder: "https://schema.org/ItemListOrderDescending", numberOfItems: p.items.length,
        itemListElement: p.items.map((r, i) => ({ "@type": "ListItem", position: i + 1, name: itemName(r), url: itemUrl(r) })) },
      breadcrumb(trail),
    ],
  });
  write(`rankings/${p.s}.html`, render(shell, { title, desc, url, body, ld, who: WHO }));
  return { loc: url, pri: "0.7", freq: "monthly" };
}

function hubPage() {
  const url = HUB.url, trail = [HOME, HUB], of = (g) => PAGES.filter((p) => p.group === g);
  const cards = (g) => `
      <ul class="cards">
${of(g).map((p) => `        <li class="card"><a href="/rankings/${p.s}">${esc(p.q)}</a><span class="meta">${esc(p.lead)}</span></li>`).join("\n")}
      </ul>`;
  const c = Object.fromEntries(PAGES.map((p) => [p.s, p])), all = of("city").length > 0, part = (g, head) => (of(g).length ? `${head}${cards(g)}` : "");
  const body = `      ${crumbHtml(trail)}
      <h1>${all ? "Food rankings: cities, campuses, airports and train stops" : "College food rankings: which campus has the most to eat close by?"}</h1>
      <p class="lede">${all ? "Settling an argument, picking a school, or choosing where to get off the train?" : "Settling an argument with a rival, or picking a school?"} ${cap(num(PAGES.length))} rankings${all ? "" : " by conference, state and university system"}, each with every number behind it and a page you can cite.</p>
${part("city", h("Cities, airports and train stops"))}
${part("nation", h("Every campus in the country"))}
${part("group", h("Your school against its rivals", "Restaurants within a 10-minute walk of campus, by conference, state and university system."))}
      <h2>What makes a number here worth quoting</h2>
      <p>We count a place only when something shows it is open: a health inspection, the brand's own store list, its own website, or a map record its owner keeps up. Walks follow real streets. Each page says how its number was made, and <a href="/about/data">how we check</a> has the rest.</p>
      <hr>
      <p><a href="/eat/">Cities</a> &middot; <a href="/campus/">Campuses</a> &middot; <a href="/near/">Venues</a> &middot; <a href="/data/">Open dataset</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const desc = !all ? `Which campus has the most restaurants within a 10-minute walk? ${and(of("group").map((p) => p.name.replace(/^the /i, "")))}, each ranked and explained.`
    : [`The fewest chains: ${itemName(c["most-independent-cities"].items[0])}. The best late-night city, the densest restaurant blocks, the most walkable campuses and more, ranked and explained.`,
    "Fewest chains, best late-night city, densest restaurant blocks, most walkable campuses and more: U.S. food rankings, each with its numbers and method."].find((d) => d.length <= 160);
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "CollectionPage", name: all ? "Food rankings" : "College food rankings", description: desc, url, breadcrumb: breadcrumb(trail) });
  write("rankings/index.html", render(shell, { title: all ? "Food Rankings: U.S. Cities, Campuses, Airports, Stops" : "College Food Rankings: Restaurants Within a 10-Minute Walk", desc, url, body, ld, who: WHO }));
  return { loc: url, pri: "0.8", freq: "weekly" };
}

const urls = [hubPage(), ...PAGES.map(rankingPage)];
emit("rankings", urls);
console.log(`${WHO}: ${PAGES.length} rankings + hub: ${["city", "nation", "group"].map((g) => PAGES.filter((p) => p.group === g).length).join(" + ")} (cities, national, by conference or state)`);
