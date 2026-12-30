/* One food near one campus: /campus/<school>/<food>, "Pizza near Suffolk".
 *
 * There were 1,731 of these, most of them five or six listings with a straight
 * line distance. In December 2026 they were cut to the ones that can answer
 * the search: at least eight confirmed places within the campus page's own
 * reach, four of them with posted hours (data/campus-food.json, from
 * places/travel-times.py). The address of every other one goes to its campus
 * page.
 *
 * People want different things from different foods. Pizza near a campus is
 * mostly a question about eleven at night, coffee about eight in the morning,
 * a sandwich about the gap between two classes, sushi about who has a table.
 * So each kind of food has its own page here, built from the same sections as
 * the campus and venue pages (lib/modules.js).
 */
const { CHECKED, esc, ORIGIN, fitTitle, crumbHtml, isParked, campusList } = require("./page");
const R = require("./around");
const M = require("./modules");
const { campusX, compose, ldFor } = require("./compose");
const { at } = require("./archetypes");
const { CAMPUSES } = require("./campuses");
const { T, find, once, fmt, num, and, cap, vary, plural, away, tillWords, fromWords, low } = M;

const CAMPUS = new Map(CAMPUSES.map((c) => [c.s, c]));
const DISH = new Map([
  ...require("../data/dishes"), ...require("../data/dishes-more"), ...require("../data/dishes-cuisines"),
  ...require("../data/dishes-formats"), ...require("../data/dishes-formats-2"),
].map((d) => [d.s, d]));

const PAGES = Object.entries(R.FOOD.pages).map(([k, a]) => { const [, campus, food] = k.split("/"); return { key: k, campus, food, a, n: a.n }; })
  .filter((p) => CAMPUS.has(p.campus) && DISH.has(p.food) && !isParked(`/${p.key}`) && !isParked(`/campus/${p.campus}`));
const urlPath = (p) => `/campus/${p.campus}/${p.food}`;
/* The pages for one food a campus has, by what lib/longtail.js calls the food: { pizza: "/campus/nyu/pizza" }. */
const NEED_OF = { "mexican-food": "mexican", pizza: "pizza", sushi: "japanese", "japanese-food": "japanese", "italian-food": "italian", seafood: "seafood", "korean-food": "korean", burgers: "burgers", "vietnamese-food": "vietnamese", "chinese-food": "chinese", "indian-food": "indian" };
const BY_CAMPUS = new Map();
for (const p of PAGES) if (NEED_OF[p.food]) BY_CAMPUS.set(p.campus, { ...(BY_CAMPUS.get(p.campus) || {}), [NEED_OF[p.food]]: urlPath(p) });
const pagesFor = (c) => BY_CAMPUS.get(c.s) || {};

/* Title form, plural, singular, and as a craving mid-sentence. */
const NAME = {
  coffee: ["Coffee", "coffee shops", "coffee shop", "coffee"], bakery: ["Bakeries", "bakeries", "bakery", "something from a bakery"],
  deli: ["Delis", "delis", "deli", "a deli sandwich"], sandwiches: ["Sandwiches", "sandwich shops", "sandwich shop", "a sandwich"],
  pizza: ["Pizza", "pizza places", "pizza place", "pizza"], sushi: ["Sushi", "sushi restaurants", "sushi restaurant", "sushi"],
  seafood: ["Seafood", "seafood restaurants", "seafood restaurant", "seafood"], "asian-food": ["Asian Food", "Asian restaurants", "Asian restaurant", "Asian food"],
};
function nameOf(food) {
  if (NAME[food]) return NAME[food];
  const n = DISH.get(food).n, k = n.replace(/ food$/, "");                 // "Korean food"
  return / food$/.test(n) ? [`${k} Food`, `${k} restaurants`, `${k} restaurant`, n] : [n, `${n.toLowerCase()} places`, `${n.toLowerCase()} place`, n.toLowerCase()];
}
const label = (food) => nameOf(food).slice(0, 2);

