/* Generates the three written page classes and their hubs:
 *
 *   /what-to-eat/<situation>   60 pages — the decision, by circumstance
 *   /food/<dish>              229 pages — how to judge a dish, and what to order
 *   /diet/<restriction>        22 pages — eating out with a restriction
 *
 * WHY THESE AND NOT MORE CITY PAGES
 * The city pages compete for local intent against Yelp, TripAdvisor and
 * DoorDash, who have fifteen years of domain authority and the same underlying
 * place data we do. Multiplying them by cuisine — "best tacos in <every town>"
 * — would produce twenty thousand pages that say nothing a local could not
 * immediately catch us not knowing, which is the textbook description of a
 * doorway farm and would put the whole domain at risk.
 *
 * These three classes compete somewhere else entirely. "What to eat when
 * nothing sounds good", "how to find good ramen", "eating out with a sesame
 * allergy" are queries where the incumbent results are content farms and
 * fifteen-year-old forum threads, not entrenched directories — and where a
 * product whose entire job is making one decision has something true to say.
 *
 * Every word of the copy lives in scripts/data/*.js and was written per entry.
 * Nothing here fabricates a restaurant, a ranking, or a local detail: the pages
 * teach you what to look for and then hand you a search that does it.
 */
const fs = require("fs");
const path = require("path");
const {
  BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, fitTitle,
} = require("./lib/page");

const WHO = "make-guide-pages";
/* Each class is split across an original file and the later batches written
   from Search Console data — see the header of each *-more / dishes-* file.
   The generator sees one array per class and nothing downstream knows. */
const { GROUP_ENABLED } = require("./lib/features");
const { guideFor } = require("./lib/scene");
const { guideLinksHtml } = require("./lib/niche");
const DISH = require("./lib/dish");
const { LAYOUTS, titles } = require("./lib/dish-archetypes");
const SIT = require("./lib/sit");
const ANSWERS = require("./lib/food-answers");
const { LAYOUTS: SIT_LAYOUTS } = require("./lib/sit-archetypes");
/* Group advice that is really a pitch for the parked rooms feature. Shown only
   while rooms are switched on; plain advice about eating as a group stays. */
const ROOM_PITCH = /\broom\b|\brooms\b|veto|share (a|the) link/i;
/* Dec 10: 50 dish guides, 6 situations and 5 diets were in no other guide's related list, so their hub was the
   only page linking to them. Related links now run both ways: a guide also lists up to three of the guides that
   list it (least linked first), so birria, which lists tacos, is listed on the tacos guide. */
function backlinks(list, most = 3) {
  const bySlug = new Map(list.map((x) => [x.s, x]));
  const inbound = new Map();
  list.forEach((x) => (x.related || []).forEach((r) => inbound.set(r, (inbound.get(r) || 0) + 1)));
  const extra = new Map();
  const order = list.map((x, i) => [x, i])
    .sort((a, b) => (inbound.get(a[0].s) || 0) - (inbound.get(b[0].s) || 0) || a[1] - b[1]);
  for (const [x] of order) {
    for (const r of x.related || []) {
      const to = bySlug.get(r);
      const add = extra.get(r) || [];
      if (!to || (to.related || []).includes(x.s) || add.length >= most) continue;
      add.push(x.s);
      extra.set(r, add);
    }
  }
  return list.map((x) => (extra.has(x.s) ? { ...x, related: [...(x.related || []), ...extra.get(x.s)] } : x));
}
const SITUATIONS = backlinks([...require("./data/situations"), ...require("./data/situations-more")]);
/* Two files, one list. dishes.js is the original 29; dishes-more.js is the 39
   added after Search Console showed /food/korean-food out-pulling all 627
   campus pages combined. Split only so neither file becomes unmanageable to
   edit — the generator sees one array and nothing downstream knows. */
const DISHES = backlinks([
  ...require("./data/dishes"),
  ...require("./data/dishes-more"),
  ...require("./data/dishes-cuisines"),
  ...require("./data/dishes-formats"),
  ...require("./data/dishes-formats-2"),
]);

/* A slug ending in -food is a cuisine; anything else is a dish or a format.
   With 68 entries a flat list on the hub is a wall, so they are grouped. */
const isCuisine = (d) => /-food$/.test(d.s);
const DIETS = backlinks([...require("./data/diets"), ...require("./data/diets-more")]);
const CITIES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "us-cities.json"), "utf8"));

const shell = shellOrDie(WHO);
const RANKED_CITIES = require("./lib/city-ranks").LIVE_CITIES.length;
const app = (craving) => `/#craving=${encodeURIComponent(craving)}`;   // a fragment, not a new URL (see lib/page.js)
const sitMap = new Map(SITUATIONS.map((x) => [x.s, x]));
const dishMap = new Map(DISHES.map((x) => [x.s, x]));
const dietMap = new Map(DIETS.map((x) => [x.s, x]));

/* Top cities by population, for the "where" grid on every dish page. These link
   to the city pages rather than to the app so the link graph actually connects
   the two classes — a dish page is the hub a thousand city pages were missing. */

const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const list = (items) => `<ul>\n${items.map((i) => `        <li>${i}</li>`).join("\n")}\n      </ul>`;
const defs = (items) => `<ul>\n${items.map(([h, p]) =>
  `        <li><strong>${esc(h)}</strong> — ${esc(p)}</li>`).join("\n")}\n      </ul>`;
const paras = (ps) => ps.map((p) => `      <p>${esc(p)}</p>`).join("\n");

/* A direct answer to the question the page is most often reached by.

   Each came from Search Console: "is it weird to eat alone at a restaurant",
   "what is a kosher restaurant", "how to buy sushi". The question goes in as a
   heading worded the way people type it, and the answer sits immediately under
   it in forty to sixty words — the shape Google lifts into "People Also Ask"
   and featured snippets. The rest of the page is the long version; this is the
   short one, placed where it can be quoted. */
