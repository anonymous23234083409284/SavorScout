/* Generates one page per US campus at /campus/<slug>, a page per state and the
 * hub, plus the campus-by-food pages (lib/niche.js).
 *
 * WHY CAMPUSES AND NOT MORE CITIES
 * "Restaurants near <university>" is a query with real, recurring volume and
 * weaker competition than "restaurants in <city>", because directories index
 * businesses rather than institutions. A new set of people asks it every
 * August, plus their parents, plus everyone visiting for a game or a graduation.
 *
 * WHAT MAKES 1,700 PAGES NOT ONE PAGE
 * They were one page until December 2026. Now each campus gets the page for the
 * kind of place it is (lib/campus-archetypes.js): a two-year college people
 * drive to, a campus in the thick of a city, a football school, a college
 * town, a small private college whose searchers are mostly visiting. Each kind
 * opens on its own problem, orders the list its own way and answers its own
 * questions, from places checked as open and timed over real streets.
 *
 * WHERE THE DATA COMES FROM
 * The campuses are IPEDS, the US Department of Education's institutional
 * survey (public domain): four-year schools of 1,000 students and up and
 * two-year colleges of 5,000 and up. The places are data/places.json and
 * data/around.json (scripts/places/README.md).
 */
const fs = require("fs");
const path = require("path");
const { placeCard, CHECKED, BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, fitTitle, isParked, isNoindexed, MERGED, campusList, townKey } = require("./lib/page");
const STATES = require("./data/states");
const { CAMPUSES: ALL_CAMPUSES } = require("./lib/campuses");
const { CAMPUS, kindOf, TWO_YEAR, COMMUTES } = require("./lib/campus-archetypes");
const { campusX, bareHtml, compose, titleFor, descFor, ldFor } = require("./lib/compose");
const ASK = require("./lib/longtail");
const { fmt, and, vary, plural } = require("./lib/modules");
const { AROUND } = require("./lib/around");
const { LIVE_CAMPUSES: CAMPUSES, BY_SLUG, neighboursOf, regionCards, walkWords } = require("./lib/neighbours");
const { LIVE_VENUES, metric, metricWords, VENUE_LABEL, milesBetween } = require("./lib/venue-counts");
const { embedHtml } = require("./lib/nearby");
const { PRIORITY, preferSearched } = require("./lib/search");
const NICHE = require("./lib/niche");

const WHO = "make-campus-pages";
const CAMPUS_BY_STATE = {};
for (const c of CAMPUSES) (CAMPUS_BY_STATE[c.r] = CAMPUS_BY_STATE[c.r] || []).push(c);
/* Three Bethel Universities, two Marians, two Lincolns: a shared name gets its town in the heading. */
const NAME_COUNT = ALL_CAMPUSES.reduce((m, c) => m.set(c.n, (m.get(c.n) || 0) + 1), new Map());
const SITUATIONS = new Map([...require("./data/situations"), ...require("./data/situations-more")].map((s) => [s.s, s]));
const around = (c) => AROUND.pages[`campus/${c.s}`];
const KIND = new Map(CAMPUSES.map((c) => [c.s, kindOf(c, around(c))]));

const CITIES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "us-cities.json"), "utf8"));
const CITY_PAGE = new Map(CITIES.map((x) => [townKey(x.c, x.r), x]));

const shell = shellOrDie(WHO);
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const HUB = { name: "Campuses", url: `${ORIGIN}/campus/` };

/* IPEDS size categories, quoted as the survey's own brackets. */
const SIZE = { 1: "under 1,000 students", 2: "1,000 to 4,999 students", 3: "5,000 to 9,999 students", 4: "10,000 to 19,999 students", 5: "20,000 students or more" };
const miWords = (d) => `${d < 0.1 ? "under 0.1" : d} ${d === 1 ? "mile" : "miles"}`;
const shortOf = (c) => (c.a && c.a.length <= 24 ? c.a : c.n.replace(/-Main Campus$/, ""));

