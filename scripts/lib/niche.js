/* Campus x cuisine pages: /campus/<school>/<food>, "Pizza near Simmons".
 *
 * The pages answer a narrow search exactly: the title and h1 are the search,
 * and the body is the real listings that answer it. Data from
 * scripts/data/campus-cuisine.json (scripts/fetch-nearby-places.py), which
 * only includes a pair with at least `min_places` matching listings within a
 * mile (scripts/data/niche-config.json), so no page here is thin or empty.
 * Raise `batch` in that config to publish the next set.
 *
 * What these pages do not claim: prices, opening hours, ratings. The listings
 * carry none of those, so "cheap", "open now" and "best" are not in any title.
 */
const fs = require("fs");
const path = require("path");
const { esc, fitTitle, dataMonth, isParked } = require("./page");
const { CAMPUSES } = require("./campuses");
const { listSentence } = require("./scene");
const { whereHtml } = require("./map");

const FILE = path.join(__dirname, "..", "data", "campus-cuisine.json");
const DATA = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { pages: [] };
const CAMPUS = new Map(CAMPUSES.map((c) => [c.s, c]));
const DISH = new Map([
  ...require("../data/dishes"), ...require("../data/dishes-more"), ...require("../data/dishes-cuisines"),
  ...require("../data/dishes-formats"), ...require("../data/dishes-formats-2"),
].map((d) => [d.s, d]));

/* A parked pair (data/parked.json) is not built and not linked; its data
   stays in campus-cuisine.json, so taking it off the list brings it back. */
const PAGES = DATA.pages.filter((p) => CAMPUS.has(p.campus) && DISH.has(p.food) && !isParked(`/campus/${p.campus}/${p.food}`));

/* How each food is named in a title and in a sentence. */
const LABEL = {
  coffee: ["Coffee Shops", "coffee shops"], bakery: ["Bakeries", "bakeries"], deli: ["Delis", "delis"],
  sandwiches: ["Sandwich Shops", "sandwich shops"], burgers: ["Burgers", "burger places"],
  "fried-chicken": ["Fried Chicken", "fried chicken places"], seafood: ["Seafood", "seafood restaurants"],
  sushi: ["Sushi", "sushi restaurants"], ramen: ["Ramen", "ramen shops"], pizza: ["Pizza", "pizza places"],
  tacos: ["Tacos", "taco places"], breakfast: ["Breakfast", "breakfast spots"], "ice-cream": ["Ice Cream", "ice cream shops"],
  bagels: ["Bagels", "bagel shops"], donuts: ["Donuts", "donut shops"], dessert: ["Dessert", "dessert places"],
  wings: ["Wings", "wing spots"], bbq: ["BBQ", "barbecue places"],
};
function label(food) {
  if (LABEL[food]) return LABEL[food];
  const n = DISH.get(food).n;                        // "Korean food"
  const title = n.replace(/\b\w/g, (ch) => ch.toUpperCase());
  return [title, `${n.replace(/ food$/, "")} restaurants`];
}

/* A dish name mid-sentence: "Italian food" keeps its capital, "pizza" does not. */
function inSentence(n) {
  if (/^[A-Z]{2}/.test(n)) return n;   // BBQ stays BBQ mid-sentence
  if (/ food$/.test(n) && !/^(Soul|Halal|Southern) /.test(n)) return n;
  return /^(Korean|Nashville|Peking|Chinese|Pad|Neapolitan|New|Detroit|Italian|Cuban)/.test(n) ? n : n[0].toLowerCase() + n.slice(1);
}
const sentenceLabel = (food) => { const t = LABEL[food] ? LABEL[food][0] : DISH.get(food).n; return (t[0] + t.slice(1).toLowerCase()).replace(/\bbbq\b/i, "BBQ"); };

/* The name to use after the first mention. The alias field (from IPEDS) is
   sometimes several names run together ("UCI  UC Irvine", "Regis/Regis
   College/RU/...", "David Lipscomb University  David Lipscomb  Lipscomb") or
   another body's name ("... Community College District"): then the acronym
   that spells the name's initials, or the name itself. */