const qaHtml = (qa) => qa ? `
      <h2>${esc(qa[0])}</h2>
      <p class="qa">${esc(qa[1])}</p>` : "";

/* ---- the long form (data/guide-deep.js) ------------------------------------
   For the guides Google shows most: a "start here" list, every dish or drink
   in a table, short explainers, and the questions people type, each answered
   under its own heading in a sentence or two. */
const DEEP = require("./data/guide-deep");
const deepCount = (d) => (d.menu ? d.menu.groups.reduce((n, g) => n + g.rows.length, 0) : d.table ? d.table.rows.length : 0);
const fillCount = (t, n) => t.replace(/\{n-(\d+)\}/g, (m, k) => String(n - Number(k))).replace(/\{n\}/g, String(n));
/* A dish name that has its own guide links to it, where the guide exists. */
const named = (name, links) => {
  const slug = links && links[name];
  return slug && dishMap.has(slug) ? `<a href="/food/${slug}">${esc(name)}</a>` : esc(name);
};
const quickHtml = (q, links) => `
      <h2>${esc(q.h)}</h2>
      <ul>
${q.items.map(([h, p]) => `        <li><strong>${named(h, links)}</strong> — ${esc(p)}</li>`).join("\n")}
      </ul>`;
/* A real table, so the rows can be lifted into a search result as one. On a
   phone each row stacks into a small card (page.js), labelled from the header. */
function tableHtml(cols, rows, links) {
  return `<table class="tbl">
        <thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>
${rows.map((r) => `          <tr><th scope="row">${named(r[0], links)}</th>${r.slice(1).map((v, i) =>
    `<td data-label="${esc(cols[i + 1])}">${esc(v)}</td>`).join("")}</tr>`).join("\n")}
        </tbody>
      </table>`;
}
const menuHtml = (m, links) => `
      <h2>${esc(m.h)}</h2>
      <p>${esc(m.intro)}</p>${m.groups.map((g) => `
      <h3>${named(g.h, links)}</h3>
      ${tableHtml(["Dish", "What it is", "Spice"], g.rows, links)}`).join("")}`;
const drinksHtml = (t, links) => `
      <h2>${esc(t.h)}</h2>
      <p>${esc(t.intro)}</p>
      ${tableHtml(t.cols, t.rows, links)}${t.note ? `
      <p class="note">${esc(t.note)}</p>` : ""}`;
const moreHtml = (more) => more.map((m) => `
      <h2>${esc(m.h)}</h2>${m.paras ? `\n${paras(m.paras)}` : ""}${m.list ? `
      ${defs(m.list)}` : ""}`).join("");
const faqHtml = (f) => `
      <h2>${esc(f.h)}</h2>
      <div class="faq">
${f.items.map(([q, a]) => `        <h3>${esc(q)}</h3>\n        <p>${esc(a)}</p>`).join("\n")}
      </div>`;
const faqLd = (f) => ({
  "@type": "FAQPage",
  mainEntity: f.items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
});

/* Titles for the food guides, rewritten to the phrasing people actually type.

   Search Console, 24 September: "korean restaurants near me" (22), "korean
   cuisine near me" (13), "best korean food near me" (11), "korean places near
   me" (11) — 88 impressions on one page and zero clicks. The title was "How to
   Find Good Korean Food Near You — Barbecue and Everything Else": a how-to,
   shown to people looking for restaurants. The same shape on soup and salad.

   Still honest. Every one of these pages does help you pick a good one, and its
   button runs the search that picks one. The h1 keeps the original wording, so
   the page carries both phrasings. */
/* Small joining words stay lower case after the first word — "Fish and Chips",
   not "Fish And Chips" — since several dish names now carry them. */
const SMALL = new Set(["and", "or", "of", "the", "a", "with"]);
const titleCase = (t) => t.replace(/\b([a-z])/g, (m) => m.toUpperCase())
  .replace(/ (And|Or|Of|The|A|With)\b/g, (m, w) => (SMALL.has(w.toLowerCase()) ? " " + w.toLowerCase() : m));
/* Search copy for guides Google already shows but nobody clicks, written to the
   words people search with (Search Console, 15 October 2026):
     /food/korean-food  108 impressions, position 39, 0 clicks
     /food/soup          68 impressions, position 33, 0 clicks
   The title leads with the query, the description promises what the page has.

   Second batch, 18 October (impressions, position, clicks):
     coffee 73, 23.3, 0 · chicken-sandwich 51, 20.7, 0 · venezuelan-food 50, 29.2, 0
     arepas 45, 7.4, 0 · afghan-food 32, 44.7, 0 · diet/shellfish-allergy 33, 11.6, 0
   Drafted three ways (exact query match, concrete specifics, the searcher's
   job), then judged against the page text: nothing here promises what the page
   does not have. */
/* Korean food and coffee, third pass (November 2026). Over three months the
   two drew 638 and 667 impressions at positions 31.7 and 24.2, and no clicks,
   almost all from "near me" searches. Page one of those is a map of the
   searcher's own city, which a national page can't join, so these keep "near
   you" for the impressions they have and add what a guide can rank for: every
   common dish or drink explained, in tables (data/guide-deep.js), and the
   questions behind the searches. {n} is the count of dishes or drinks in
   those tables. */