/* ---- what the page can say about its own list ------------------------------- */
const ALL = () => true;
const local = (p) => !p.chain;
const best = (p) => (p.till ? Math.max(0, ...p.till.filter((q) => q !== null)) : 0);
const first = (p) => (p.from ? Math.min(...p.from.filter((q) => q !== null)) : 99);
/* Strictly by the trip, unlike find(), which leans toward places that post their hours. */
const byTrip = (x) => once(x.L.filter((p) => !p.shy && p.min !== null).sort((a, b) => a.min - b.min || a.mi - b.mi));
const lates = (x) => find(x, { w: ALL, t: T.late(92) });
const dist = (x, p) => { const a = away(p, x.car), m = /^(\d+)-min (walk|drive)$/.exec(a); return m ? `${/^(8|11|18)$/.test(m[1]) ? "an" : "a"} ${m[1]}-minute ${m[2]}` : a; };
const names = (x, ps, n, f) => and(ps.slice(0, n).map((p) => `${p.n} (${[away(p, x.car), f ? f(p) : ""].filter(Boolean).join(", ")})`));
/* "14 pizza places are open within a 20-minute walk of Suffolk, 8 of them within 10" */
function count(x) {
  const n = x.A.n, k = x.car ? x.A.d[0] : x.A.w[1], near = x.car ? "a 5-minute drive" : "10 minutes";
  return `${fmt(n)} confirmed ${plural(n, x.f[2], x.f[1])} ${plural(n, "is", "are")} within ${x.base} of ${x.who}${k && k < n ? `, ${num(k)} of them within ${near}` : k === n ? `, all within ${near}` : ""}`;
}
const nearest = (x) => { const p = byTrip(x)[0]; return p ? `The nearest is ${p.n}, ${dist(x, p)}${/^(on site|\d)/.test(dist(x, p)) ? "" : " away"}.` : ""; };

const Q = {
  closest: (x) => { const ps = byTrip(x), d = dist(x, ps[0]); return `${ps[0].n} at ${ps[0].st}, ${d}${/^on site|miles/.test(d) ? "" : " away"}. After that, ${names(x, ps.slice(1), 3)}.`; },
  latest: (x) => {
    const k = x.L.filter((p) => p.h && !p.shy && best(p)).sort((a, b) => best(b) - best(a) || (a.min || 99) - (b.min || 99));
    if (k.length < 3) return null;
    const l = lates(x).length;
    return `Of the ${fmt(k.length)} on this list that post hours, ${k[0].n} goes latest, ${tillWords(k[0])}. ${l > 1 ? `${cap(num(l))} post hours to 11 PM or later on a Friday or Saturday.` : l ? "It is the only one that posts 11 PM or later." : "None posts hours to 11 PM."}`;
  },
  earliest: (x) => {
    const k = x.L.filter((p) => p.h && !p.shy && first(p) < 60).sort((a, b) => first(a) - first(b) || (a.min || 99) - (b.min || 99));
    return k.length < 3 ? null : `${names(x, k.filter((p) => first(p) <= first(k[0]) + 4), 3, fromWords)}, going by the hours they post.`;
  },
  sunday: (x) => {
    const k = x.L.filter((p) => p.h && p.h[6] !== null && !p.shy), shut = k.filter((p) => !p.h[6].length);
    if (k.length < 4) return null;
    return shut.length ? `Of the ${num(k.length)} that post Sunday hours, ${and(shut.slice(0, 4).map((p) => p.n))} ${plural(shut.length, "is", "are")} shut${shut.length > 4 ? `, and so are ${num(shut.length - 4)} more` : ""}.` : `All ${num(k.length)} that post Sunday hours are open.`;
  },
  chains: (x) => {
    const ind = once(find(x, { w: local })), pct = Math.round((100 * x.A.ind) / x.A.n), ch = [...new Set(x.L.filter((p) => p.chain).map((p) => p.n))];
    if (!ind.length) return `Yes. Every one we could confirm is a chain: ${and(ch.slice(0, 5))}.`;
    return `${x.A.ind === x.A.n ? "No chains here: every one" : `${cap(num(x.A.ind))} of the ${fmt(x.A.n)}`} ${x.A.ind === x.A.n || x.A.ind === 1 ? "is" : "are"} independent${x.A.ind === x.A.n ? "" : ` (${pct}%)`}, the closest being ${names(x, ind, 3)}.${ch.length ? ` The ${ch.length === 1 ? "one chain" : "chains"}: ${and(ch.slice(0, 5))}${ch.length > 5 ? " and others" : ""}.` : ""}`;
  },
  wifi: (x) => { const ps = find(x, { w: (p) => p.wifi }); return ps.length ? `${names(x, ps, 4)} ${plural(ps.length, "lists", "list")} Wi-Fi. None of them publishes how many outlets it has.` : null; },
  book: (x) => { const ps = find(x, { w: (p) => p.books }); return ps.length ? `${names(x, ps, 4)} ${plural(ps.length, "takes", "take")} reservations. For the rest, walk in or call.` : null; },
  drop: (x) => { const ps = find(x, { w: (p) => p.delivers }); return ps.length >= 2 ? `These say they deliver: ${names(x, ps, 5)}. The others may, through an app.` : null; },
  rank: (x) => {
    const pool = PAGES.filter((o) => o.food === x.food), by = (o) => (x.car ? o.a.d[1] : o.a.w[1]), me = by(x);
    if (pool.length < 12) return null;
    const r = 1 + pool.filter((o) => by(o) > me).length, top = pool.slice().sort((a, b) => by(b) - by(a))[0];
    const w = `within a 10-minute ${x.car ? "drive" : "walk"}`;
    return `By ${x.f[1]} ${w}, ${x.who} is number ${r} of the ${pool.length} campuses we have ${/^[aeiou]/i.test(x.f[2]) ? "an" : "a"} ${x.f[2]} page for, with ${fmt(me)}.${top.campus === x.c.s ? " Nobody has more." : ` ${CAMPUS.get(top.campus).a || CAMPUS.get(top.campus).n} has the most, ${fmt(by(top))}.`}`;
  },
};