const SKIPW = new Set(["of", "the", "at", "and", "in", "for"]);
function shortOf(c) {
  const plain = c.n.replace(/[- ]Main Campus$/, "");
  const a = String(c.a || "").trim();
  if (!a) return plain;
  const parts = a.split(/\s{2,}|\s*[\/;,|]\s*/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 1 && a.length <= c.n.length && !/\b(formerly|district|seminary)\b/i.test(a)) return a;
  const initials = plain.split(/[\s-]+/).filter((w) => w && !SKIPW.has(w.toLowerCase())).map((w) => w[0].toUpperCase()).join("");
  const acr = parts.find((x) => /^[A-Z][A-Za-z&]{2,6}$/.test(x) && (x.match(/[A-Z]/g) || []).length >= 2 && initials.startsWith(x.toUpperCase().replace(/&/g, "")));
  return acr || plain;
}
const titleName = (c) => c.t || shortOf(c);
const urlPath = (p) => `/campus/${p.campus}/${p.food}`;
const fmt = (n) => n.toLocaleString("en-US");

function mapsLink(p) {
  const q = `${p.n} ${p.st} ${p.loc} ${p.reg}`.replace(/\s+/g, " ").trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/* The count leads: "112 Italian Restaurants Near Suffolk University". A
   number is the one thing a directory result never puts first, and it is the
   page's real content. No "best", "verified" or "top picks": the listings are
   unranked and unreviewed, and a title that promises more than the page has
   wins the click and loses the visitor. */
const titleCase = (s) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());

function title(p, c) {
  const [L, noun] = label(p.food);
  const TN = titleCase(noun);
  const n = fmt(p.n);
  /* The settled search name, then the full name; a raw abbreviation only when
     nothing else fits, since many are ambiguous ("BC" is Broward College here
     and Boston College to most readers). */
  const plain = c.n.replace(/[- ]Main Campus$/, "").replace(/^City Colleges of Chicago-/, "");
  const names = [...new Set([c.t, plain, c.t ? null : c.a].filter(Boolean))];
  const options = names.flatMap((who) => [
    `${n} ${TN} Near ${who} — Closest First`,
    `${n} ${TN} Near ${who} | Savor Scout`,
    `${n} ${TN} Near ${who}`,
  ]);
  const fallback = names.flatMap((who) => [`${L} Near ${who}: ${n} Within a Mile`, `${L} Near ${who}`]);
  return options.find((t) => t.length <= 60) || [...options, ...fallback].find((t) => t.length <= 65) || fallback[fallback.length - 1];
}

function desc(p, c) {
  const [, noun] = label(p.food);
  const who = c.d || c.n;
  const k = p.places.length + (p.far || []).length;
  const first = p.places[0];
  const closest = first ? ` Closest: ${first.n} (${first.mi < 0.1 ? "under 0.1" : first.mi} mi).` : "";
  const walk = p.w ? `, ${fmt(p.w)} within a ten-minute walk` : "";
  return [
    `${fmt(p.n)} ${noun} within a mile of ${who}${walk}.${closest} Addresses and distances for the closest ${k}.`,
    `${fmt(p.n)} ${noun} within a mile of ${who}${walk}.${closest}`,
    `${fmt(p.n)} ${noun} within a mile of ${who}${walk}. Addresses and distances for the closest ${k}.`,
    `${fmt(p.n)} ${noun} within a mile of ${who}, the closest ${k} with addresses and walking distance.`,
  ].find((d) => d.length <= 160) || `${fmt(p.n)} ${noun} within a mile of ${who}.`;
}

/* ---- what the page knows that no other page does ------------------------ */