const SEARCH_COPY = {
  "coffee": {
    seoTitle: ["Coffee Shops Near You & {n} Coffee Drinks Explained | Savor Scout", "Coffee Shops Near You & {n} Coffee Drinks Explained"],
    h1: "Coffee drinks explained, and how to find a good coffee shop near you",
    desc: "Latte, cappuccino, flat white, cortado, cold brew and {n-5} more coffee drinks explained, plus what to order and how to find a good coffee shop near you.",
    lede: "A coffee shop menu looks long, but nearly every coffee drink on it is espresso, filter coffee or cold brew with more or less milk. Here's what each one is and how it tastes, what to order if you're not sure, and how to tell a good coffee shop near you.",
    goodH: "How to tell a good coffee shop",
    orderH: "What to order at a new coffee shop",
  },
  "chicken-sandwich": {
    seoTitle: ["Fried Chicken Sandwich Near You, Classic or Spicy | Savor Scout", "Fried Chicken Sandwich Near You, Classic or Spicy"],
    h1: "How to find a good fried chicken sandwich near you",
    desc: "Brined thigh, a craggy crust, a toasted bun, sour pickles: what makes a good fried chicken sandwich. Savor Scout favors chicken shops over burger places.",
  },
  /* The cuisine guides with the biggest "near me" searches behind them (Semrush,
     October 2026): Mexican food near me 1.2M a month, Asian 301K, Vietnamese
     165K, Korean 135K. Titles lead with exactly that phrase. */
  "asian-food": {
    seoTitle: ["Asian Food Near You: Chinese, Japanese, Korean, Thai & More"],
  },
  "mexican-food": {
    seoTitle: [
      "Mexican Food Near You: Birria, Mole & What to Order | Savor Scout",
      "Mexican Food Near You: Birria, Mole & What to Order",
    ],
    h1: "Mexican food near you: how to find a good one",
    desc: "Oaxacan moles, Yucatecan cochinita, birria and barbacoa: how to tell a serious Mexican kitchen from a combo-plate menu, what to order, and where to look.",
  },
  "vietnamese-food": {
    seoTitle: [
      "Vietnamese Food Near You: Pho, Bánh Mì & Beyond | Savor Scout",
      "Vietnamese Food Near You: Pho, Bánh Mì & Beyond",
    ],
    h1: "Vietnamese food near you: beyond pho",
    desc: "Bun cha, bun bo Hue, com tam, banh mi: the Vietnamese dishes worth knowing beyond pho, and how to tell a serious kitchen near you.",
  },
  "venezuelan-food": {
    seoTitle: ["Venezuelan Food Near You: Pabellón, Cachapas and Tequeños"],
    h1: "How to find good Venezuelan food near you",
    desc: "Pabellón, cachapas and tequeños: what to order, how to tell a Venezuelan kitchen from a Colombian one, and where the {natl} US Venezuelan restaurants are.",
  },
  "arepas": {
    seoTitle: ["Arepas Near You: Venezuelan vs Colombian, What to Order"],
    h1: "How to find good arepas near you, Venezuelan or Colombian",
    desc: "Venezuelan arepas are split and stuffed, Colombian ones thin and flat. How to spot a good one and what to order, from reina pepiada to arepa de choclo.",
  },
  "afghan-food": {
    seoTitle: ["Afghan Food Near You: Kabuli Pulao, Mantu, Aushak | Savor Scout", "Afghan Food Near You: Kabuli Pulao, Mantu, Aushak"],
    h1: "How to find good Afghan food near you",
    desc: "Afghan restaurants are often signed Mediterranean or Middle Eastern, so cuisine filters miss them. Savor Scout searches by dish name. Plus what to order.",
  },
  "korean-food": {
    seoTitle: ["Korean Food Near You: {n} Dishes to Order, From BBQ to Stews"],
    h1: "Korean food near you: what to order, and how to find a good one",
    desc: "Bibimbap, bulgogi, kimchi jjigae and {n-3} more Korean dishes explained with spice levels, plus how Korean BBQ works and how to spot a good Korean restaurant.",
    lede: "Korean food is a lot more than barbecue: there are bubbling stews, rice and noodle bowls, savory pancakes and fried chicken made for sharing. Here's what each common dish is and how spicy it usually is, how Korean barbecue works, and how to tell a good Korean restaurant before you order.",
    goodH: "How to tell a good Korean restaurant",
  },
  soup: {
    seoTitle: [
      "Good Soup Near You: Pho, Ramen, Pozole and More | Savor Scout",
      "Good Soup Near You: Pho, Ramen, Pozole and More",
    ],
    h1: "Good soup near you, and how to find it",
    desc: "Pho, ramen, pozole, matzo ball: where good soup actually is, how to tell a kitchen makes its own, and the soups worth seeking out.",
  },
};

/* A dish name in the middle of a sentence: "Find chicken sandwich near you",
   not "Find Chicken sandwich". Names that start with a place or people keep
   their capital (Korean BBQ, Nashville hot chicken, Pad Thai, Eggs Benedict). */
const KEEPS_CAPITAL = /^(Korean|Nashville|Peking|Chinese|Pad|Bún|Neapolitan|New|Detroit|Italian|Eggs|Cuban|Tacos al)/;
function inSentence(n) {
  if (/ food$/.test(n) && !/^(Soul|Halal|Southern) /.test(n)) return n;   // Mexican food, Korean food
  return KEEPS_CAPITAL.test(n) ? n : n[0].toLowerCase() + n.slice(1);
}

/* Guides where shellfish is the main event or a common hidden ingredient
   (fish sauce, shrimp paste, shared fryers): the place a reader with the
   allergy most needs the allergy guide. */
const SHELLFISH = new Set(["seafood", "sushi", "oysters", "crab", "lobster", "lobster-rolls", "seafood-boil", "crawfish",
  "shrimp-and-grits", "poke", "ceviche", "mariscos", "fish-tacos", "thai-food", "vietnamese-food", "gumbo", "jambalaya",
  "po-boys", "cajun-food", "pad-thai", "dim-sum", "paella", "tempura"]);