/* ---- a page for each kind of food --------------------------------------------- */
const indie = (h, n = 8) => ["short", { h, w: local, n, need: 3 }];
const lateList = (h, q = 92) => ["short", { h, w: ALL, t: T.late(q), late: true, n: 8 }];
const shared = { noun: "campus", label: "Campus", grounds: "campus" };
const h1Late = (x, f) => { const l = lates(x).length; return l >= 2 ? `${f[0]} near ${x.full}: ${num(l)} open to 11 PM or later` : `${f[0]} near ${x.full}, nearest first`; };

const KIND = {
  pizza: {
    ...shared, hook: (x) => { const l = lates(x).length; return l >= 2 ? [`${cap(num(l))} Open to 11 PM or Later`, `${cap(num(l))} Open Late`] : ["By Closing Time"]; },
    h1: (x) => h1Late(x, x.f),
    lede: (x) => `${vary(x, "l", ["Pizza near a campus is mostly a question about eleven at night, so this list goes by closing time.", "Everyone agrees on pizza and nobody agrees on where. Start with who is still open.", "Half the reason to order pizza is that it is late. This list goes by who closes last."])} ${count(x)}. ${nearest(x)}`,
    pick: (x) => ({ ask: vary(x, "a", ["Splitting a pie tonight?", "It's late and everyone wants pizza?", "Who's ordering?"]), w: ALL, t: T.late(92), alt: { w: ALL }, local: true, when: "late", craving: "pizza", btn: (m) => `Pick one pizza place within ${m} min of ${x.ref}`,
      chips: [["Just a slice", "pizza by the slice"], ["Gluten-free", "gluten-free pizza"], ["Wings as well", "wings and pizza"], ["Not pizza after all", "cheap dinner"]] }),
    strip: { h: "A slice at noon, a proper pie, a midnight order", items: [{ at: "Between classes", say: "Open by noon on weekdays", w: ALL, t: T.lunch }, { at: "Not a chain", say: "The nearest independents", w: local }, at.late("Late", "Posted open to 11 PM or later", { w: ALL })] },
    body: [["clock", { h: "All of them, latest closing first", intro: "Each place's closing time on its latest night. The oven can go off before the door is locked." }], indie("The independents"), ["short", { h: "These say they deliver", w: (p) => p.delivers, n: 8 }], ["map", { h: "Where the pizza is from campus" }]],
    faqH: "Pizza questions",
    faq: [["Which pizza place is open latest?", Q.latest], ["Which one is closest to campus?", Q.closest], ["Which ones deliver?", Q.drop], ["Is it all chains?", Q.chains], ["Is everything open on Sunday?", Q.sunday], ["How does this campus rank for pizza?", Q.rank]],
  },
  coffee: {
    ...shared, hook: (x) => { const e = find(x, { w: ALL, t: T.by(28) }).length; return e >= 2 ? [`${cap(num(e))} Open by 7 AM`, "First Open, Last to Close", "Opening Hours"] : ["Opening and Closing Times", "Opening Hours"]; },
    h1: (x) => `Coffee near ${x.full}: first open, last to close`,
    lede: (x) => `${vary(x, "l", ["There are two kinds of coffee run: the one before an 8 AM and the one that has to last until midnight. The table has both ends of the day.", "Nearest matters at 7:50 in the morning. By evening what matters is who has not started stacking chairs. Both are below."])} ${count(x)}. ${nearest(x)}`,
    pick: (x) => ({ ask: vary(x, "a", ["Ten minutes until class?", "Need a coffee and a chair?"]), w: ALL, t: T.by(30), alt: { w: ALL }, when: "early", craving: "coffee", btn: (m) => `Pick one coffee stop within ${m} min of ${x.ref}`,
      chips: [["Somewhere to sit for hours", "quiet coffee shop"], ["With breakfast", "breakfast and coffee"], ["Tea or boba", "bubble tea"], ["Something sweet", "pastries"]] }),
    strip: { h: "Eight in the morning, three in the afternoon, nine at night", items: [at.early("Before an 8 AM", "Open by 7:30 on weekdays", { w: ALL }), { at: "Settling in", say: "Lists Wi-Fi", w: (p) => p.wifi, or: { w: local } }, at.late("Still writing at nine", "Posted open to 9 PM or later", { w: ALL, to: 84, none: "None of these posts hours to 9 PM. For a later night, look at diners and fast food on the campus page." })] },
    body: [["table", { h: "Every coffee shop, with both ends of its day", cols: ["go", "opens", "shuts"], max: 40, intro: "Typical weekday opening, and closing as posted. Hours were read between terms, and cafés near a campus often keep the school calendar." }], indie("Not a chain"), ["short", { h: "Lists Wi-Fi", w: (p) => p.wifi, n: 8 }], ["map", { h: "Coffee on every side of campus?" }]],
    faqH: "Coffee questions",
    faq: [["Which opens first?", Q.earliest], ["Which stays open latest?", Q.latest], ["Which have Wi-Fi?", Q.wifi], ["Which is closest to campus?", Q.closest], ["Are they mostly chains?", Q.chains], ["Are they open on Sunday?", Q.sunday]],
  },
  bakery: {
    ...shared, hook: () => ["Morning Hours and Walking Times", "Morning Hours", "By Walk"],
    h1: (x) => `Bakeries near ${x.full}, and when they open`,
    lede: (x) => `${vary(x, "l", ["A bakery is a morning errand: the good trays go first, and many close by mid-afternoon.", "Go early. Bakeries sell what they baked that day, and plenty are done by three."])} ${count(x)}. ${nearest(x)}`,
    pick: (x) => ({ ask: "Something warm on the way to class?", w: ALL, t: T.by(32), alt: { w: ALL }, when: "early", craving: "bakery", btn: (m) => `Pick one bakery within ${m} min of ${x.ref}`, chips: [["Bagels", "bagels"], ["Birthday cake", "cake"], ["Croissants", "croissants"], ["Just coffee", "coffee"]] }),
    strip: { h: "On the way in, on the way home, on Sunday", items: [at.early("On the way in", "Open by 8 on weekdays", { w: ALL, by: 32 }), at.late("On the way home", "Posted open to 6 PM or later", { w: ALL, to: 72, none: "None of these posts hours past 6 PM. Go before class." }), { at: "Sunday", say: "Posted open on Sundays", w: ALL, t: T.sun }] },
    body: [["min", { h: "Every bakery, nearest first", intro: "What each one calls itself is on its tag. Phone about a cake or a large box; most need a day's notice." }], indie("Independent bakeries"), ["map", { h: "Which way the bread is" }]],
    faqH: "Before you go",
    faq: [["Which bakery opens first?", Q.earliest], ["Which one is closest?", Q.closest], ["Are any open on Sunday?", Q.sunday], ["Which are independent?", Q.chains], ["Which closes last?", Q.latest]],
  },
  sandwich: {
    ...shared, hook: () => ["There and Back Before Class", "Back Before Class", "By Walk"],
    h1: (x) => `${x.f[0]} near ${x.full}, there and back before class`,
    lede: (x) => `${vary(x, "l", ["A sandwich is what you eat when you have a gap rather than a lunch hour, so the table counts the walk both ways.", "The question with a sandwich is never only where. It is whether you make it back by one."])} ${count(x)}. ${nearest(x)}`,
    pick: (x) => ({ ask: "Class again in forty minutes?", w: ALL, t: T.lunch, alt: { w: ALL }, craving: x.f[3].replace(/^an? /, ""), btn: (m) => `Pick one sandwich within ${m} min of ${x.ref}`, chips: [["Hot, not cold", "hot sandwich"], ["Vegetarian", "vegetarian sandwich"], ["A salad instead", "salad"], ["Bagel", "bagel"]] }),
    strip: { h: "Early, at noon, after class", items: [at.early("Before class", "Open by 8:30", { w: ALL, by: 34 }), { at: "At noon", say: "Closest, and open for lunch", w: ALL, t: T.lunch }, at.late("After class", "Posted open to 9 PM or later", { w: ALL, to: 84 })] },
    body: [["table", { h: "Can you make it back?", cols: ["go", "back", "opens", "shuts"], max: 36, intro: "The second column is the trip both ways plus 25 minutes to order and eat." }], indie("Made by a neighborhood shop"), ["map", { h: "Closest corner to you" }]],
    faqH: "Lunch-break questions",
    faq: [["Which is closest to campus?", Q.closest], ["Which are independent?", Q.chains], ["Which is open latest?", Q.latest], ["Are they open on Sunday?", Q.sunday], ["How does this campus rank for sandwiches?", Q.rank]],
  },
  mexican: {
    ...shared, hook: (x) => { const l = lates(x).length; return [...(l >= 2 ? [`Counters, Tables, ${cap(num(l))} Open Late`] : []), "Counter Tacos to Sit-Down Dinners", "Counter or Table", "By Walk"]; },
    h1: (x) => `Mexican food near ${x.full}: at a counter or at a table`,
    lede: (x) => `${vary(x, "l", ["Mexican food near campus splits in two: a burrito you carry back, and a table with chips on it. The list is split the same way.", "Decide one thing first: are you sitting down? The two halves of this list have different answers."])} ${count(x)}. ${nearest(x)}`,
    pick: (x) => ({ ask: vary(x, "a", ["Tacos tonight?", "Burrito run?"]), w: ALL, t: T.lunch, alt: { w: ALL }, craving: "tacos", btn: (m) => `Pick one Mexican place within ${m} min of ${x.ref}`, chips: [["Burrito", "burrito"], ["Birria", "birria"], ["Margaritas and a table", "sit-down Mexican restaurant"], ["Vegetarian", "vegetarian Mexican food"]] }),
    strip: { h: "Lunch, dinner, late", items: [{ at: "Quick lunch", say: "Counter service, open by noon", w: (p) => p.quick, t: T.lunch, or: { w: ALL, t: T.lunch } }, { at: "A table for four", say: "Sit down and be served", w: (p) => p.sit && !p.chain, or: { w: (p) => p.sit } }, at.late("Late", "Posted open to 11 PM or later", { w: ALL })] },
    body: [["need", { h: "Counter or table", names: { quick: "Order at the counter", sit: "Sit down", coffee: "Bakeries and coffee", sweet: "Sweets", rest: "Trucks and everything else" } }], lateList("Late-night tacos"), indie("Family-run and other independents"), ["map", { h: "Where they cluster" }]],
    faqH: "Before you order",
    faq: [["Which one is closest to campus?", Q.closest], ["Which is open latest?", Q.latest], ["Are they chains?", Q.chains], ["Is anything shut on Sunday?", Q.sunday], ["How does this campus rank for Mexican food?", Q.rank]],
  },
  asian: {
    ...shared, hook: (x) => [`${cap(num((x.A.cu || []).length))} Kinds, by Cuisine and Walk`, "Sorted by Cuisine", "By Cuisine"],
    h1: (x) => `Asian food near ${x.full}, sorted by cuisine`,
    lede: (x) => { const cu = (x.A.cu || []).slice(0, 3); return `Nobody craves "Asian food"; they crave ramen, or pho, or dumplings. So this list is split by kitchen${cu.length >= 2 ? `: ${and(cu.map(([l, n]) => `${fmt(n)} ${low(l)}`))}${x.A.kinds > cu.length ? ", and more" : ""}` : ""}. ${count(x)}. ${nearest(x)}`; },
    pick: (x) => ({ ask: "Noodles, rice or something fried?", w: (p) => !p.sweet, t: T.lunch, alt: { w: ALL }, craving: "noodles", btn: (m) => `Pick one Asian place within ${m} min of ${x.ref}`, chips: [["Ramen", "ramen"], ["Sushi", "sushi"], ["Pho", "pho"], ["Dumplings", "dumplings"], ["Korean", "Korean food"]] }),
    strip: { h: "Lunch special, dinner, late", items: [{ at: "Weekday lunch", say: "Open by noon", w: ALL, t: T.lunch }, { at: "Dinner with friends", say: "Independent, sit-down", w: (p) => p.sit && !p.chain, or: { w: (p) => p.sit } }, at.late("Late", "Posted open to 11 PM or later", { w: ALL })] },
    body: [["kind", { h: "By cuisine", intro: "The cuisine is what each place calls itself. The kind there is most of comes first." }], lateList("Open late"), ["short", { h: "Takes reservations", w: (p) => p.books, n: 8 }], ["map", { h: "Around campus" }]],
    faqH: "Questions about these",
    faq: [["Which one is closest to campus?", Q.closest], ["Which is open latest?", Q.latest], ["Which take reservations?", Q.book], ["Are they chains?", Q.chains], ["Which are closed on Sunday?", Q.sunday], ["How does this campus rank for Asian food?", Q.rank]],
  },
  table: {
    ...shared, hook: () => ["Tables, Hours and Walking Times", "Tables and Hours", "By Walk"],
    h1: (x) => `${x.f[0]} near ${x.full}: where to get a table`,
    lede: (x) => `${vary(x, "l", [`${cap(x.f[3])} is a sit-down plan, so what matters is who takes a booking, who opens for lunch and who shuts on Mondays.`, `This is dinner rather than fuel. Below: who takes reservations, who is open for lunch, and how far each one is.`])} ${count(x)}. ${nearest(x)}`,
    pick: (x) => ({ ask: `${cap(x.f[3])} tonight?`, w: (p) => p.sit && !p.chain, alt: { w: ALL }, craving: x.f[3], btn: (m) => `Pick one ${x.f[2]} within ${m} min of ${x.ref}`, chips: [["Lunch special", `${x.f[3]} lunch`], ["To go", `${x.f[3]} takeout`], ["Vegetarian", `vegetarian ${x.f[3]}`], ["Something else", "sit-down dinner"]] }),
    strip: { h: "Lunch, a booked dinner, a late one", items: [{ at: "Weekday lunch", say: "Open by noon", w: ALL, t: T.lunch }, { at: "Booked dinner", say: "Takes reservations", w: (p) => p.books, or: { w: (p) => p.sit && !p.chain } }, at.late("Late", "Posted open to 10 PM or later", { w: ALL, to: 88 })] },
    body: [["min", { h: "All of them, nearest first" }], ["short", { h: "Takes reservations", w: (p) => p.books, n: 8 }], indie("Not a chain"), ["map", { h: "On the map" }]],
    faqH: "Before you book",
    faq: [["Which one is closest to campus?", Q.closest], ["Which take reservations?", Q.book], ["Which is open latest?", Q.latest], ["Which are closed on Sunday?", Q.sunday], ["Are they chains?", Q.chains]],
  },
};
const KIND_OF = { pizza: "pizza", coffee: "coffee", bakery: "bakery", sandwiches: "sandwich", deli: "sandwich", "mexican-food": "mexican", "asian-food": "asian" };
const specOf = (food) => KIND[KIND_OF[food] || "table"];