const OTHER_NAMES = (c) => [...new Set([c.a, c.ab, ...(c.aka || [])])].filter((t) => t && t !== c.n);

/* ---- names for a title, fullest first ------------------------------------------ */
const STATE_NAMES = new Set(Object.values(STATES));
const SHORT_COUNT = ALL_CAMPUSES.reduce((m, c) => (c.a ? m.set(c.a, (m.get(c.a) || 0) + 1) : m), new Map());
function titleNames(c) {
  const full = c.n.replace(/-Main Campus$/, "");
  const abbr = c.ab || (c.a && c.a !== c.n && /^[A-Z&]{2,6}$/.test(c.a) ? c.a : null);
  /* Not a one-word short name: in a title it reads as the place, not the
     school ("Illinois", "Brooklyn"), and several are shared. */
  const short = c.a && c.a !== abbr && c.a.length <= 24 && !/^[A-Z][a-z]+$/.test(c.a) && !STATE_NAMES.has(c.a) && c.a !== c.c ? c.a : null;
  const where = NAME_COUNT.get(c.n) > 1 ? `, ${c.r}` : "";
  return [...new Set([...(c.t ? [c.t] : []), ...(abbr ? [`${full} (${abbr})${where}`] : []), `${full}${where}`, ...(SHORT_COUNT.get(c.a) > 1 ? [] : short ? [short] : abbr ? [abbr] : [])])];
}

/* ---- how it compares ------------------------------------------------------------- */
const ordinal = (n) => { const t = ["th", "st", "nd", "rd"], m = n % 100; return n + (t[(m - 20) % 10] || t[m] || t[0]); };
const POOL = {};
for (const c of CAMPUSES) { const a = around(c); if (a) (POOL[c.r] = POOL[c.r] || []).push({ c, w: a.w[1], d: a.d[1] }); }
function rankLine(c, x) {
  const pool = POOL[c.r] || [], k = x.car ? "d" : "w", me = pool.find((o) => o.c.s === c.s);
  if (!me || pool.length < 6) return "";
  const sorted = pool.slice().sort((a, b) => b[k] - a[k]), rank = 1 + pool.filter((o) => o[k] > me[k]).length;
  const tied = pool.some((o) => o[k] === me[k] && o.c.s !== c.s), mid = sorted[sorted.length >> 1][k], top = sorted[0];
  const within = `within a 10-minute ${x.car ? "drive" : "walk"}`, st = STATES[c.r] || c.r;
  const who = x.who.charAt(0).toUpperCase() + x.who.slice(1);
  const most = top.c.s === c.s ? " No campus in the state has more." : ` The most: <a href="/campus/${top.c.s}">${esc(shortOf(top.c))}</a>, with ${fmt(top[k])}.`;
  return vary(x, "rank", [
    `Of the ${pool.length} ${esc(st)} campuses here, ${esc(who)} is ${ordinal(rank)}${tied ? " (tied)" : ""} for open places ${within}: ${fmt(me[k])}, where the middle one has ${fmt(mid)}.${most}`,
    `With ${fmt(me[k])} open ${plural(me[k], "place")} ${within}, it compares with ${fmt(mid)} at the typical ${esc(st)} campus. That ranks it ${ordinal(rank)}${tied ? " (tied)" : ""} of ${pool.length}.${most}`]);
}