function milesBetween(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const NAME_COUNT = CAMPUSES.reduce((m, c) => m.set(c.n, (m.get(c.n) || 0) + 1), new Map());

/* The same food near the closest other campuses: a neighbour's page, not
   the same twelve cards on every page of a food. */
function nearestSameFood(p, c, k = 6) {
  return PAGES.filter((o) => o.food === p.food && o.campus !== p.campus)
    .map((o) => ({ o, oc: CAMPUS.get(o.campus) }))
    .map((x) => ({ ...x, d: Math.round(milesBetween(c, x.oc) * 10) / 10 }))
    .sort((a, b) => a.d - b.d).slice(0, k);
}

/* The closest list, described from its own rows: how close, how many
   independent, which chains, and what the places call themselves. */
function listFacts(p, noun) {
  const xs = p.places;
  if (!xs.length) return "";
  const q = xs.filter((x) => x.mi <= 0.25).length;
  const local = xs.filter((x) => !x.chain).length;
  const chains = [...new Set(xs.filter((x) => x.chain).map((x) => x.n))];
  const tags = Object.entries(xs.reduce((m, x) => { if (x.c) m[x.c] = (m[x.c] || 0) + 1; return m; }, {}))
    .sort((a, b) => b[1] - a[1]);
  const out = [];
  out.push(`The closest is ${xs[0].n}, ${xs[0].mi < 0.1 ? "under 0.1 miles" : `${xs[0].mi} ${xs[0].mi === 1 ? "mile" : "miles"}`} from campus` +
    `${xs.length > 1 ? `; the farthest of these ${xs.length} is ${xs[xs.length - 1].mi} ${xs[xs.length - 1].mi === 1 ? "mile" : "miles"} away` : ""}.` +
    `${q ? ` ${q === xs.length ? "All of them are" : `${q} ${q === 1 ? "is" : "are"}`} within a quarter mile, about a five-minute walk.` : ""}`);
  out.push(local === xs.length ? `None of the ${xs.length} is a chain.`
    : local === 0 ? `All ${xs.length} are chains: ${listSentence(chains)}.`
    : `${local} of the ${xs.length} are independent; the ${chains.length === 1 ? "chain is" : "chains are"} ${listSentence(chains)}.`);
  const tagText = (t) => (/^(Tex-Mex|Cajun|Latin|Pan-Asian|Middle Eastern|Southern|Hawaiian|[A-Z][a-z]+(an|ese|ish|ian|ic|ch|ai|ani|ali))\b/.test(t) ? t : t.toLowerCase());
  if (tags.length > 1) out.push(`The listings describe themselves as ${listSentence(tags.slice(0, 4).map(([t, n]) => `${tagText(t)} (${n})`))}.`);
  return out.join(" ");
}

/* ---- the page ----------------------------------------------------------- */

function build(p, { ORIGIN, HOME, HUB, STATES, breadcrumb, crumbHtml, sceneFor, sourceNote }) {
  const c = CAMPUS.get(p.campus);
  const dish = DISH.get(p.food);
  const [L, noun] = label(p.food);
  const short = shortOf(c);
  const url = `${ORIGIN}${urlPath(p)}`;
  const place = `${c.c}, ${c.r}`;
  const campusLive = !isParked(`/campus/${c.s}`);
  const app = `/#near=${encodeURIComponent(place)}&craving=${encodeURIComponent(inSentence(dish.n))}`;   // a fragment, not a new URL (see page.js)
  const trail = [HOME, HUB,
    { name: STATES[c.r] || c.r, url: `${ORIGIN}/campus/${c.r.toLowerCase()}` },
    { name: short, url: `${ORIGIN}/campus/${c.s}` },
    { name: L, url }];

  const far = p.far || [];
  const all = [...p.places, ...far];
  const row = (x) => `<li><a href="${mapsLink(x)}" rel="nofollow noopener" target="_blank"><strong>${esc(x.n)}</strong></a>` +
    `${x.c ? ` <span class="pill pill--sm pill--plain">${esc(x.c)}</span>` : ""} · ${x.mi < 0.1 ? "under 0.1 miles" : `${x.mi} ${x.mi === 1 ? "mile" : "miles"}`}` +
    `<br><span class="addr">${esc([x.st, x.loc].filter(Boolean).join(", "))}</span></li>`;
  const siblings = PAGES.filter((o) => o.campus === p.campus && o.food !== p.food).sort((a, b) => b.n - a.n);
  const sameFood = nearestSameFood(p, c);

  /* Where this food sits in the campus's whole food scene, when both are
     counted over the same mile. */
  const sc = sceneFor ? sceneFor(`campus/${c.s}`) : null;
  const sameMile = sc && sc.r === 1 && sc.n >= p.n;
  /* The type's rank among everything listed there, only where the scene
     counted this food the same way (same total), so the two never disagree. */
  const typeRank = sc ? sc.top.findIndex((t) => t[1] === p.food && t[2] === p.n) : -1;
  const Noun = noun[0].toUpperCase() + noun.slice(1);
  const scene = sameMile
    ? `${Noun} make up ${Math.round((p.n / sc.n) * 100)}% of the ${fmt(sc.n)} places to eat within a mile of ${short}` +
      `${typeRank >= 0 ? `, the ${typeRank === 0 ? "most common" : `${ord(typeRank + 1)} most common`} type of food listed there` : ""}.`
    : "";
  const walkShare = p.n ? Math.round((p.w / p.n) * 100) : 0;
  const lede = `Open map listings put ${fmt(p.n)} ${noun} within a mile of ${c.n}` +
    `${p.w ? `, ${fmt(p.w)} of them (${walkShare}%) within a ten-minute walk` : ", none of them within a ten-minute walk"}` +
    `${p.n3 > p.n ? `, and ${fmt(p.n3)} within 3 miles` : ""}.`;

  const chains = [...new Set(p.places.filter((x) => x.chain).map((x) => x.n))];
  const walkPart = !p.w ? ", none of them inside a ten-minute walk"
    : p.w === p.n ? (p.n === 1 ? ", inside a ten-minute walk" : p.n === 2 ? ", both inside a ten-minute walk" : ", all of them inside a ten-minute walk")
    : `: ${fmt(p.w)} inside a ten-minute walk and ${fmt(p.n - p.w)} a little farther`;
  const indiePart = p.loc === 100 ? "None of them is a chain." : p.loc === 0 ? "All of them are chains." : `About ${p.loc}% are independent rather than chains.`;
  const qa = [
    /* Worded apart from the lede above, which a reader has just seen. */
    [`How many ${noun} are near ${short}?`,
      `${fmt(p.n)} within a mile of campus${walkPart}` +
      `${p.n3 > p.n ? `. Widen the circle to three miles and the count is ${fmt(p.n3)}` : ""}. ${indiePart}`],
    [`Which ${noun} are closest to ${short}?`,
      `${listSentence(p.places.slice(0, 5).map((x) => `${x.n} (${x.mi < 0.1 ? "under 0.1" : x.mi} mi)`))}.`],
    ...(p.st.length ? [[`Where are most ${noun} near ${short}?`,
      `${listSentence(p.st.map(([s, n], i) => (i ? `${s} ${fmt(n)}` : `${s} has ${fmt(n)} of the ${fmt(p.n)} within a mile`)))}.`]] : []),
    [`Are the ${noun} near ${short} mostly chains?`,
      `${p.loc >= 50 ? "No" : "Yes"}: about ${p.loc}% of the ${fmt(p.n)} within a mile are independent.` +
      `${chains.length ? ` Chains among the closest ${p.places.length}: ${listSentence(chains)}.` : ` None of the closest ${p.places.length} is a chain.`}`],
  ];

  const body = `      ${crumbHtml(trail)}
      <h1>${esc(sentenceLabel(p.food))} near ${esc(c.n)}${c.a && c.a !== c.n && /^[A-Z&]{2,6}$/.test(c.a) ? ` (${esc(c.a)})` : ""}${NAME_COUNT.get(c.n) > 1 ? ` in ${esc(c.c)}, ${esc(c.r)}` : ""}</h1>
      <p><a class="cta" href="${app}">Find ${esc(inSentence(dish.n))} near ${esc(short)} &rarr;</a></p>
      <div class="stats">
        <div class="stat"><b>${fmt(p.n)}</b><span>${esc(noun)} within 1 mile</span></div>
        <div class="stat"><b>${fmt(p.w)}</b><span>within a ten-minute walk</span></div>
        <div class="stat"><b>${p.loc}%</b><span>independent, not chains</span></div>
      </div>
      <p class="lede">
        ${esc(lede)}
        ${p.st.length ? `The busiest ${p.st.length === 1 ? "street is" : "streets are"} ${listSentence(p.st.map(([s, n]) => `${esc(s)} (${n})`))}.` : ""}
        ${esc(scene)}
      </p>

      <h2>The closest ${esc(noun)} to ${esc(short)}</h2>
      <p>${esc(listFacts(p, noun))}</p>
      <ul class="spots">
        ${p.places.map(row).join("\n        ")}
      </ul>${far.length ? `
      <h3>Farther out <span class="band">· one to three miles, a short drive or bus ride (${far.length})</span></h3>
      <p>${p.places.length === 1 ? "Only one is" : `Only ${p.places.length} are`} within a mile, so the next ${far.length === 1 ? "closest follows" : `${far.length} closest follow`}, out to three miles.</p>
      <ul class="spots">
        ${far.map(row).join("\n        ")}
      </ul>` : ""}
      ${whereHtml(c, all, { from: "campus", label: "Campus", streets: p.st, chains: false,
        title: `Map of the ${all.length} ${noun} closest to ${c.n}` })}
      ${sourceNote(dataMonth(DATA.source))}
      <p>What to order, and how to tell a good one: the <a href="/food/${p.food}">${esc(inSentence(dish.n))} guide</a>.</p>

      <h2>Questions about ${esc(noun)} near ${esc(short)}</h2>
      <dl class="faq">
        ${qa.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join("\n        ")}
      </dl>
${sameFood.length ? `
      <h2>${esc(sentenceLabel(p.food))} near other campuses close by</h2>
      <p>The nearest campuses with their own ${esc(noun)} page, and how many each has within a mile (${esc(short)}: ${fmt(p.n)}).</p>
      <ul class="cards">
        ${sameFood.map(({ o, oc, d }) => `<li class="card"><a href="${urlPath(o)}">${esc(L)} near ${esc(shortOf(oc))}</a>` +
          `<span class="meta">${fmt(o.n)} within a mile · ${d} ${d === 1 ? "mile" : "miles"} away · ${esc(oc.c)}, ${esc(oc.r)}</span></li>`).join("\n        ")}
      </ul>` : ""}
      <h2>More near ${esc(short)}</h2>
      <p class="pills">
        ${campusLive ? `<a class="pill" href="/campus/${c.s}">All food near ${esc(short)}</a>` : ""}
        ${siblings.map((o) => `<a class="pill" href="${urlPath(o)}">${esc(label(o.food)[0])} near ${esc(short)} <span class="ct">${fmt(o.n)}</span></a>`).join("\n        ")}
      </p>
      <hr>
      <p>${campusLive ? `<a href="/campus/${c.s}">${esc(c.n)}</a> &middot; ` : ""}<a href="/food/${p.food}">${esc(dish.n)} guide</a> &middot;
         <a href="/campus/">All campuses</a></p>`;

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage", name: title(p, c), description: desc(p, c), url,
        about: { "@type": "CollegeOrUniversity", name: c.n,
          address: { "@type": "PostalAddress", addressLocality: c.c, addressRegion: c.r, addressCountry: "US" } },
        mainEntity: {
          "@type": "ItemList", name: `${L} near ${c.n}`, numberOfItems: all.length,
          itemListElement: all.map((x, i) => ({
            "@type": "ListItem", position: i + 1,
            item: { "@type": p.food === "coffee" ? "CafeOrCoffeeShop" : p.food === "bakery" ? "Bakery" : "Restaurant",
              name: x.n,
              address: { "@type": "PostalAddress", streetAddress: x.st, ...(x.loc ? { addressLocality: x.loc } : {}),
                ...(x.reg ? { addressRegion: x.reg } : {}), ...(x.zip ? { postalCode: x.zip } : {}), addressCountry: "US" },
              geo: { "@type": "GeoCoordinates", latitude: x.lat, longitude: x.lng } },
          })),
        },
        isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` },
        breadcrumb: breadcrumb(trail),
      },
      { "@type": "FAQPage", mainEntity: qa.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  };
  return { url, title: title(p, c), desc: desc(p, c), body, ld: JSON.stringify(ld) };
}

/* ---- the links in ------------------------------------------------------- */

/* On a campus page: every cuisine page that campus has. */
function campusLinksHtml(c) {
  const mine = PAGES.filter((p) => p.campus === c.s);
  if (!mine.length) return "";
  const short = shortOf(c);
  return `
      <h2>Food guides for ${esc(short)}</h2>
      <p class="pills">
        ${mine.map((p) => `<a class="pill" href="${urlPath(p)}">${esc(label(p.food)[0])} near ${esc(short)} <span class="ct">${fmt(p.n)}</span></a>`).join("\n        ")}
      </p>`;
}

/* On a state hub, after each campus: its cuisine pages as plain links. This
   puts every one of them two clicks from the campus hub instead of three, and
   gives each a link from a page Google crawls often. */
function campusInlineLinks(c) {
  return PAGES.filter((p) => p.campus === c.s)
    .map((p) => `<a href="${urlPath(p)}">${esc(inSentence(sentenceLabel(p.food)))}</a>`).join(", ");
}

/* On a food guide: every campus with a page for that food. */
/* Capped: a guide is read by people, and 300 cards is not a section. Every
   page is also linked from its own campus page and its sibling pages, so the
   cap costs no page its way in. */
function guideLinksHtml(food) {
  const mine = PAGES.filter((p) => p.food === food).sort((a, b) => b.n - a.n).slice(0, 48);
  if (!mine.length) return "";
  const [L] = label(food);
  return `
      <h2>${esc(/^[A-Z]+$/.test(L) ? L : L[0] + L.slice(1).toLowerCase())} near campus</h2>
      <ul class="cards">
        ${mine.map((p) => { const c = CAMPUS.get(p.campus); return `<li class="card"><a href="${urlPath(p)}">${esc(L)} near ${esc(shortOf(c))}</a>` +
          `<span class="meta">${fmt(p.n)} within a mile · ${esc(c.c)}, ${esc(c.r)}</span></li>`; }).join("\n        ")}
      </ul>`;
}

module.exports = { PAGES, build, campusLinksHtml, campusInlineLinks, guideLinksHtml, urlPath, label,
  inSentence, sentenceLabel, shortOf, titleName, mapsLink, CAMPUS, DISH, NAME_COUNT, DATA, milesBetween };
