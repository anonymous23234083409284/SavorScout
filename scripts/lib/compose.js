/* Puts a place page together from its archetype (lib/archetypes.js for venues,
 * lib/campus-archetypes.js for campuses): the visitor's question with one pick
 * and a filled-in button above the fold, then the sections that archetype has,
 * in its own order, then its own questions, what backs the list up, and the
 * pages near this one.
 */
const path = require("path");
const { esc, ORIGIN, breadcrumb, fitTitle, isParked } = require("./page");
const R = require("./around");
const M = require("./modules");
const ASK = require("./longtail");
const COPY = require("./copy");

/* The food and diet guides a cuisine tag may link to. */
const GUIDES = new Set([
  ...["dishes", "dishes-more", "dishes-cuisines", "dishes-formats", "dishes-formats-2"].flatMap((f) => require(path.join("..", "data", f)).map((d) => `/food/${d.s}`)),
  ...["diets", "diets-more"].flatMap((f) => require(path.join("..", "data", f)).map((d) => `/diet/${d.s}`)),
].filter((href) => !isParked(href)));

/* ---- names in running text -------------------------------------------------- */
/* Which names take an article: "the Georgia Aquarium", but "Fenway Park". */
const THE = {
  museum: /Museum|Institute of|Collection|Galler(y|ies)|Smithsonian|Getty Center|Library|Center/, zoo: /^(?!Zoo).*(Zoo|Zoological Park)$/, aquarium: /Aquarium/,
  garden: /Garden$|Arboretum|Conservatory/, convention: /Center|Centre|Hall|Complex/, fairground: /Fairgrounds$|(Expo|Exposition|Event|Events|Fair) Center/,
  cruiseport: /Terminal|^Port of|Cruise Port/, concert: /Theat(er|re)|Ballroom|Bowl$|Center|Palladium|Forum/, theater: /Theat(er|re)|Center|Centre|Auditorium|Opera House|Pavilion|Concert Hall/,
  amph: /Bowl$|Center|Pavilion/, station: /Transportation Center|Transit Center|Intermodal/, ferry: /Terminal|Landing|Dock/, bus: /Center|Terminal|Station/,
  court: /Courthouse|Court$|Center|Building|Courts/, pass: /./, capitol: /Capitol|State ?[Hh]ouse/, border: /Port of Entry|Bridge|Tunnel|Crossing/, marina: /Seaport|Center|Basin/,
  trail: /Trailhead|Greenbelt|Incline|Lookout/, board: /Boardwalk|Pier/, youth: /Complex|Center|Campus/, ev: /./, hospital: /^(University|Hospital)\b.*\b(Hospital|Center|Medicine|Pennsylvania)/,
  attraction: /Monument|Building|Bridge$|Needle|Quarter|Gateway Arch|River Walk|Observatory|Capitol|White House|Memorial$|Stockyards|Liberty Bell|Walk of Fame/,
};
const cutThe = (s) => s.replace(/^The /, "");
function say(name, k) {
  if (/^The /.test(name)) return `the ${name.slice(4)}`;
  if (!/[a-z]{3}/.test(name) || /^\S+['’]s\b/.test(name) || /,/.test(name)) return name;
  return THE[k] && THE[k].test(name) ? `the ${name}` : name;
}
/* What the page calls the place once its name has been said, where the
   archetype's own word would be wrong for this one. */
const LAST = new Set(["park", "market", "marketplace", "square", "beach", "pier", "monument", "memorial", "wharf", "boardwalk", "plaza", "falls", "canyon", "lake",
  "forest", "island", "bridge", "garden", "gardens", "museum", "village", "seashore", "lakeshore", "preserve", "battlefield", "dam", "caverns", "caves", "tower",
  "lighthouse", "arch", "harbor", "landing", "fountain", "cathedral", "capitol", "observatory", "building", "hall", "palace", "center"]);
function nounFor(v, spec) {
  const n = v.n, last = n.trim().split(/\s+/).pop().toLowerCase().replace(/[^a-z]/g, "");
  if (v.k === "attraction") return LAST.has(last) ? `the ${last}` : "the site";
  if (v.k === "natpark") return /Visitor Center/.test([n, ...(v.aka || [])].join(" ")) ? "the visitor center" : LAST.has(last) && last !== "park" ? `the ${last}` : "the park entrance";
  if (v.k === "board") return /Boardwalk/.test(n) ? "the boardwalk" : /Pier/.test(n) ? "the pier" : "the beach";
  if (v.k === "marina") return /Harbor/.test(n) && !/Marina/.test(n) ? "the harbor" : /Seaport/.test(n) ? "the seaport" : "the marina";
  if (v.k === "border") return /Bridge/.test(n) ? "the bridge" : /Tunnel/.test(n) ? "the tunnel" : "the crossing";
  if (v.k === "theater") return /Hall$/.test(n) ? "the hall" : "the theater";
  if (v.k === "hospital" && /Clinic|Medical Center/.test(n)) return "the medical center";
  if (v.k === "casino" && /Casino/.test(n)) return "the casino";
  return spec.noun;
}

/* Food past a gate: the stands of a stadium or a zoo take a ticket. Such a place stays on the list, marked, but is never the
   pick or an answer. (What is inside an airport never gets on the list: see aroundFor() in lib/around.js.) */
const TICKET = new Set(["stadium", "college", "ballpark", "minorballpark", "springtraining", "soccer", "arena", "collegearena", "hockeyarena", "racetrack",
  "horse", "amph", "concert", "theater", "themepark", "zoo", "aquarium", "garden", "fairground"]);
function markInside(v, list) {
  if (!TICKET.has(v.k)) return;
  for (const p of list) if (p.we === 0 || (p.we === null && p.w === 0)) { p.shy = true; p.inside = "on the grounds"; }
}

/* ---- a page's own facts ------------------------------------------------------- */
/* Where December is the busy season: Hawaii, south Florida, the low desert; and a ski hill anywhere. Elsewhere it is the quiet one. */
/* "in Harlem", "in the French Quarter", "on the National Mall", "at Fisherman's Wharf"; nothing where the name says it already. */
const whereIn = (name, area) => {
  const a = String(area || "").replace(/^The /, "");
  if (!a || name.toLowerCase().includes(a.toLowerCase())) return "";
  const on = /Side$|^(?:National Mall|International Drive|Embarcadero|Atwells Avenue|Newport Harbor|College Hill|Las Vegas Strip)$/.test(a), at = /^(?:Seattle Center|Fisherman's Wharf|Walt Disney World Resort|Universal Orlando Resort)$/.test(a);
  return `${on ? "on" : at ? "at" : "in"} ${/^(?:Upper (?:West|East) Side|National Mall|Embarcadero|French Quarter|Old Fourth Ward|Loop|Las Vegas Strip)$|District$/.test(a) ? "the " : ""}${a}`;
};
const WINTER_BUSY = (o) => o.st === "HI" || (o.st === "FL" && o.lat < 28.7) || (o.st === "AZ" && o.lat < 34.6) || (o.st === "CA" && o.lng > -117 && o.lat < 37);
function base(key, spec, o) {
  const A = R.aroundFor(key);
  if (!A) return null;
  if (o.v) markInside(o.v, A.list);
  const x = { slug: key, A, L: A.list, car: A.car, base: A.base, guides: GUIDES, linked: new Set(), used: new Set(), grounds: spec.grounds, label: spec.label, season: spec.season ? (spec.season === "busy" || WINTER_BUSY(o) ? "busy" : "quiet") : "", ...o };
  /* At a charger the walk is what counts, whatever else is a drive away. */
  if (spec.foot) {
    x.car = false;
    x.L = A.list.map((p) => ({ ...p, min: p.w })).sort((a, b) => (a.w === null ? 99 : a.w) - (b.w === null ? 99 : b.w) || a.mi - b.mi);
  }
  return x;
}
const SHORT_REF = 27;
function venueX(v, spec, { states }) {
  const air = v.k === "airport";
  const own = (v.short && v.short[0]) || v.n;
  const bare = v.k === "hotel" ? v.n.replace(/\s+Hotels\b.*$/, "") : v.k === "convention" && v.n.length <= 40 ? v.n : own;
  const noun = nounFor(v, spec);
  /* The main heading gives the full name, and in brackets what people call the place where the name does not hold those words already: "Children's Hospital of Philadelphia (CHOP)". */
  const words = (s) => s.toLowerCase().replace(/^the /, "").split(/[^a-z0-9]+/).filter(Boolean), within = (a, b) => words(a).every((w) => words(b).includes(w));
  const plain = !["airport", "hotel", "exit", "ev", "wed"].includes(v.k), fullest = own !== v.n && within(v.n, own) ? own : v.n;
  const nick = !plain ? "" : (v.ab || (within(own, fullest) ? "" : own)).replace(/^The /, "the ").replace(/ \((.*)\)$/, ", $1");
  const who = v.k === "hotel" && /^Magnificent/.test(bare) ? `the ${bare}` : say(bare, v.k);
  const city = own.replace(/ (International )?Airport$/, "");
  const short = air ? (city === v.code ? v.code : `${city} (${v.code})`) : bare;
  const ref = air ? (v.code || own) : v.k === "exit" ? `Exit ${v.no}` : v.k === "ev" || v.k === "wed" ? v.c : who.length <= SHORT_REF ? who : noun;
  return base(`near/${v.s}`, spec, {
    v, lat: v.lat, lng: v.lng, town: v.c, st: v.r, stName: states[v.r] || v.r, teams: v.teams, area: whereIn(bare, v.area),
    name: v.k === "hotel" ? who : bare, who: air ? short : who, short, ref, noun, nick, whole: plain ? `${say(fullest, v.k)}${nick && fullest.length + nick.length <= 72 ? ` (${nick})` : ""}` : "",
    near: v.k === "ev" || v.k === "wed" ? `${v.c}, ${v.r}` : `${air ? `${short} airport` : cutThe(bare)}, ${v.c}, ${v.r}`,
  });
}

/* A campus. `full` is the name its heading uses: the whole name, the letters people search by, and the town when two
   schools share the name. */
function campusX(c, spec, { states, shared }, key = `campus/${c.s}`) {
  const plain = c.n.replace(/-Main Campus$/, "");
  const abbr = c.ab || (c.a && c.a !== c.n && /^[A-Z&]{2,6}$/.test(c.a) ? c.a : "");
  const short = c.a || plain;
  const who = /^University of /.test(short) ? `the ${short}` : short.replace(/^The /, "the ");
  return base(key, spec, {
    c, lat: c.lat, lng: c.lng, town: c.c, st: c.r, stName: states[c.r] || c.r, name: plain, who, short, abbr, noun: spec.noun, term: true,
    full: `${plain.replace(/^University of /, "the $&").replace(/^The /, "the ")}${abbr ? ` (${abbr})` : ""}${shared ? ` in ${c.c}, ${c.r}` : ""}`,
    ref: who.length <= SHORT_REF ? who : "campus", near: `${short}, ${c.c}, ${c.r}`,
  });
}

/* A page with almost nothing confirmed around it: what is known, and where to look instead. Kept out of search
   (data/noindex.json), but its address keeps working. `cards` are the nearest pages that do have a list. */
function bareHtml({ name, who, town, st, lat, lng, cards, foot }) {
  return `
      <h1>${esc(`Food near ${name}`)}</h1>
      <p class="lede">We only list places we can confirm are open, and within a reasonable distance of ${esc(who)} there are almost none. Bring food with you, or ask here:</p>
      <div class="ss-pick">
        <p class="ss-pick__q">Say what you want and we will look right now.</p>
        <p class="ss-pick__go"><a class="ss-btn" href="/#near=${encodeURIComponent(`${name}, ${town}, ${st}`)}&amp;ll=${lat}%2C${lng}">Look near ${esc(town)}</a></p>
      </div>
      <h2>Closest places we do cover</h2>
      <ul class="cards">
        ${cards.join("\n        ")}
      </ul>${foot}`;
}

/* ---- the page ------------------------------------------------------------------ */
/* `links` is the closing section ("Nearby"), written by the generator, which
   knows the other pages. `one`: a page for a single food, which has its own headings;
   every other page also gets what people search for and its own places can answer
   (lib/longtail.js), under headings that say so. A page with words written for it
   alone (data/page-copy.json) opens with them, once they are switched on. */
function compose(x, spec, { format, links = "", facts = "", one = false } = {}) {
  const own = COPY.forPage(x), pick = M.pickHtml(x, spec.pick, own && own.pick) + (own ? own.where : "");
  const parts = [], strip = typeof spec.strip === "function" ? spec.strip(x) : spec.strip;
  let body = M.plan(x, spec, format).map(([m, o]) => [m, (typeof o === "function" ? o(x) : o) || {}]);
  if (!one) body = ASK.arrange(x, spec, body, strip);
  for (const [m, opt] of [...(strip ? [["strip", strip]] : []), ...body]) {
    /* A short list writes its own opening line from what it found; everywhere else the line is settled here. */
    const html = M.MODS[m](x, m !== "short" && typeof opt.intro === "function" ? { ...opt, intro: opt.intro(x) } : opt);
    parts.push(one ? html : ASK.dress(x, m, opt, html));
  }
  const qs = COPY.questions(x, own, one ? spec.faq : ASK.questions(x, spec.faq)), faq = M.faqHtml(x, { h: spec.faqH, qs, most: (one ? 6 : 8) + (own && !own.instead ? 1 : 0) });
  /* The questions come up right after the strip on the pages whose format is
     questions first, otherwise after the lists. */
  if (format === "questions") parts.splice(1, 0, faq.html); else parts.push(faq.html);
  parts.push(M.evidence(x), facts, links);
  const list = R.listLd((x.shown || M.shownOf(x)).slice(0, 30), `${x.city ? "Restaurants in" : "Restaurants near"} ${x.city ? x.place : x.name}`);
  return { h1: one ? spec.h1(x) : ASK.heading(x, spec.h1(x)), lede: own ? own.lede : spec.lede(x), pick, sections: parts.filter(Boolean).join("\n"), faq: faq.ld, list };
}

/* "Restaurants & Bars Near Kia Center, Orlando: Open Late", the fullest that fits; after compose(), which settles what the page answers. */
function titleFor(x, spec, names) {
  if (spec.title) return fitTitle([`${spec.title(x)}: ${spec.hook[0]}`, `${spec.title(x)}: ${spec.hook[1] || spec.hook[0]}`, spec.title(x)]);
  const v = x.v, lead = (w) => `Restaurants Near ${w}`;
  if (v && v.k === "exit") return fitTitle([`${v.n} Food in ${v.c}, ${v.r}: ${spec.hook[0]}`, `${v.n} Food (${v.c}, ${v.r}): ${spec.hook[1]}`, `${v.n} Food: ${spec.hook[0]}`]);
  if (v && v.k === "ev") return fitTitle([...spec.hook.slice(1), "On Foot"].map((h) => `Food Near the ${v.c}, ${v.r} Tesla Supercharger: ${h}`).concat(`Food Near the ${v.c}, ${v.r} Tesla Supercharger`));
  return ASK.titleOf(x, names);
}

/* The description: how much is close, then what this page does with it, in 160 characters. */
function descFor(x, who, d) {
  const own = ASK.descOf(x, who);
  if (own) return own;
  const { near } = require("./archetypes");
  const { a, b, s, l, w } = near(x), f = (n) => n.toLocaleString("en-US");
  const brief = a ? `${f(a)} open ${a === 1 ? "place" : "places"} within a ${s}-minute ${w} of ${who}${b > a ? `, ${f(b)} within ${l}` : ""}.` : b ? `${f(b)} open ${b === 1 ? "place" : "places"} within a ${l}-minute ${w} of ${who}.` : "";
  const long = require("./archetypes").Cnt(x, who);
  const tries = b ? [`${long} ${d}`, `${brief} ${d}`, `${f(b)} open within a ${l}-minute ${w} of ${who}. ${d}`, long]
    : [`Few places around ${who} are confirmed open, so here is each one, with its distance. ${d}`, `Few places around ${who} are confirmed open. ${d}`, `The few places confirmed open around ${who}, each with its distance.`];
  return tries.find((t) => t.length <= 160) || long;
}

/* The page's structured data: what it is about, the places it lists, and its
   questions, each only as the page shows them. */
function ldFor({ title, desc, url, about, list, faq, trail }) {
  const page = {
    "@type": "WebPage", name: title, description: desc, url, ...(about ? { about } : {}), ...(list ? { mainEntity: list } : {}),
    isPartOf: { "@type": "WebSite", name: "Savor Scout", url: `${ORIGIN}/` }, breadcrumb: breadcrumb(trail),
  };
  return JSON.stringify(faq ? { "@context": "https://schema.org", "@graph": [page, faq] } : { "@context": "https://schema.org", ...page });
}

module.exports = { TICKET, GUIDES, say, cutThe, base, venueX, campusX, bareHtml, compose, titleFor, descFor, ldFor, esc };