/* ---- what the survey says, in a sentence ------------------------------------------- */
function factsHtml(c, x) {
  const type = `${c.pub ? "public" : "private, not-for-profit"} ${TWO_YEAR(c) ? "two-year college" : COMMUTES.test(c.s) ? "college granting two-year and some four-year degrees" : "four-year school"}`;
  /* Other names, once each: not the same name with its town after it, and no more than three. */
  const bare = (s) => s.toLowerCase().replace(/\b(the|of|at|campus|and)\b/g, "").replace(/[^a-z0-9]/g, ""), seen = new Set([bare(x.abbr || "")]);
  const all = (c.aka || []).filter((s) => { const b = bare(s); return b && !b.startsWith(bare(c.n)) && !seen.has(b) && seen.add(b); });
  const other = all.length > 3 ? all.filter((s) => /\b(University|College|Institute|School|Seminary)\b/.test(s) || /^[A-Z&]{2,6}$/.test(s)).slice(0, 3) : all;
  const also = MERGED.also[`/campus/${c.s}`];
  return `
      <h2>${esc(vary(x, "about", [`About ${x.who}`, `${x.short} in brief`, `The campus itself`]))}</h2>
      <p>${esc(x.name)} is a ${type} in ${esc(c.c)}, ${esc(c.r)}, with ${SIZE[c.sz]}.${also ? ` ${esc(also)} shares this campus.` : ""}${
    c.at ? ` Distances start from ${esc(c.at)}.` : ""}${other.length ? ` It also goes, or used to go, by ${esc(and(other))}.` : ""} ${rankLine(c, x)}</p>
      <p class="note">Campus facts: IPEDS, US Department of Education.</p>`;
}