/* ---- the pages next to this one ------------------------------------------------- */
function milesBetween(a, b) {
  const rad = (d) => (d * Math.PI) / 180, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}
const shortOf = (c) => c.a || c.n.replace(/-Main Campus$/, "");
const reach = (a) => (a.how === "w20" ? `within a 20-minute walk` : `within a ${a.how.slice(1)}-minute drive`);
function linksHtml(p, x) {
  const same = PAGES.filter((o) => o.food === p.food && o.campus !== p.campus).map((o) => ({ o, c: CAMPUS.get(o.campus) })).map((o) => ({ ...o, d: milesBetween(x.c, o.c) }))
    .filter((o) => o.d <= 60).sort((a, b) => a.d - b.d).slice(0, 5);
  const mine = PAGES.filter((o) => o.campus === p.campus && o.food !== p.food);
  return `
      <h2>${esc(vary(x, "near", [`Changed your mind about ${/^(an?|something from an?) /.test(x.f[3]) ? x.f[0].toLowerCase() : x.f[3]}?`, "Something else, or somewhere else"]))}</h2>
      <p>Whatever the food: <a href="/campus/${p.campus}">restaurants near ${esc(x.name.replace(/^The /, "the "))}</a>.${isParked(`/food/${p.food}`) ? "" : ` What to order, and how to tell a good one: the <a href="/food/${p.food}">${esc(DISH.get(p.food).n.replace(/^[A-Z](?=[a-z]+$)/, (m) => m.toLowerCase()))} guide</a>.`}</p>${mine.length ? `
      <p class="pills">
        ${mine.map((o) => `<a class="pill" href="${urlPath(o)}">${esc(nameOf(o.food)[0])} near ${esc(x.short)} <span class="ct">${fmt(o.n)}</span></a>`).join("\n        ")}
      </p>` : ""}${same.length ? `
      <ul class="cards">
        ${same.map(({ o, c, d }) => `<li class="card"><a href="${urlPath(o)}">${esc(nameOf(p.food)[0])} near ${esc(shortOf(c))}</a><span class="meta">${fmt(o.n)} ${reach(o.a)} · ${d < 1 ? "under a mile" : `${Math.round(d)} ${plural(Math.round(d), "mile")}`} away</span></li>`).join("\n        ")}
      </ul>` : ""}`;
}