/* A guide that gathers others (/food/asian-food): every guide inside it, with
   how many of that kind of place open listings put in the US. */
function hubHtml(x) {
  const rows = x.hub.filter((h) => dishMap.has(h)).map((h) => {
    const g = guideFor(h);
    const n = g && !g.via ? ` <span class="ct">${g.natl.toLocaleString("en-US")}</span>` : "";
    return `<a class="pill" href="/food/${h}">${esc(dishMap.get(h).n)}${n}</a>`;
  });
  return `
      <h2>The ${esc(x.n)} guides</h2>
      <p>Each of these goes deeper on one cuisine or dish: what to order and how to spot a good kitchen. Numbers are US listings in open map data.</p>
      <p class="pills">
        ${rows.join("\n        ")}
      </p>`;
}

const SEARCH_COPY_DIET = {
  "shellfish-allergy": {
    seoTitle: ["Shellfish Allergy at Restaurants: Hidden Sources and What to Ask"],
    h1: "Eating out with a shellfish allergy: what to ask before you order",
    desc: "Shellfish can hide in oyster sauce, shrimp paste, fish sauce, seafood stock and shared fryers. What to ask the kitchen, and which cuisines are easier.",
  },
};

function dishTitle(x, g) {
  if (x.seoTitle) return fitTitle(x.seoTitle);
  return fitTitle(titles(g, (x.near || x.n).replace(/ food$/i, (m) => (/-food$/.test(x.s) ? "" : m))));
}

const write = (dir, slug, html) => {
  fs.mkdirSync(path.join(BUILD, dir), { recursive: true });
  fs.writeFileSync(path.join(BUILD, dir, `${slug}.html`), html);
};

/* ---- situations ----------------------------------------------------------- */

const SIT_HUB = { name: "What to eat", url: `${ORIGIN}/what-to-eat/` };

function situationPage(x) {
  const g = SIT.situation(x, { nameOf: (d) => (d.startsWith("diet:") ? dietMap.get(d.slice(5)).n : dishName(d)) });
  if (!g) { console.error(`${WHO}: /what-to-eat/${x.s} has no card in data/sit-cards`); process.exit(1); }
  const url = `${ORIGIN}/what-to-eat/${x.s}`;
  const trail = [HOME, SIT_HUB, { name: x.h1, url }];

  const dishLinks = (x.dishes || []).map((d) =>
    `<a href="/food/${d}">${esc(dishMap.get(d).n.replace(/^[a-z]/, (m) => m.toUpperCase()))}</a>`).join(", ");
  const relLinks = (x.related || []).map((r) => `<a href="/what-to-eat/${r}">${esc(sitMap.get(r).h1)}</a>`);

  /* The older hand-written parts, under the headings the layout gives them. */
  const part = (h, html) => (html ? `
      <h2>${esc(h)}</h2>
${html}` : "");
  const e = {
    look: (h) => part(h || x.look.intro.replace(/:$/, ""), `      ${defs(x.look.items)}`),
    why: (h) => part(h, paras(x.why)),
    avoid: (h) => part(h, `      <p>${esc(x.avoid)}</p>`),
    group: (h) => (x.group && (GROUP_ENABLED || !ROOM_PITCH.test(x.group)) ? part(h, `      <p>${esc(x.group)}</p>`) : ""),
  };

  const body = `      ${crumbHtml(trail)}
      <h1>${esc(x.h1)}</h1>
      <p class="lede">${esc(x.lede)}</p>${SIT.pickHtml(g)}${qaHtml(x.qa)}
${SIT_LAYOUTS[g.card.layout](g, e).filter(Boolean).join("\n")}

      <h2>Related</h2>
      <p>Food guides that fit: ${dishLinks}.</p>
      ${list(relLinks)}${g.counted ? `
      <p class="note">Counted from open listings, ${DISH.MONTH} (<a href="/about/data">how we check and count</a>). The tables of kinds of place are our own advice, not data.</p>` : ""}
      <hr>
      <p><a href="/what-to-eat/">All ${SITUATIONS.length} situations</a> &middot;
         <a href="/food/">Food guides</a> &middot;
         <a href="/eat/">Cities</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: x.h1,
    description: x.desc,
    url,
    author: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    publisher: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    mainEntityOfPage: url,
    breadcrumb: breadcrumb(trail),
  });

  return { url, html: render(shell, { title: x.title, desc: x.desc, url, body, ld, who: WHO }) };
}

/* ---- dishes --------------------------------------------------------------- */

const FOOD_HUB = { name: "Food guides", url: `${ORIGIN}/food/` };

/* A short description, finished with the page's own national count: "Plus where the US's 273 Polish restaurants are,
   led by Chicago." Only where it fits, and only for a guide counted from its own kind of place, so the sentence names
   exactly what was counted. */
const CITY_NAME = new Map(CITIES.map((c) => [c.s, c.c]));
function withCount(desc, g) {
  if (!g || !g.S || g.S.by !== "type" || g.S.n < 50 || g.S.kinds.length !== 1 || desc.length >= 110) return desc;
  const top = g.S.top.find(([s]) => CITY_NAME.has(s));
  const n = `${g.S.n.toLocaleString("en-US")} ${DISH.kinds(g)}`;
  return [
    ...(top ? [`${desc} Plus where the US's ${n} are, led by ${CITY_NAME.get(top[0])}.`] : []),
    `${desc} Plus where the US's ${n} are.`,
  ].find((d) => d.length <= 160) || desc;
}