/* ---- the pages near this one --------------------------------------------------------- */
const VENUE_REACH = (k) => (k === "airport" ? 6 : 3);
function linksHtml(c, x, spec) {
  const vs = LIVE_VENUES.filter((v) => Math.abs(v.lat - c.lat) < 0.1 && Math.abs(v.lng - c.lng) < 0.15 && !isNoindexed(`/near/${v.s}`))
    .map((v) => ({ v, d: Math.round(milesBetween(v, c) * 10) / 10 })).filter((o) => o.d <= VENUE_REACH(o.v.k)).sort((a, b) => a.d - b.d).slice(0, 5);
  const cities = CITIES.filter((o) => !isParked(`/eat/${o.s}`)).map((o) => ({ o, d: milesBetween(o, c) })).sort((a, b) => a.d - b.d);
  const own = CITY_PAGE.get(townKey(c.c, c.r)), near = cities.slice(0, 2).map((t) => t.o);
  const big = !own || own.p < 100000 ? cities.find((t) => t.o.p >= 100000 && t.d > 10 && t.d <= 60) : null;
  const towns = [...new Set([...(own && !isParked(`/eat/${own.s}`) ? [own] : []), ...near, ...(big ? [big.o] : [])])].slice(0, 3);
  const { near: camps, sisters, system } = neighboursOf(c);
  const cards = [
    ...regionCards(c, 5.3),
    ...towns.map((o) => placeCard(`/eat/${o.s}`, `${o.c}, ${o.r}`, big && o === big.o ? `The nearest bigger city, ${Math.round(big.d)} miles` : own === o ? "City guide" : `City guide · ${Math.max(1, Math.round(milesBetween(o, c)))} mi away`, "Restaurants in")),
    ...vs.map(({ v, d }) => { const m = metric(v); return placeCard(`/near/${v.s}`, v.n, `${VENUE_LABEL[v.k]} · ${miWords(d)} away${m ? ` · ${fmt(m)} open ${metricWords(v.k)}` : ""}`); }),
    ...camps.map(({ c: o, d }) => { const w = walkWords(o.s); return placeCard(`/campus/${o.s}`, o.n, `${d < 10 ? miWords(d) : `${Math.round(d)} miles`} away${w ? ` · ${w}` : ""}`); }),
  ];
  const guides = spec.guides.filter((s) => SITUATIONS.has(s) && !isParked(`/what-to-eat/${s}`)).map((s) => `<li><a href="/what-to-eat/${s}">${esc(SITUATIONS.get(s).h1)}</a></li>`);
  return `${NICHE.campusLinksHtml(c)}
      <h2>${esc(vary(x, "near", ["Near campus, and one town over", "Also near here", "Other places people go from here"]))}</h2>
      <ul class="cards">
        ${cards.join("\n        ")}
      </ul>${sisters.length ? `
      <p>Other ${esc(system)} campuses: ${sisters.map((o) => `<a href="/campus/${o.s}">${esc(o.n.replace(new RegExp(`^(The )?${system.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(-|at |of |, )?\\s*`), "") || o.n)}</a>`).join(", ")}.</p>` : ""}${guides.length >= 2 ? `
      <p class="pills-label">Written guides for weeks like this:</p>
      <ul>${guides.join("")}</ul>` : ""}${embedHtml(`campus/${c.s}`)}`;
}

/* ---- the page --------------------------------------------------------------------------- */
function page(c) {
  const url = `${ORIGIN}/campus/${c.s}`;
  const kind = KIND.get(c.s), spec = CAMPUS[kind];
  const town = CITY_PAGE.get(townKey(c.c, c.r));
  /* Home > Campuses > State > Town > Campus; the town only where it has a page. */
  const trail = [HOME, HUB, { name: STATES[c.r] || c.r, url: `${ORIGIN}/campus/${c.r.toLowerCase()}` },
    ...(town ? [{ name: `${town.c}, ${town.r}`, url: `${ORIGIN}/eat/${town.s}` }] : []), { name: c.n, url }];
  const about = {
    "@type": "CollegeOrUniversity", name: c.n, ...(OTHER_NAMES(c).length ? { alternateName: OTHER_NAMES(c) } : {}),
    address: { "@type": "PostalAddress", addressLocality: c.c, addressRegion: c.r, addressCountry: "US" },
    geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lng },
  };
  const foot = `
      <hr>
      <p><a href="${campusList(c.r)}">All campuses in ${esc(STATES[c.r] || c.r)}</a> &middot; <a href="/campus/">All ${fmt(CAMPUSES.length)} campuses</a> &middot;
         <a href="/near/">Near a venue</a> &middot; <a href="/">Savor Scout home</a></p>`;
  const kicker = `<p class="ss-kicker">Campus &middot; ${esc(c.c)}, ${esc(c.r)} &middot; <span class="nw">Checked ${CHECKED[0]}</span></p>`;
  const x = campusX(c, spec, { states: STATES, shared: NAME_COUNT.get(c.n) > 1 });
  if (!x || x.L.length < 3) {
    const title = fitTitle([`Food Near ${c.n}: What We Could Confirm`, `Food Near ${c.n}`]);
    const desc = `We could not confirm enough open places to eat near ${c.n} in ${c.c}, ${c.r} to list. Here is where to look instead.`;
    const cards = neighboursOf(c).near.map(({ c: o, d }) => `<li class="card"><a href="/campus/${o.s}">${esc(o.n)}</a><span class="meta">${esc(o.c)}, ${esc(o.r)} · ${Math.round(d)} ${plural(Math.round(d), "mile")} away</span></li>`);
    const body = `      ${crumbHtml(trail)}
      ${kicker}${bareHtml({ name: c.n, who: shortOf(c), town: c.c, st: c.r, lat: c.lat, lng: c.lng, cards, foot })}`;
    return { url, kind: "bare", html: render(shell, { title, desc, url, body, ld: ldFor({ title, desc, url, about, trail }), who: WHO }) };
  }
  x.foodPages = NICHE.pagesFor(c);
  const p = compose(x, spec, { links: linksHtml(c, x, spec), facts: factsHtml(c, x) });          // first: the title says what the page turned out to answer
  const title = titleFor(x, spec, preferSearched(`/campus/${c.s}`, titleNames(c)));
  const desc = descFor(x, x.who, spec.d);
  const body = `      ${crumbHtml(trail)}
      ${kicker}
      <h1>${esc(p.h1)}</h1>
      <p class="lede">${esc(p.lede)}${c.was ? ` You may know it as ${esc(c.was.replace(/^(?=(University|College) of )/, "the "))}.` : ""}</p>${p.pick}
${ASK.withTown(p.sections, x, title, p.h1)}${foot}`;
  return { url, kind, html: render(shell, { title, desc, url, body, ld: ldFor({ title, desc, url, about, list: p.list, faq: p.faq, trail }), who: WHO }) };
}