/* ---- the page --------------------------------------------------------------------- */
const NAME_COUNT = CAMPUSES.reduce((m, c) => m.set(c.n, (m.get(c.n) || 0) + 1), new Map());
function build(p, { STATES }) {
  const c = CAMPUS.get(p.campus), spec = specOf(p.food), f = nameOf(p.food);
  const url = `${ORIGIN}${urlPath(p)}`;
  const x = campusX(c, spec, { states: STATES, shared: NAME_COUNT.get(c.n) > 1 }, p.key);
  Object.assign(x, { f, food: p.food, a: p.a, n: p.n });
  const trail = [{ name: "Savor Scout", url: `${ORIGIN}/` }, { name: "Campuses", url: `${ORIGIN}/campus/` },
    { name: STATES[c.r] || c.r, url: `${ORIGIN}/campus/${c.r.toLowerCase()}` }, { name: shortOf(c), url: `${ORIGIN}/campus/${c.s}` }, { name: f[0], url }];
  const who = [...new Set([c.t, c.n.replace(/-Main Campus$/, "").replace(/^City Colleges of Chicago-/, ""), c.a].filter(Boolean))];
  const title = fitTitle([...who.flatMap((w) => spec.hook(x).map((h) => `${f[0]} Near ${w}: ${x.car ? h.replace(/By Walk$/, "By Drive").replace(/Walking Times/, "Drive Times").replace(/and Walk$/, "and Drive") : h}`)), ...who.map((w) => `${f[0]} Near ${w} | Savor Scout`), ...who.map((w) => `${f[0]} Near ${w}`)]);
  const count1 = `${count(x)}.`, desc = [`${count1} ${nearest(x)} Hours, walking times and who is open late.`, `${count1} ${nearest(x)}`, count1].find((d) => d.length <= 160) || count1;
  const body = compose(x, spec, { links: linksHtml(p, x), one: true });
  return {
    url, title, desc,
    body: `      ${crumbHtml(trail)}
      <p class="ss-kicker">${esc(f[0])} &middot; ${esc(c.c)}, ${esc(c.r)} &middot; <span class="nw">Checked ${CHECKED[0]}</span></p>
      <h1>${esc(body.h1)}</h1>
      <p class="lede">${esc(body.lede)}</p>${body.pick}
${body.sections}
      <hr>
      <p><a href="/campus/${c.s}">All food near ${esc(shortOf(c))}</a> &middot; <a href="${campusList(c.r)}">${esc(STATES[c.r] || c.r)} campuses</a> &middot; <a href="/">Savor Scout home</a></p>`,
    ld: ldFor({ title, desc, url, trail, list: body.list, faq: body.faq, about: { "@type": "CollegeOrUniversity", name: c.n,
      address: { "@type": "PostalAddress", addressLocality: c.c, addressRegion: c.r, addressCountry: "US" } } }),
  };
}