const hasDish = (s) => dishMap.has(s);
const dishName = (s) => inSentence(dishMap.get(s).n);
/* The schema type for a guide's places: a coffee shop is not a Restaurant. */
const PLACE_TYPE = { coffee: "CafeOrCoffeeShop", matcha: "CafeOrCoffeeShop", bakery: "Bakery", donuts: "Bakery", bagels: "Bakery", "ice-cream": "IceCreamShop", gelato: "IceCreamShop", "shaved-ice": "IceCreamShop" };

function dishPage(x) {
  let deep = DEEP[x.s];
  const g = DISH.guide(x, { name: inSentence(x.n), has: hasDish, nameOf: dishName });
  /* A page with questions of its own at the end takes the new ones into that list, once each. */
  if (deep && deep.faq) deep = { ...deep, faq: { ...deep.faq, items: [...deep.faq.items, ...ANSWERS.items(x.s, inSentence(x.n), [x.qa ? x.qa[0] : "", ...deep.faq.items.map(([q]) => q)])] } };
  if (!g) { console.error(`${WHO}: /food/${x.s} has no card in data/dish-cards`); process.exit(1); }
  if (SEARCH_COPY[x.s]) {
    x = { ...x, ...SEARCH_COPY[x.s] };
    if (g.S) x.desc = x.desc.replace("{natl}", g.S.n.toLocaleString("en-US"));
    if (deep) {
      const n = deepCount(deep);
      x.desc = fillCount(x.desc, n);
      if (x.seoTitle) x.seoTitle = x.seoTitle.map((t) => fillCount(t, n));
    }
  } else {
    x = { ...x, desc: ANSWERS.desc(withCount(x.desc, g), x.s) };
  }
  const url = `${ORIGIN}/food/${x.s}`;
  const trail = [HOME, FOOD_HUB, { name: x.n, url }];
  const layout = LAYOUTS[g.card.layout];

  /* The older hand-written parts, under the headings this layout gives them. */
  const e = {
    good: (h) => `
      <h2>${esc(x.goodH || h)}</h2>
      ${defs(x.good)}`,
    order: (h) => (deep && deep.order === false ? "" : `
      <h2>${esc(x.orderH || h)}</h2>
      ${defs(x.order)}`),
    hub: x.hub ? hubHtml(x) : "",
    deep: deep ? [
      deep.quick && quickHtml(deep.quick, deep.links),
      deep.menu && menuHtml(deep.menu, deep.links),
      deep.table && drinksHtml(deep.table, deep.links),
      deep.more && moreHtml(deep.more),
    ].filter(Boolean).join("") : "",
  };
  const parts = layout.body(g, e).filter(Boolean);
  if (!(deep && deep.faq)) parts.splice(2, 0, ANSWERS.html(x.s, inSentence(x.n)));       // after what to look for and which kind to get
  const sections = parts.join("\n");
  const relDish = (x.related || []).map((d) =>
    `<a href="/food/${d}">${esc(dishMap.get(d).n.replace(/^[a-z]/, (m) => m.toUpperCase()))}</a>`).join(", ");
  const relSit = (x.situations || []).map((s) =>
    `<li><a href="/what-to-eat/${s}">${esc(sitMap.get(s).h1)}</a></li>`).join("\n        ");

  const body = `      ${crumbHtml(trail)}
      <h1>${esc(x.h1)}</h1>
      <p class="lede">${esc(x.lede)}</p>${DISH.pickHtml(g, layout.pick(g))}${qaHtml(x.qa)}
${sections}
${guideLinksHtml(x.s)}

      <h2>How Savor Scout looks for it</h2>
      <p>${esc(x.signals)}</p>
${deep && deep.faq ? faqHtml(deep.faq) : ""}${SHELLFISH.has(x.s) ? `
      <p class="note">Shellfish allergy at the table? <a href="/diet/shellfish-allergy">Where shellfish hides on a menu, and what to ask before you order</a>.</p>` : ""}
      <h2>Related food guides</h2>
      <p>${relDish}</p>

      <h2>When you might want this</h2>
      <ul>
        ${relSit}
      </ul>${DISH.countNote(g)}
      <hr>
      <p><a href="/food/">All food guides</a> &middot;
         <a href="/what-to-eat/">What to eat when&hellip;</a> &middot;
         <a href="/eat/">Cities</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

  const places = DISH.placesLd(g, PLACE_TYPE[x.s]);
  const article = {
    "@type": "Article",
    headline: x.h1,
    description: x.desc,
    url,
    author: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    publisher: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    mainEntityOfPage: url,
    ...(places ? { mentions: places } : {}),
  };
  /* With a FAQ on the page, the page's facts sit side by side: the article,
     its trail as a BreadcrumbList of its own, and the questions as a FAQPage
     matching the ones shown. Article stays first, where the date goes. */
  const ld = JSON.stringify(deep && deep.faq
    ? { "@context": "https://schema.org", "@graph": [article, breadcrumb(trail), faqLd(deep.faq)] }
    : { "@context": "https://schema.org", ...article, breadcrumb: breadcrumb(trail) });

  return { url, html: render(shell, { title: dishTitle(x, g), desc: x.desc, url, body, ld, who: WHO }), layout: g.card.layout };
}

/* ---- diets ---------------------------------------------------------------- */

const DIET_HUB = { name: "Eating out with a restriction", url: `${ORIGIN}/diet/` };

/* Four kinds of guide: an allergy starts with what to ask, a religious rule with how to check, a choice with the
   kitchens built around it, a health diet with what to change on the plate. */
const DIET_KIND = {
  allergy: ["gluten-free", "peanut-and-tree-nut-allergy", "shellfish-allergy", "fish-allergy", "dairy-free", "egg-allergy", "sesame-allergy", "soy-allergy", "alpha-gal"],
  rule: ["halal", "kosher", "jain"],
  choice: ["vegan", "vegetarian", "pescatarian"],
  health: ["low-fodmap", "keto-and-low-carb", "paleo", "high-protein", "heart-healthy", "low-sodium", "diabetes-friendly"],
};
const dietKind = (s) => Object.keys(DIET_KIND).find((k) => DIET_KIND[k].includes(s));
/* Only where the words make a sensible search on their own: never for an allergy, where a search is not a safety check. */
const DIET_CHIP = { vegan: "Vegan", vegetarian: "Vegetarian", pescatarian: "Pescatarian", halal: "Halal", kosher: "Kosher", jain: "Jain", "keto-and-low-carb": "Low-carb", paleo: "Paleo", "high-protein": "High-protein" };

/* The answers of the food guides, sorted, on the four guides they are about. */
const SORTED_FOR = { "gluten-free": "gf", vegetarian: "veg", vegan: "vegan", halal: "halal" };
function dietPage(x) {
  if (SEARCH_COPY_DIET[x.s]) x = { ...x, ...SEARCH_COPY_DIET[x.s] };
  const kind = dietKind(x.s);
  const g = DISH.guide(x, { name: x.n, key: `diet:${x.s}`, has: hasDish, nameOf: dishName, what: `${x.n} food`, chip: DIET_CHIP[x.s] });
  if (!g || !kind) { console.error(`${WHO}: /diet/${x.s} has no card in data/dish-cards/diet.txt, or no kind`); process.exit(1); }
  const url = `${ORIGIN}/diet/${x.s}`;
  const trail = [HOME, DIET_HUB, { name: x.n, url }];

  const relDiet = (x.related || []).map((d) =>
    `<li><a href="/diet/${d}">${esc(dietMap.get(d).h1)}</a></li>`).join("\n        ");
  const relDish = (x.dishes || []).map((d) =>
    `<a href="/food/${d}">${esc(dishMap.get(d).n.replace(/^[a-z]/, (m) => m.toUpperCase()))}</a>`).join(", ");
  const relSit = (x.situations || []).map((s) =>
    `<a href="/what-to-eat/${s}">${esc(sitMap.get(s).h1.toLowerCase())}</a>`).join(", ");

  const say = (h, html) => `
      <h2>${esc(h)}</h2>
${html}`;
  const { rubric, matrix, wrong, cities, price, hours } = DISH;
  const limit = `
      <p class="note"><strong>What this does not do.</strong> ${esc(x.limit)}</p>`;
  const named = `${x.n} restaurants`;
  const BODY = {
    allergy: () => [
      rubric(g, { h: "Three questions, and the answers that count", cols: ["Ask", "An answer you can work with", "Leave if you hear"] }),
      say("Where it hides", paras(x.wrong)),
      matrix(g, { h: "Easier kitchens, and what can still catch you", cols: ["Kitchen", "Start with", "Still ask about"] }),
      wrong(g, { h: "Mistakes people make once" }),
      say("What to say, and to whom", `      ${defs(x.ask)}`),
      say("Cuisine by cuisine", `      ${defs(x.cuisines)}`),
      cities(g, { h: `Where to find ${named}` }),
    ],
    rule: () => [
      rubric(g, { h: "How to check a place in three questions", cols: ["Ask or look for", "Good answer", "Not enough"] }),
      cities(g, { h: `Where to find ${named}` }),
      matrix(g, { h: "Where to start looking", cols: ["Kitchen", "What you can expect", "Still check"] }),
      say("What the sign does not tell you", paras(x.wrong)),
      say("What to ask when you call", `      ${defs(x.ask)}`),
      wrong(g, { h: "Easy to get wrong" }),
      hours(g, { h: "Hours" }),
      say("Which cuisines fit, and which do not", `      ${defs(x.cuisines)}`),
    ],
    choice: () => [
      matrix(g, { h: "Kitchens where this is dinner, not a substitute", cols: ["Kitchen", "What to eat there", "Ask about"] }),
      rubric(g, { h: "Before you order", cols: ["Ask or look for", "Good sign", "Bad sign"] }),
      cities(g, { h: `Where to find ${named}` }),
      say("What gets in without being on the menu", paras(x.wrong)),
      say("Questions that get a real answer", `      ${defs(x.ask)}`),
      wrong(g, { h: "What not to settle for" }),
      say("Cuisine by cuisine", `      ${defs(x.cuisines)}`),
      price(g, { h: "What it costs" }),
      hours(g, { h: "When they are open" }),
    ],
    health: () => [
      rubric(g, { h: "Three questions that change the plate", cols: ["Ask or look for", "Good answer", "Pick something else if"] }),
      matrix(g, { h: "Easier places to start", cols: ["Kitchen", "Order", "Watch for"] }),
      wrong(g, { h: "What undoes a careful order" }),
      say("How to ask for it", `      ${defs(x.ask)}`),
      say("Why restaurants make this hard", paras(x.wrong)),
      say("Cuisines that help, and ones that do not", `      ${defs(x.cuisines)}`),
    ],
  };
  const PICK = {
    allergy: { ask: "Need a short list to call?", btn: "Find a place to call first" },
    rule: { ask: "Want one to start with?", btn: `Find ${x.n} food near me` },
    choice: { ask: "Rather not read menus?", btn: `Pick one ${x.n} place near me` },
    health: { ask: "Want one that makes it easy?", btn: `Find ${x.n} food near me` },
  };

  const body = `      ${crumbHtml(trail)}
      <h1>${esc(x.h1)}</h1>
      <p class="lede">${esc(x.lede)}</p>${DISH.pickHtml(g, PICK[kind])}${kind === "allergy" ? limit : ""}${qaHtml(x.qa)}
${BODY[kind]().filter(Boolean).join("\n")}${SORTED_FOR[x.s] ? ANSWERS.sorted(SORTED_FOR[x.s], { has: hasDish, nameOf: (s) => dishMap.get(s).n }) : ""}

      <h2>How Savor Scout helps</h2>
      <p>${esc(x.tool)}</p>${kind === "allergy" ? "" : limit}

      <h2>Food guides that go with this</h2>
      <p>${relDish}</p>
      <p>Situations where it comes up: ${relSit}.</p>

      <h2>Related guides</h2>
      <ul>
        ${relDiet}
      </ul>${DISH.countNote(g)}
      <hr>
      <p><a href="/diet/">All dietary guides</a> &middot;
         <a href="/food/">Food guides</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

  const places = DISH.placesLd(g);
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: x.h1,
    description: x.desc,
    url,
    author: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    publisher: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    mainEntityOfPage: url,
    ...(places ? { mentions: places } : {}),
    breadcrumb: breadcrumb(trail),
  });

  return { url, html: render(shell, { title: x.seoTitle ? fitTitle(x.seoTitle) : x.title, desc: x.desc, url, body, ld, who: WHO }) };
}