/* ---- write ---------------------------------------------------------------- */
const outDir = path.join(BUILD, "campus");
fs.mkdirSync(outDir, { recursive: true });
const urls = [], kinds = {};
for (const c of CAMPUSES) {
  const p = page(c);
  fs.writeFileSync(path.join(outDir, `${c.s}.html`), p.html);
  kinds[p.kind] = (kinds[p.kind] || 0) + 1;
  urls.push({ loc: p.url, pri: c.sz === 5 ? "0.8" : "0.7", freq: "monthly" });
}

/* Campus x food pages (lib/niche.js). */
for (const p of NICHE.PAGES) {
  const n = NICHE.build(p, { STATES });
  fs.mkdirSync(path.join(outDir, p.campus), { recursive: true });
  fs.writeFileSync(path.join(outDir, p.campus, `${p.food}.html`), render(shell, { title: n.title, desc: n.desc, url: n.url, body: n.body, ld: n.ld, who: WHO }));
  urls.push({ loc: n.url, pri: "0.6", freq: "monthly" });
}

/* ---- state hubs -------------------------------------------------------------
   /campus/ lists states, and each state its campuses: two clicks from the home
   page to any campus, and pages short enough to be read. */
const stateCodes = Object.keys(CAMPUS_BY_STATE).sort();
const CITY_STATES = new Set(CITIES.filter((c) => !isParked(`/eat/${c.s}`)).map((c) => c.r));
function stateHub(st) {
  const list = CAMPUS_BY_STATE[st];
  const name = STATES[st] || st, url = `${ORIGIN}/campus/${st.toLowerCase()}`;
  const trail = [HOME, HUB, { name, url }];
  const got = list.map((c) => ({ c, a: around(c) })).filter((o) => o.a);
  const a = (o, t) => `<a href="/campus/${o.c.s}">${esc(shortOf(o.c))}</a>${t ? ` (${t})` : ""}`;
  const top = got.slice().sort((p, q) => q.a.w[1] - p.a.w[1]).slice(0, 4);
  const few = got.slice().sort((p, q) => p.a.d[1] - q.a.d[1] || p.a.n - q.a.n).slice(0, 3);
  const late = got.filter((o) => o.a.late).sort((p, q) => q.a.late - p.a.late).slice(0, 3);
  const ind = got.filter((o) => o.a.n >= 25).map((o) => ({ ...o, s: Math.round((100 * o.a.ind) / o.a.n) })).sort((p, q) => q.s - p.s).slice(0, 3);
  const facts = got.length >= 4 ? `
      <h2>${esc(name)} campuses compared</h2>
      <ul>
        <li><strong>Most open places within a 10-minute walk:</strong> ${top.map((o) => a(o, fmt(o.a.w[1]))).join(", ")}</li>
        <li><strong>Fewest within a 10-minute drive:</strong> ${few.map((o) => a(o, fmt(o.a.d[1]))).join(", ")}</li>
        ${late.length === 3 ? `<li><strong>Most open to 11 PM or later at least four nights a week:</strong> ${late.map((o) => a(o, fmt(o.a.late))).join(", ")}</li>` : ""}
        ${ind.length === 3 ? `<li><strong>Fewest chains:</strong> ${ind.map((o) => a(o, `${o.s}% independent`)).join(", ")}</li>` : ""}
      </ul>` : "";
  const two = list.filter((c) => TWO_YEAR(c)), four = list.filter((c) => !TWO_YEAR(c));
  const row = (c) => { const guides = NICHE.campusInlineLinks(c), w = walkWords(c.s);
    return `        <li><a href="/campus/${c.s}">${esc(c.n)}</a>, ${esc(c.c)}${w ? ` · ${w}` : ""}${guides ? ` · ${guides}` : ""}</li>`; };
  const group = (h, xs) => (xs.length ? `
      <h2>${esc(h)}</h2>
      <ul>
${xs.slice().sort((p, q) => p.n.localeCompare(q.n)).map(row).join("\n")}
      </ul>` : "");
  const lead = top[0] && top[0].a.w[1] ? ` ${shortOf(top[0].c)} has the most open places within a 10-minute walk, ${fmt(top[0].a.w[1])}.` : "";
  const body = `      ${crumbHtml(trail)}
      <h1>Restaurants near ${esc(name)} colleges, campus by campus</h1>
      <p class="lede">${list.length} ${esc(name)} ${plural(list.length, "campus", "campuses")}${two.length ? `, ${two.length} of them two-year ${plural(two.length, "college")}` : ""}, each with the places around it checked as open and timed on foot and by car.${esc(lead)}</p>${facts}${
    group(four.length === list.length ? `Every ${name} campus here` : "Four-year schools", four)}${group("Two-year colleges", two)}
      <hr>
      <p><a href="/campus/">All states</a> &middot;${CITY_STATES.has(st) ? ` <a href="/eat/${st.toLowerCase()}">${esc(name)} cities</a> &middot;` : ""} <a href="/">Savor Scout home</a></p>`;
  const title = fitTitle([`Restaurants Near ${name} Colleges: ${list.length} Campuses Compared`, `Food Near ${name} Colleges: ${list.length} Campuses Compared`, `Food Near ${name} Colleges, Campus by Campus`]);
  const desc = [`Open places near ${list.length} ${name} ${plural(list.length, "campus", "campuses")}, timed on foot and by car.${lead}`, `Open places near ${list.length} ${name} ${plural(list.length, "campus", "campuses")}, timed on foot and by car.`].find((d) => d.length <= 160);
  return { url, html: render(shell, { title, desc, url, body, who: WHO, ld: JSON.stringify({
    "@context": "https://schema.org", "@type": "CollectionPage", name: `Where to eat near ${name} campuses`, url,
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail) }) }) };
}
for (const st of stateCodes) {
  const h = stateHub(st);
  fs.writeFileSync(path.join(outDir, `${st.toLowerCase()}.html`), h.html);
  urls.push({ loc: h.url, pri: "0.8", freq: "weekly" });
}