/* ---- the links in ----------------------------------------------------------------- */
/* On a campus page: each food that has a page there. */
function campusLinksHtml(c) {
  const mine = PAGES.filter((p) => p.campus === c.s).sort((a, b) => b.n - a.n);
  if (!mine.length) return "";
  const short = shortOf(c);
  return `
      <h2>One food at a time</h2>
      <p class="pills">
        ${mine.map((p) => `<a class="pill" href="${urlPath(p)}">${esc(nameOf(p.food)[0])} near ${esc(short)} <span class="ct">${fmt(p.n)}</span></a>`).join("\n        ")}
      </p>`;
}
/* On a state's list, after each campus. */
const campusInlineLinks = (c) => PAGES.filter((p) => p.campus === c.s).map((p) => `<a href="${urlPath(p)}">${esc(nameOf(p.food)[3].replace(/^(an?|something from an?) /, ""))}</a>`).join(", ");
/* On a city's page: the food pages of the campuses it is the nearest city page to, sixteen at most; the rest go to the next city along. */
const byCity = new Map();
function cityLinks(city, cities) {
  if (!byCity.size) {
    const near = PAGES.map((p) => ({ p, c: CAMPUS.get(p.campus) })).filter((o) => o.c && !isParked(urlPath(o.p))).map((o) => ({ ...o, to: cities.map((t) => [milesBetween(t, o.c), t.s]).filter((t) => t[0] <= 30).sort((a, b) => a[0] - b[0]).slice(0, 4) })).filter((o) => o.to.length);
    for (const o of near.sort((a, b) => a.to[0][0] - b.to[0][0])) {
      const to = o.to.find(([, s]) => (byCity.get(s) || []).length < 16) || o.to[0];
      byCity.set(to[1], [...(byCity.get(to[1]) || []), `<a href="${urlPath(o.p)}">${esc(nameOf(o.p.food)[0].replace(/ Food$/, " food"))} near ${esc(shortOf(o.c))}</a>`]);
    }
  }
  return byCity.get(city.s) || [];
}
/* On a food guide: the campuses with the most of it. */
function guideLinksHtml(food) {
  const mine = PAGES.filter((p) => p.food === food).sort((a, b) => b.n - a.n).slice(0, 24);
  if (!mine.length) return "";
  const [L] = nameOf(food);
  return `
      <h2>${esc(cap(L.replace(/ Food$/, " food")))} near campus</h2>
      <ul class="cards">
        ${mine.map((p) => { const c = CAMPUS.get(p.campus); return `<li class="card"><a href="${urlPath(p)}">${esc(L)} near ${esc(shortOf(c))}</a>` +
          `<span class="meta">${fmt(p.n)} ${reach(p.a)} · ${esc(c.c)}, ${esc(c.r)}</span></li>`; }).join("\n        ")}
      </ul>`;
}

module.exports = { PAGES, pagesFor, build, cityLinks, campusLinksHtml, campusInlineLinks, guideLinksHtml, urlPath, label };