/* ---- hubs ----------------------------------------------------------------- */

function hub({ dir, hubNode, title, desc, h1, intro, groups, extra }) {
  const trail = [HOME, hubNode];
  const body = `      ${crumbHtml(trail)}
      <h1>${esc(h1)}</h1>
      <p class="lede">${esc(intro)}</p>
${groups}
${extra || ""}
      <hr>
      <p><a href="/what-to-eat/">What to eat when&hellip;</a> &middot;
         <a href="/food/">Food guides</a> &middot;
         <a href="/diet/">Dietary guides</a> &middot;
         <a href="/eat/">Cities</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: h1,
    description: desc,
    url: hubNode.url,
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
    breadcrumb: breadcrumb(trail),
  });

  fs.mkdirSync(path.join(BUILD, dir), { recursive: true });
  fs.writeFileSync(path.join(BUILD, dir, "index.html"),
    render(shell, { title, desc, url: hubNode.url, body, ld, who: WHO }));
}

/* Situations are grouped rather than listed flat, because thirty links in one
   column is a wall and the groupings are how somebody actually arrives: by how
   they feel, by who they are with, or by what the day is doing to them. */
const SIT_GROUPS = [
  ["When you can't decide", ["cant-decide", "nothing-sounds-good", "too-tired-to-cook", "trying-something-new",
    "stressed", "sad"]],
  ["How you're feeling", ["hungover", "sick-with-a-cold", "after-a-workout", "eating-healthy", "cheat-day",
    "pregnant", "hot-day", "cold-rainy-night"]],
  ["Who you're with", ["first-date", "second-date", "date-night", "meeting-the-parents", "with-picky-eaters",
    "with-a-toddler", "with-teenagers", "with-grandparents", "with-a-dog", "wheelchair-access",
    "vegetarians-and-meat-eaters", "big-group", "friends-visiting", "catching-up", "eating-alone"]],
  ["Work", ["work-team-lunch", "quick-lunch", "breakfast-meeting", "business-dinner", "job-interview-lunch",
    "traveling-for-work"]],
  ["Occasions", ["birthday-dinner", "anniversary", "proposal", "graduation", "celebrating", "after-a-funeral"]],
  ["Holidays", ["valentines-day", "mothers-day", "fathers-day", "thanksgiving", "christmas-day",
    "new-years-eve", "watching-the-game"]],
  ["Time, place and money", ["early-morning", "late-night", "after-a-shift", "on-a-budget", "finals-week",
    "sunday-night", "somewhere-quiet", "outdoor-dining"]],
  ["On the move", ["road-trip", "before-a-flight", "moving-day", "new-in-town"]],
];

/* ---- write everything ------------------------------------------------------ */

const urls = [];
const push = (loc, pri, freq = "monthly") => urls.push({ loc, pri, freq });

SITUATIONS.forEach((x) => {
  const p = situationPage(x);
  write("what-to-eat", x.s, p.html);
  push(p.url, "0.8");
});
DISHES.forEach((x) => {
  const p = dishPage(x);
  write("food", x.s, p.html);
  push(p.url, "0.8");
});
DIETS.forEach((x) => {
  const p = dietPage(x);
  write("diet", x.s, p.html);
  push(p.url, "0.8");
});

const seen = new Set();
SIT_GROUPS.forEach(([, slugs]) => slugs.forEach((s) => {
  if (!sitMap.has(s)) { console.error(`${WHO}: SIT_GROUPS names unknown situation "${s}"`); process.exit(1); }
  seen.add(s);
}));
const ungrouped = SITUATIONS.filter((x) => !seen.has(x.s));
if (ungrouped.length) {
  console.error(`${WHO}: situations missing from SIT_GROUPS: ${ungrouped.map((x) => x.s).join(", ")}`);
  process.exit(1);
}

hub({
  dir: "what-to-eat",
  hubNode: SIT_HUB,
  title: `What to Eat When… — ${SITUATIONS.length} Guides to Deciding | Savor Scout`,
  desc: `Can't decide what to eat? ${SITUATIONS.length} guides to picking a restaurant by situation — hungover, on a first date, with a big group, broke, or when nothing sounds good.`,
  h1: "What to eat when…",
  intro:
    "Choosing a restaurant is rarely a question about food. It is a question about what kind of evening it is, who is at the table, and how much attention you have left. These are written for the situation rather than the cuisine.",
  groups: SIT_GROUPS.map(([label, slugs]) =>
    `      <h2>${esc(label)}</h2>\n      <ul>\n` +
    slugs.map((s) => {
      const x = sitMap.get(s);
      return `        <li><a href="/what-to-eat/${s}">${esc(x.h1)}</a> — ${esc(x.lede.split(". ")[0])}.</li>`;
    }).join("\n") + "\n      </ul>").join("\n"),
});