/* ---- the hub ------------------------------------------------------------------ */
/* The campus pages Google shows most come first (data/priority-pages.json). */
const searched = PRIORITY.map((p) => p.url).filter((p) => /^\/campus\/[^/]+$/.test(p) && BY_SLUG.has(p.slice(8)) && !isNoindexed(p)).slice(0, 48).map((p) => BY_SLUG.get(p.slice(8)));
const EACH = [["urban", "In the thick of a city", "Too many places, so these pages sort by who is still open."], ["town", "In a college town", "A few streets, what closes early and what fills up on parents weekend."],
  ["football", "Football Saturdays", "Tables for a home weekend, and every other day of the year."], ["hbcu", "HBCUs", "Homecoming, Sunday dinner and a weeknight after class."],
  ["commuter", "Two-year colleges", "Lunch between a class and a shift, and the nearest drive-thru."], ["arts", "Art, music and culinary schools", "Who is open after studio or rehearsal."],
  ["visit", "Small colleges, for a visit", "One good table for a tour or family weekend."]];
const hubTrail = [HOME, HUB];
const best = (k) => CAMPUSES.filter((c) => KIND.get(c.s) === k && !isNoindexed(`/campus/${c.s}`) && around(c))
  .sort((p, q) => (PRIORITY.findIndex((o) => o.url === `/campus/${q.s}`) >= 0) - (PRIORITY.findIndex((o) => o.url === `/campus/${p.s}`) >= 0) || q.sz - p.sz || around(q).n - around(p).n).slice(0, 6);
const campusCard = (c) => { const w = walkWords(c.s); return placeCard(`/campus/${c.s}`, c.n, `${c.c}, ${c.r}${w ? ` · ${w}` : ""}`); };
/* States whose own list is off the site for now: their campuses are listed on the index instead. */
const listedHere = stateCodes.filter((st) => isParked(`/campus/${st.toLowerCase()}`)).sort((a, b) => (STATES[a] || a).localeCompare(STATES[b] || b));
const hubTitle = fitTitle([`Restaurants Near Campus: Where to Eat at ${fmt(CAMPUSES.length)} US Colleges`, `Restaurants Near Campus | Savor Scout`]);
fs.writeFileSync(path.join(outDir, "index.html"), render(shell, {
  title: hubTitle,
  desc: `Food near ${fmt(CAMPUSES.length)} US campuses, every place checked as open and timed on foot or by car: late night, between classes, game days and family weekends.`,
  url: HUB.url, who: WHO,
  body: `      ${crumbHtml(hubTrail)}
      <h1>Restaurants near campus: ${fmt(CAMPUSES.length)} US colleges</h1>
      <p class="lede">A commuter with fifty minutes, a library closing at midnight and a family on a tour need three different lists. Pick your campus and you get the one that fits it, with every place checked as open.</p>

      <h2>Browse by state</h2>
      <ul class="cols">
${stateCodes.slice().sort((a, b) => (STATES[a] || a).localeCompare(STATES[b] || b)).map((st) => `        <li><a href="${campusList(st)}">${esc(STATES[st] || st)}</a> (${CAMPUS_BY_STATE[st].length})</li>`).join("\n")}
      </ul>

      <h2>Campuses people look up most</h2>
      <ul class="cards">
        ${searched.map(campusCard).join("\n        ")}
      </ul>
${EACH.map(([k, h, line]) => `
      <h2>${esc(h)}</h2>
      <p>${esc(line)}</p>
      <ul class="cards">
        ${best(k).map(campusCard).join("\n        ")}
      </ul>`).join("")}
${listedHere.length ? `
      <h2 data-toc="${esc(and(listedHere))}">Campuses in ${esc(and(listedHere.map((st) => STATES[st] || st)))}</h2>
${listedHere.map((st) => `      <p id="${st.toLowerCase()}" style="scroll-margin-top:96px"><strong>${esc(STATES[st] || st)}:</strong> ${CAMPUS_BY_STATE[st].slice().sort((a, b) => a.n.localeCompare(b.n)).map((c) => `<a href="/campus/${c.s}">${esc(c.n)}</a>`).join(" &middot; ")}</p>`).join("\n")}
` : ""}
      <h2>What is included</h2>
      <p class="note">Campuses are from IPEDS, the US Department of Education's survey of institutions: four-year schools with 1,000 students or more and two-year colleges with 5,000 or more, public and private not-for-profit. How each place to eat is checked: <a href="/about/data">our sources</a>. The same campuses in one table, by how much is open within a 10-minute walk: <a href="/data/campus-ranking">every campus ranked by nearby food</a>.</p>
      <hr>
      <p><a href="/near/">Near a venue</a> &middot; <a href="/eat/">Cities</a> &middot; <a href="/what-to-eat/">What to eat when&hellip;</a> &middot; <a href="/">Savor Scout home</a></p>`,
  ld: JSON.stringify({ "@context": "https://schema.org", "@type": "CollectionPage", name: "Where to eat near campus", url: HUB.url,
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(hubTrail) }),
}));
urls.push({ loc: HUB.url, pri: "0.9", freq: "weekly" });

emit("campus", urls);
console.log(`${WHO}: ${CAMPUSES.length} campus pages in ${Object.keys(kinds).filter((k) => k !== "bare").length} layouts (${kinds.bare || 0} with too little to list) + ${NICHE.PAGES.length} campus x food pages + ${stateCodes.length} state hubs + the hub`);