/* The food hub follows the layouts: guides that are judged the same way sit together, each with the styles it compares. */
const FOOD_GROUPS = [
  ["broth", "Broth and noodles", "Judged by the bowl: what is in the broth, and how the noodles hold up in it."],
  ["handheld", "Eaten with your hands", "Judged in ten seconds at the counter: bread, tortilla or wrapper first."],
  ["styles", "Pizza, by style", "Same word, five different foods. Start with the crust."],
  ["shared", "For the whole table", "How many people, who orders, and how the table works."],
  ["morning", "Before noon", "When to get there matters as much as where."],
  ["sweet", "Sweet things", "Look in the case before you read the menu."],
  ["region", "American, region by region", "The versions you will meet, and where each is a habit."],
  ["counter", "Counters, trucks and halls", "What the line tells you."],
  ["plate", "Sit-down plates", "How to tell from the plate, and what it is likely to cost."],
  ["bowl", "Bowls and salads", "Build your own, without building a bad one."],
  ["kitchen", "Big cuisines, kitchen by kitchen", "Each of these is several cuisines under one sign."],
  ["rare", "Harder to find", "Where there is one at all, what the sign may say instead, and what to order the first time."],
];
const byLayout = new Map(FOOD_GROUPS.map(([k]) => [k, []]));
DISHES.forEach((d) => {
  const card = DISH.CARDS.get(d.s);
  if (!card || !byLayout.has(card.layout)) { console.error(`${WHO}: no hub group for /food/${d.s}`); process.exit(1); }
  byLayout.get(card.layout).push(d);
});
const styleLine = (s) => {
  const names = DISH.CARDS.get(s).styles.map((r) => r.name.split(/\s*[,(:]/)[0]).filter((n) => n.length <= 24).slice(0, 3);
  return names.length > 1 ? names.join(", ") : "";
};
hub({
  dir: "food",
  hubNode: FOOD_HUB,
  title: "Food Guides: How to Find the Good Version of Anything",
  desc: `${DISHES.length} food guides, grouped by how you judge them: what separates a great taco, ramen, pizza or barbecue from an average one, and what to order.`,
  h1: "How to find the good version of anything",
  intro:
    "What makes a taco good has nothing in common with what makes a bowl of ramen good. These guides are grouped by how you judge the food: at the counter, in the bowl, from the plate, or by how the table works.",
  groups: FOOD_GROUPS.map(([k, h, line]) => `      <h2>${esc(h)}</h2>\n      <p>${esc(line)}</p>\n      <ul class="cols">\n` +
    byLayout.get(k).slice().sort((a, b) => a.n.localeCompare(b.n)).map((d) => {
      const st = styleLine(d.s);
      return `        <li><a href="/food/${d.s}">${esc(d.n.charAt(0).toUpperCase() + d.n.slice(1))}</a>${st ? `<br><span class="addr">${esc(st)}</span>` : ""}</li>`;
    }).join("\n") + "\n      </ul>").join("\n"),
  extra: `${ANSWERS.sorted("hot", { has: hasDish, nameOf: (s) => dishMap.get(s).n })}
      <h2>Or start from where you are</h2>
      <p>
        Pick one of ${RANKED_CITIES.toLocaleString("en-US")} US cities and Savor Scout opens with the location already set.
      </p>
      <p><a href="/eat/">Browse cities &rarr;</a></p>`,
});

/* The diet hub gives each guide's first question, since that is what most people came for. */
const DIET_GROUPS = [
  ["allergy", "Allergies: ask first", "The first question to ask, for each."],
  ["rule", "Religious rules: check first", "What to look for before you sit down."],
  ["choice", "Choices: pick the kitchen first", "Start with a cuisine where it is dinner, not a substitute."],
  ["health", "Health: change the plate", "What to ask before you order."],
];
hub({
  dir: "diet",
  hubNode: DIET_HUB,
  title: "Eating Out With a Dietary Restriction: Practical Guides",
  desc: `${DIETS.length} practical guides to eating out with an allergy or dietary restriction: what goes wrong in kitchens, what to ask, and which cuisines are structurally easier.`,
  h1: "Eating out with a restriction",
  intro:
    "These cover what actually goes wrong in a restaurant kitchen, the questions that get a useful answer, and which cuisines are structurally easier — which differs enormously depending on what you are avoiding.",
  groups: DIET_GROUPS.map(([k, h, line]) => `      <h2>${esc(h)}</h2>\n      <p>${esc(line)}</p>\n      <ul>\n` +
    DIET_KIND[k].map((s) => `        <li><a href="/diet/${s}">${esc(dietMap.get(s).h1)}</a> — ${esc(SIT.typo(DISH.CARDS.get(`diet:${s}`).checks[0][0]))}</li>`).join("\n") +
    "\n      </ul>").join("\n"),
  extra: `      <p class="note">
        <strong>These are discovery guides, not safety checks.</strong> Savor Scout reads what
        restaurants and reviewers have written. It has not visited any kitchen and cannot see a
        shared fryer. For a serious allergy, use it to find places worth calling — and then call
        them.
      </p>`,
});

push(`${ORIGIN}/what-to-eat/`, "0.9", "weekly");
push(`${ORIGIN}/food/`, "0.9", "weekly");
push(`${ORIGIN}/diet/`, "0.9", "weekly");

emit("guides", urls);
console.log(`${WHO}: ${SITUATIONS.length} situations + ${DISHES.length} dishes + ${DIETS.length} diets + 3 hubs = ${urls.length} urls`);
