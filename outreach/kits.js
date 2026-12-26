/* Restaurant kits: something to share on its website (a badge) and something
 * to share on social media (an image, in post and story sizes), free, for an
 * independent restaurant that a Savor Scout page shows as the closest of its
 * kind to a campus. (A window sign with a QR code was dropped on Dec 25: "Stick
 * with only the badge and the social media sharable thing.")
 *
 * WHY (the owner, Dec 25, 2026): search will come back over time; meanwhile,
 * run several passive growth loops at once and keep what works. The first is
 * Yelp-style badges: "pick like 3 or so restaurants from every page, and send
 * them emails with a badge and a social media brag sheet, and play to their
 * pride." A restaurant that puts the badge on its site or the image on
 * Instagram shows Savor Scout to its own customers, for good, at no cost; the
 * badge is also a link back to the page that lists it.
 *
 * WHAT A KIT SAYS: only what the site's own data shows, and only things a page
 * already says: "the closest pizza to Lipscomb University" means the closest
 * place on Savor Scout's pizza list for that campus (straight-line distance
 * from the campus point, Overture Maps open data). Never "best", ratings,
 * prices or hours. Chains get no kits.
 *
 * PRIDE, HONESTLY (the owner, Dec 25: "play to their emotions of pride and
 * honor", "not read like scam"): the size of the fact, in the page's own
 * numbers. "There are 62 coffee shops within a mile of DePaul University, and
 * Broadway Cafe is the closest one to campus." Ranks are exact or not said:
 * the closest; the 2nd- or 3rd-closest; one of the 5, 10, 25 or 50 closest
 * (the worse place on a tie, and only in the closer half of the page's
 * count), counted on the campus rows (rankIn). No "best", "award",
 * "congratulations" or "selected": restaurants get those scam emails every
 * week, there is no ratings data behind them, and an owner knows their own
 * ratings. outreach/kits-audit.js checks every email against its page.
 *
 *   node outreach/kits.js pick          choose the kits -> scripts/data/kits.json (no addresses)
 *   node outreach/kits.js stats         kits by fact and campus size; how many emailed
 *   node outreach/kits.js next [N]      the next N kits not yet emailed, each with its address
 *   node outreach/kits.js email <id>    one kit's email: subject, text and HTML
 *   node outreach/kits-audit.js         every email against the built page it links to (after a build)
 *   node outreach/kits.js sent <id>     record a kit as emailed (after the send and the Gmail check)
 *
 * Addresses come from outreach/kit-contacts.local.jsonl (outreach/kit_contacts.py,
 * gitignored): the email each business published in Overture's places data.
 * The sender's mailing address for the email footer is in
 * outreach/kits.local.json ({"postal": "..."}), also gitignored; without it
 * `email` refuses, since a commercial email needs one.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const REPO = path.join(__dirname, "..");
const DATA = path.join(REPO, "scripts", "data");
const KITS_FILE = path.join(DATA, "kits.json");
const CONTACTS = path.join(__dirname, "kit-contacts.local.jsonl");
const LOCAL = path.join(__dirname, "kits.local.json");
const SENT = path.join(__dirname, "kits-sent.jsonl");
const ORIGIN = "https://www.savorscout.net";

/* How a kit names each food, as a place: "the closest pizza place to ...", "the closest deli to ...". */
const NOUN = {
  "asian-food": "Asian restaurant", pizza: "pizza place", "mexican-food": "Mexican restaurant",
  "italian-food": "Italian restaurant", "chinese-food": "Chinese restaurant", deli: "deli",
  coffee: "coffee shop", sandwiches: "sandwich shop", seafood: "seafood restaurant", burgers: "burger place",
  sushi: "sushi restaurant", bakery: "bakery", "ice-cream": "ice cream shop", "japanese-food": "Japanese restaurant",
  "korean-food": "Korean restaurant", "indian-food": "Indian restaurant", "thai-food": "Thai restaurant",
  "vietnamese-food": "Vietnamese restaurant", bbq: "barbecue spot", dessert: "dessert spot",
  "fried-chicken": "fried chicken spot", "halal-food": "halal spot", "mediterranean-food": "Mediterranean restaurant",
  breakfast: "breakfast spot",
};
/* In the order kits are emailed. "food" (the closest pizza, coffee ...) goes
   first: the most specific claim, and the least likely to be a campus-run
   spot. "any" = the closest place to eat of all, from the campus page. */
const FACTS = ["food", "any", "indie-food", "indie-any", "near"];
/* Campus dining is not an independent restaurant and gets no kit: the dining
   contractors, dining-hall words, and any place named after the campus itself. */
const DINING = /\b(food truck|truck|kiosk|vending|dining|cafeteria|food court|commons|student (union|center|centre)|canteen|refectory|avi fresh|aramark|sodexo|chartwells|bon app[eé]tit|compass group|thompson hospitality|metz culinary|parkhurst|fresh ideas|pioneer college caterers|taher|lancer hospitality|culinary school|culinary institute)\b/i;
function onCampus(name, c, short) {
  if (DINING.test(name)) return true;
  const n = ` ${name.toLowerCase().replace(/[^a-z0-9&]+/g, " ")} `;
  const plain = c.n.replace(/[- ]Main Campus$/, "");
  const initials = plain.split(/[\s-]+/).filter((w) => w && !SKIPW.has(w.toLowerCase())).map((w) => w[0]).join("");
  const aliases = String(c.a || "").split(/\s{2,}|\s*[\/;,|]\s*/).map((x) => x.trim()).filter((x) => x.length >= 3);
  return [plain, short, initials, ...aliases].some((x) => {
    const w = ` ${x.toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim()} `;
    return w.trim().length >= 3 && n.includes(w);
  });
}
const NEAR_MI = 0.25;          // "near": an independent within a 5-minute walk, the 2nd or 3rd on its page
const PER_PAGE = 3;
/* Online schools whose address in the campus data is an office, not a campus
   students walk out of: "a 2-minute walk from campus" would mislead the
   restaurant and anyone who sees its badge. No kits near them. */
const NOT_A_CAMPUS = new Set(["university-of-the-people", "western-governors-university", "university-of-massachusetts-global"]);

const slug = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 48).replace(/^-+|-+$/g, "") || "place";
const keyOf = (n, lat, lng) => `${n}|${Number(lat).toFixed(5)}|${Number(lng).toFixed(5)}`;
const today = () => new Date().toISOString().slice(0, 10);
const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

/* A campus's short name: the alias students use if there is one clean one
   (UCLA, NJIT), never the run-together IPEDS alias list. Same rule as
   shortOf() in scripts/lib/niche.js on the seo-overhaul branch. */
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
function campusNames(c) {
  const full = c.n.replace(/[- ]Main Campus$/, "");
  const t = String(c.t || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  const short = t || shortOf(c) || full;
  return { full, short, sign: signName(c, full, short) };
}

/* The name on a restaurant's badge, post and sign, read by people who may not
   know the campus's nickname: "Closest pizza place to Central" or "... to PU"
   says nothing. The full name when it fits (34 characters), else a short name
   that still stands on its own (UCLA, Virginia Tech, SUNY Oswego), else the
   full name, which the images shrink to fit. */
let CAMPUS_STEMS;
function signName(c, full, short) {
  if (!CAMPUS_STEMS) {
    CAMPUS_STEMS = new Map();
    for (const x of require("../scripts/lib/campuses").CAMPUSES) {
      const st = x.n.replace(/-[^-]+ Campus$/, "");
      CAMPUS_STEMS.set(st, (CAMPUS_STEMS.get(st) || 0) + 1);
    }
  }
  let f = full.replace(/^The /, "");
  const stem = f.replace(/-[^-]+ Campus$/, "");
  if (stem !== f && CAMPUS_STEMS.get(c.n.replace(/-[^-]+ Campus$/, "")) === 1) f = stem;   // "University of Oklahoma-Norman Campus"
  if (f.length > 34 && short.length >= 3 && (/\s/.test(short) || /^[A-Z][A-Za-z&-]*[A-Z][A-Za-z&-]*$/.test(short))) return short;
  /* "to the University of Wyoming", "near the College of William & Mary" */
  return /^The /.test(full) || /^(University|College|Community College|State University|Institute|School|Academy) of /.test(f) ? `the ${f}` : f;
}

/* The words a kit's page uses for what it counts, and where the restaurant
   ranks on it by distance. of: how many the page counts within r miles (the
   page's own number); pos: 1 + how many on it are closer. "near" kits are 2nd
   or 3rd by name ("the 2nd-closest place to eat"), else "one of the 5 (10,
   25, 50) closest". The plural is the page's own (scripts/lib/niche.js label). */
let nicheLabel;
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"));
function pageWords(k) {
  if (!nicheLabel) nicheLabel = require("../scripts/lib/niche").label;
  const plural = k.g ? nicheLabel(k.g)[1] : "places to eat";
  const one = k.g ? plural.replace(/ies$/, "y").replace(/s$/, "") : "place to eat";
  const radius = (k.r || 1) === 1 ? "a mile" : `${k.r} miles`;
  /* A near place's rank is said only when the rows give it exactly (pos), and
     only in the closer half of what the page counts: "the 2nd-closest" of 4 or
     more, "one of the 10 closest" of 20 or more. On a tie (hi > pos) the worse
     place is the one said. */
  let rank = null, rankNoun = null;
  if (k.f === "near" && k.pos) {
    const lo = k.pos, hi = k.hi || k.pos;
    const t = [3, 5, 10, 25, 50].find((x) => hi <= x);
    if (lo === hi && lo >= 2 && lo <= 3 && 2 * lo <= k.of) { rank = `the ${ord(lo)}-closest`; rankNoun = `${rank} ${one}`; }
    else if (t && 2 * t <= k.of) { rank = `one of the ${t} closest`; rankNoun = `${rank} ${plural}`; }
  }
  return { plural, one, radius, rank, rankNoun };
}

/* The headline a kit carries, from its fact. */
function headline(k, campusShort) {
  const noun = NOUN[k.g];
  switch (k.f) {
    case "any": return `Closest place to eat to ${campusShort}`;
    case "food": return `Closest ${noun} to ${campusShort}`;
    case "indie-any": return `Closest independent spot to ${campusShort}`;
    case "indie-food": return `Closest independent ${noun} to ${campusShort}`;
    default: {
      const W = pageWords(k);
      return W.rankNoun ? `${cap(W.rankNoun.replace(/^the /, ""))} to ${campusShort}` : `${milesText(k.mi)} from ${campusShort}`;
    }
  }
}
/* A distance exactly as the pages print it (scripts/lib/nearby.js distance(),
   scripts/lib/niche.js): "under 0.1 miles", "0.3 miles", "1 mile". mi is the
   shown value, already rounded to a tenth. */
const milesText = (mi) => (mi < 0.1 ? "Under 0.1 miles" : `${mi} ${mi === 1 ? "mile" : "miles"}`);
const walkMin = (mi) => Math.max(1, Math.round(mi * 20));   // 3 miles an hour, straight line

/* ---- pick ------------------------------------------------------------------ */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const mi = (m) => milesText(m).toLowerCase();                    // "0.1 miles", "under 0.1 miles"
/* "an 8-minute walk", "an 11-minute walk", "an 18-minute walk" */
const walk = (m) => { const n = walkMin(m); return `about ${/^(8|11|18)$/.test(String(n)) ? "an" : "a"} ${n}-minute walk`; };

/* What a kit's fact says, in the words its page, images and email all share
   (outreach/kit-files.js draws the images from them; email() and the page label use them).
   BY: campus slug -> campus; month: the data's release month, for the source line. */
function kitText(k, c, BY, month) {
  const names = campusNames(c), short = names.sign;
  /* mid-sentence: "near the University of Wyoming", "near the University of Texas at Austin" */
  const full = /^The /.test(names.full) ? names.full.replace(/^The /, "the ")
    : /^(University|College|Community College|State University|Institute|School|Academy) of /.test(names.full) ? `the ${names.full}` : names.full;
  const noun = NOUN[k.g];
  const head = headline(k, short);
  const closest = k.f !== "near";
  const W = pageWords(k);
  const what = {
    any: "the closest place to eat to campus",
    food: `the closest ${noun} to campus`,
    "indie-any": "the closest independent place to eat to campus",
    "indie-food": `the closest independent ${noun} to campus`,
    near: W.rankNoun ? `${W.rankNoun} to campus` : `${mi(k.mi)} from campus`,
  }[k.f];
  /* The page's own count makes the claim's size plain: "There are 62 coffee
     shops within a mile of DePaul University, and Broadway Cafe is the closest
     one to campus". Every number here is on the page the kit links to. */
  const count = `${(k.of || 0).toLocaleString("en-US")} ${W.plural} within ${W.radius} of ${full}`;
  const claim = { any: "the closest one", food: "the closest one", "indie-any": "the closest independent one",
    "indie-food": "the closest independent one", near: W.rank }[k.f];
  const only = (k.of || 0) <= 1;
  const away = `${mi(k.mi)} away, ${walk(k.mi)}`;
  /* fact: for the email ("our map"); lede: for the local kit page the images are drawn on */
  const [fact, lede0] = only
    ? Array(2).fill(`${k.n} is the only ${W.one} within ${W.radius} of ${full}: ${mi(k.mi)} from campus, ${walk(k.mi)}.`)
    : claim
      ? [`There are ${count}, and ${k.n} is ${claim} to campus: ${mi(k.mi)}, ${walk(k.mi)}.`,
         `Of the ${count}, ${k.n} is ${claim} to campus: ${away}.`]
      : [`On our map of the ${count}, ${k.n} is ${mi(k.mi)} from campus, ${walk(k.mi)}.`,
         `On Savor Scout's map of the ${count}, ${k.n} is ${mi(k.mi)} from campus, ${walk(k.mi)}.`];
  /* a near place with no rank says its distance in the headline; the line under it gives the walk */
  const ranked = closest || !!W.rankNoun;
  const dist = ranked ? `${cap(mi(k.mi))} from campus, ${walk(k.mi)}` : `${cap(walk(k.mi))} from campus`;
  const h1 = closest ? `${k.n} is the ${head.replace(/^Closest/, "closest")}`
    : W.rankNoun ? `${k.n} is ${W.rankNoun} to ${short}` : `${k.n} is ${mi(k.mi)} from ${short}`;
  const lede = `${lede0} Everything on this page is yours to use, free: no sign-up, no fee.`;
  const sub = ranked ? `${mi(k.mi)} from campus` : walk(k.mi).replace(/^about an? /, "");
  const also = (k.also || []).map(([f, g, cs, m2]) => {
    const c2 = BY.get(cs);
    const s2 = c2 ? campusNames(c2).sign : cs;
    return { any: `the closest place to eat to ${s2}`, food: `the closest ${NOUN[g]} to ${s2}`,
      "indie-any": `the closest independent place to eat to ${s2}`, "indie-food": `the closest independent ${NOUN[g]} to ${s2}` }[f];
  }).filter(Boolean);
  const thing = { any: "place to eat", food: noun, "indie-any": "independent place to eat", "indie-food": `independent ${noun}` }[k.f];
  const brag = only
    ? `We're the only ${W.one} within ${W.radius} of ${full}: ${mi(k.mi)} from campus, ${walk(k.mi)}. (Savor Scout's food map: savorscout.net)`
    : claim ? `Out of ${count}, we're ${claim} to campus: ${mi(k.mi)}, ${walk(k.mi)}. (Savor Scout's food map: savorscout.net)` : null;
  const caps = (closest ? [
    brag,
    `${cap(short)}, we're ${walk(k.mi)} away. The closest ${thing} to campus, on Savor Scout's food map.`,
    `Closest ${thing} to ${short}? That's us. Come by between classes. 📍 ${cap(mi(k.mi))} from campus, per savorscout.net`,
  ] : [
    brag,
    `${cap(short)}, we're ${walk(k.mi)} from campus. Come by between classes. 📍 (Savor Scout's food map: savorscout.net)`,
    `${cap(mi(k.mi))} from ${short}, ${walk(k.mi)}. Find us on Savor Scout's map of places to eat near campus: savorscout.net`,
  ]).filter(Boolean);
  return {
    h1, lede, head, sub, dist, also, caps, what, away, full, short, fact,
    ring: milesText(k.mi).replace(" miles", " mi").replace(" mile", " mi").replace("Under", "under"),
    src: `Savor Scout maps places to eat in and around US cities, metros, and communities, from Overture Maps open data (${month}). ` +
      `Distances are in a straight line from the campus point; walking times are those distances at 3 miles an hour. ` +
      `Something on this page wrong? Reply to our email and we'll fix it.`,
  };
}

/* Where a place ranks by distance among the places a page counts, counted on
   the campus rows: the 50 closest places of every kind, chains and every
   location included, one row per business (fetch-nearby-places.py). A
   campus x cuisine page's own list can't be used for this: it lists local
   places first and one location per name, so a chain closer than a listed
   place may be missing from it. Returns {pos, hi} (pos: 1 + how many are
   closer; hi: the worst place it could be on a tie) or null when the rows
   can't say: the place is beyond the 50, or the page counts Asian food,
   which is matched by type, not by the guide the rows carry. */
const samePin = (a, b) => Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;
function rankIn(rows, q, counts, listBefore = 0) {
  if (!counts) return null;
  const at = rows.findIndex((r) => samePin(r, q) && sameBiz(q, r));
  if (at < 0) return null;
  const before = rows.slice(0, at).filter(counts);
  const strictly = before.filter((r) => !samePin(r, q)).length;
  const tiedAfter = rows.slice(at + 1).filter((r) => counts(r) && samePin(r, q)).length;
  /* listBefore: how many the page's own list puts ahead of it (exact distances);
     a disagreement is a tie within a few feet, and the worse rank is the one claimed */
  return { pos: 1 + strictly, hi: Math.max(1 + before.length + tiedAfter, 1 + listBefore) };
}
/* The rank from a campus x cuisine page's own list, only when that list
   provably holds every place the page counts: as many places as the count,
   and none at a rounded 1.0 mile, where a place just past the mile could
   stand in for a dropped one. Exact distances order the list. */
function rankInFullList(rows, q, n) {
  if (rows.length !== n || rows.some((r) => r.mi >= 1.0)) return null;
  const i = rows.indexOf(q);
  if (i < 0) return null;
  const strictly = rows.slice(0, i).filter((r) => !samePin(r, q)).length;
  return { pos: 1 + strictly, hi: 1 + i + rows.slice(i + 1).filter((r) => samePin(r, q)).length };
}
/* A "closest" claim needs a clear winner: nothing it claims to beat at the same map pin. */
const sameBiz = (q, r) => q.n === r.n || q.n.startsWith(r.n);   // the campus rows drop store numbers
const pinTie = (q, pools, indie) => pools.some((pool) => pool.some((r) => r !== q && !sameBiz(q, r) && samePin(r, q) && (!indie || !r.chain)));

function pick() {
  const { CAMPUSES } = require("../scripts/lib/campuses");
  const NICHE = require("../scripts/lib/niche");
  const { isParked } = require("../scripts/lib/page");
  const CP = JSON.parse(fs.readFileSync(path.join(DATA, "campus-places.json"), "utf8")).pages;
  const CC = JSON.parse(fs.readFileSync(path.join(DATA, "campus-cuisine.json"), "utf8"));
  const contacts = readJsonl(CONTACTS);
  const reach = new Set(contacts.filter((r) => r.e).map((r) => r.k));
  /* Campus dining by its website or address (a college's .edu, a dining
     contractor's: kit_contacts.py marks it "d"), and a place whose address is
     also a same-name place's far away ("m": more than one location, or a
     namesake whose address it may be). Neither gets a kit. */
  const eduRun = new Set(contacts.filter((r) => r.d || /\.edu$/i.test((r.e || "").split("@")[1] || "")).map((r) => r.k));
  const multi = new Set(contacts.filter((r) => r.m).map((r) => r.k));
  if (!reach.size) throw new Error("no contacts: run python3 outreach/kit_contacts.py first");
  const BY = new Map(CAMPUSES.map((c) => [c.s, c]));

  const facts = new Map();   // place key -> {place, facts: [...]}
  const short = new Map(CAMPUSES.map((c) => [c.s, campusNames(c).short]));
  const dining = (c, q) => onCampus(q.n, c, short.get(c.s)) || eduRun.has(keyOf(q.n, q.lat, q.lng));
  const add = (c, place, fact) => {
    if (dining(c, place)) return false;
    const k = keyOf(place.n, place.lat, place.lng);
    if (!reach.has(k)) return false;
    if (multi.has(k)) return false;   // several locations, or a namesake far away: not who these kits are for
    if (!facts.has(k)) facts.set(k, { place, facts: [] });
    /* the distance as the page shows it (campus pages round to a tenth when printing) */
    facts.get(k).facts.push({ ...fact, mi: place.shown ?? fact.mi, c: c.s, sz: c.sz || 1 });
    return true;
  };

  /* Campus x cuisine pages: the closest place of that food (lists are complete
     at the top: fetch-nearby-places.py always lists the closest of all), or the
     closest independent when that one is a chain; then independents within a
     5-minute walk. */
  for (const p of NICHE.PAGES) {
    const c = BY.get(p.campus);
    if (!c || !NOUN[p.food] || NOT_A_CAMPUS.has(p.campus)) continue;
    const rows = p.places.filter((q) => q.mi <= 1.0).sort((a, b) => a.mi - b.mi);
    if (!rows.length) continue;
    const cp = (CP[p.campus] ? CP[p.campus].rows : []).map((r) => ({ n: r[0], lat: r[6], lng: r[7], g: r[9], chain: !!r[10] }));
    const counts = p.food === "asian-food" ? null : (r) => r.g === p.food;
    const kin = counts ? cp.filter(counts) : [];
    /* the page's count within a mile; a near place's rank, where the rows can tell it */
    const on = (q) => ({ of: p.n, r: 1, ...(rankIn(cp, q, counts, rows.indexOf(q)) || rankInFullList(rows, q, p.n) || {}) });
    let used = 0;
    /* "Closest" only when nothing closer is campus dining (which gets no kit). */
    const firstLocal = rows.findIndex((q) => !q.chain);
    const clear = !rows.slice(0, Math.max(firstLocal, 0) + 1).some((q) => dining(c, q));
    const tie = (q, indie) => pinTie(q, [rows, kin], indie);
    if (!clear) { /* no closest claim on this page */ }
    else if (firstLocal === 0) { if (!tie(rows[0], false)) used += add(c, rows[0], { f: "food", g: p.food, mi: rows[0].mi, u: `/campus/${p.campus}/${p.food}`, of: p.n, r: 1, pos: 1 }); }
    else if (firstLocal > 0) { if (!tie(rows[firstLocal], true)) used += add(c, rows[firstLocal], { f: "indie-food", g: p.food, mi: rows[firstLocal].mi, u: `/campus/${p.campus}/${p.food}`, of: p.n, r: 1 }); }
    for (const q of rows.slice(Math.max(firstLocal, 0) + 1)) {
      if (used >= PER_PAGE || q.mi > NEAR_MI) break;
      if (!q.chain) used += add(c, q, { f: "near", g: p.food, mi: q.mi, u: `/campus/${p.campus}/${p.food}`, ...on(q) });
    }
  }
  /* Campus pages: the closest place to eat of all (rows are every place within
     the page's radius, closest first), or the closest independent. */
  for (const [s, pg] of Object.entries(CP)) {
    const c = BY.get(s);
    if (!c || isParked(`/campus/${s}`) || !pg.rows.length || NOT_A_CAMPUS.has(s)) continue;
    const rows = pg.rows.map((r) => ({ n: r[0], label: r[1], st: r[2], loc: r[3], reg: r[4], zip: r[5], lat: r[6], lng: r[7], mi: r[8],
      shown: Math.round(r[8] * 10) / 10, chain: !!r[10] }));
    /* the page's count within its radius (1 to 4 miles), and the rank by distance */
    const on = (q) => ({ of: pg.n, r: pg.r, ...(rankIn(rows, q, () => true) || {}) });
    let used = 0;
    const firstLocal = rows.findIndex((q) => !q.chain);
    const clear = !rows.slice(0, Math.max(firstLocal, 0) + 1).some((q) => dining(c, q));
    const tie = (q, indie) => pinTie(q, [rows], indie);
    if (!clear) { /* no closest claim on this page */ }
    else if (firstLocal === 0) { if (!tie(rows[0], false)) used += add(c, rows[0], { f: "any", mi: rows[0].mi, u: `/campus/${s}`, of: pg.n, r: pg.r, pos: 1 }); }
    else if (firstLocal > 0 && rows[firstLocal].mi <= 1.0) { if (!tie(rows[firstLocal], true)) used += add(c, rows[firstLocal], { f: "indie-any", mi: rows[firstLocal].mi, u: `/campus/${s}`, of: pg.n, r: pg.r }); }
    for (const q of rows.slice(Math.max(firstLocal, 0) + 1)) {
      if (used >= PER_PAGE || q.mi > NEAR_MI) break;
      if (!q.chain) used += add(c, q, { f: "near", mi: q.mi, u: `/campus/${s}`, ...on(q) });
    }
  }

  /* One kit per restaurant: its strongest fact, the biggest campus on a tie. */
  const rank = (f) => [FACTS.indexOf(f.f), -f.sz, f.mi];
  const cmp = (a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  const kits = {}, used = new Set();
  const entries = [...facts.values()].map((v) => ({ ...v, facts: v.facts.sort(cmp) }))
    .sort((a, b) => cmp(a.facts[0], b.facts[0]) || a.place.n.localeCompare(b.place.n));
  for (const { place, facts: fs_ } of entries) {
    const top = fs_[0];
    const c = BY.get(top.c);
    const cosl = Math.cos((c.lat * Math.PI) / 180);
    /* The name as its page shows it: "Punto De Sabor | Dominican Restaurant | New York" is "Punto De Sabor". */
    const name = place.n.split(/\s+[|•]\s+/)[0].trim();      // as scripts/lib/nearby.js shows it
    let id = `${c.s}/${slug(name)}`;
    for (let i = 2; used.has(id); i++) id = `${c.s}/${slug(name)}-${i}`;
    used.add(id);
    const also = fs_.slice(1).filter((f) => f.f !== "near").slice(0, 3).map((f) => [f.f, f.g || null, f.c, f.mi]);
    kits[id] = {
      n: name, st: place.st || "", town: place.loc || "", reg: place.reg || "",
      k: keyOf(place.n, place.lat, place.lng),
      c: c.s, f: top.f, ...(top.g ? { g: top.g } : {}), mi: Math.round(top.mi * 100) / 100, u: top.u,
      of: top.of, r: top.r, ...(top.pos ? { pos: top.pos } : {}), ...(top.hi > top.pos ? { hi: top.hi } : {}),
      x: Math.round((place.lng - c.lng) * 69.17 * cosl * 100), y: Math.round((place.lat - c.lat) * 69.0 * 100),
      ...(also.length ? { also } : {}),
    };
  }
  const out = {
    about: "Restaurant kits (outreach/kits.js, outreach/PIPELINE.md \"Restaurant kits\"): independent restaurants a Savor Scout page shows as the closest of their kind to a campus, in the order they are emailed. No addresses here: those are local only (outreach/kit-contacts.local.jsonl).",
    source: CC.source, made: today(), facts: FACTS, kits,
  };
  fs.writeFileSync(KITS_FILE, JSON.stringify(out, null, 0) + "\n");
  stats(out);
}

/* ---- stats ----------------------------------------------------------------- */
function stats(d = JSON.parse(fs.readFileSync(KITS_FILE, "utf8"))) {
  const ids = Object.keys(d.kits);
  const log = readJsonl(SENT);
  const sent = new Set(log.filter((r) => !r.skipped).map((r) => r.id)), skipped = new Set(log.filter((r) => r.skipped).map((r) => r.id));
  const by = {};
  for (const id of ids) by[d.kits[id].f] = (by[d.kits[id].f] || 0) + 1;
  const campuses = new Set(ids.map((id) => d.kits[id].c));
  console.log(`kits: ${ids.length} across ${campuses.size} campuses; by fact: ${FACTS.map((f) => `${f} ${by[f] || 0}`).join(", ")}; emailed: ${ids.filter((i) => sent.has(i)).length}; skipped: ${ids.filter((i) => skipped.has(i)).length}`);
}

/* ---- next / email / sent --------------------------------------------------- */
function load() {
  const d = JSON.parse(fs.readFileSync(KITS_FILE, "utf8"));
  const addr = new Map(readJsonl(CONTACTS).filter((r) => r.e).map((r) => [r.k, r.e]));
  return { d, addr };
}
const hash = (e) => crypto.createHash("sha256").update(e.trim().toLowerCase()).digest("hex");

function next(n = 20) {
  const { d, addr } = load();
  const sent = readJsonl(SENT);
  const done = new Set(sent.map((r) => r.id)), doneTo = new Set(sent.map((r) => r.to));
  const out = [];
  for (const [id, k] of Object.entries(d.kits)) {
    if (out.length >= n) break;
    const e = addr.get(k.k);
    if (!e || done.has(id) || doneTo.has(hash(e)) || out.some((o) => o.to === e)) continue;
    out.push({ id, to: e, name: k.n, where: `${k.st}, ${k.town}, ${k.reg}`, fact: k.f, campus: k.c });
  }
  for (const o of out) console.log(JSON.stringify(o));
  if (!out.length) console.log("no kits left to email");
}

/* The email for one kit: {subject, text, html}. Pure, so the audit can build
   every one (outreach/PIPELINE.md, "The kit email"). */
/* The label that marks a kit's restaurant on its page (scripts/make-kits.js). The page is
   already about that campus and that food, so the label says only the fact, short enough to sit
   beside a name on a phone: "Closest to campus", "Closest independent", "2nd-closest to campus",
   "One of the 10 closest". None when the kit only states a distance: there's nothing to mark. */
function markText(k) {
  if (k.f === "food" || k.f === "any") return "Closest to campus";
  if (k.f === "indie-food" || k.f === "indie-any") return "Closest independent";
  const r = pageWords(k).rank || "";
  if (/^the \d(?:st|nd|rd|th)-closest$/.test(r)) return `${r.slice(4)} to campus`;
  const t = r.match(/^one of the (\d+) closest$/);
  return t ? `One of the ${t[1]} closest` : null;
}

/* The files a kit email carries (outreach/kit-files.js renders them). */
const kitFiles = (id) => { const p = id.split("/")[1]; return [`${p}-savor-scout-badge.png`, `${p}-savor-scout-post.jpg`, `${p}-savor-scout-story.jpg`]; };

function emailFor(id, k, w, postal) {
  const page = `${ORIGIN}${k.u}`, marked = !!markText(k);
  /* What makes this read as real rather than as one of the "you've won an
     award" emails restaurants get every week: a named person, one specific
     fact they can check on a public page we link, the size of it in the
     page's own numbers, nothing to buy, no sign-up, no deadline, and no
     "congratulations", "award", "selected" or "best". */
  const blocks = [
    /* "Hi Bosco Fish & Seafood that 1 and only location since 1951 team" reads badly. */
    k.n.length <= 32 && !/[(|]/.test(k.n) ? `Hi ${k.n} team,` : "Hello,",
    `I'm Charan, and I run Savor Scout (savorscout.net), a free map of places to eat in and around US cities, metros, and communities.`,
    /* the page marks the restaurant beside its name; the badge links to the same page */
    [`${w.fact}${w.also.length ? ` It's also ${w.also.join(" and ")}.` : ""} ${marked ? "We've marked it on our page:" : "Here's the page that shows it:"}`, page],
    /* No kit page (owner, Dec 26): the two things travel with the email, as attachments. */
    [`That's worth celebrating, so we made you two things to show it off, free. They're attached to this email:`,
      ["a badge for your website (add the image and link it to the page above)", "an image for social media, sized for a post and a story"]],
    `No one pays to be on Savor Scout, and there's nothing to sign up for or buy. If anything is wrong, just reply and I'll fix it.`,
    `Charan Nukathoti\nSavor Scout founder · savorscout.net\n${postal}`,
    `If you'd rather not get emails from us, reply "stop" and we won't write again.`,
  ];
  const esc = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const isUrl = (x) => typeof x === "string" && x.startsWith(ORIGIN);
  const text = blocks.map((b) => [].concat(b).map((x) => (Array.isArray(x) ? x.map((i) => `- ${i}`).join("\n") : x)).join("\n")).join("\n\n");
  const html = blocks.map((b) => [].concat(b).map((x) => (Array.isArray(x)
    ? `<ul>${x.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
    : isUrl(x) ? `<p><a href="${x}">${x}</a></p>` : `<p>${esc(x).replace(/\n/g, "<br>")}</p>`)).join("\n")).join("\n");
  return { subject: w.h1, text, html, links: [page], files: kitFiles(id) };
}

function email(id, sample = false) {
  const { CAMPUSES } = require("../scripts/lib/campuses");
  const { dataMonth } = require("../scripts/lib/page");
  const { d } = load();
  const k = d.kits[id];
  if (!k) throw new Error(`no kit ${id}`);
  const local = fs.existsSync(LOCAL) ? JSON.parse(fs.readFileSync(LOCAL, "utf8")) : {};
  /* --sample: a preview with a placeholder address, never for sending */
  if (sample) local.postal = "[mailing address]";
  if (!local.postal) throw new Error(`no mailing address: add {"postal": "..."} to ${path.relative(REPO, LOCAL)} (gitignored); a commercial email needs one`);
  const BY = new Map(CAMPUSES.map((x) => [x.s, x]));
  const w = kitText(k, BY.get(k.c), BY, dataMonth(d.source));
  const { subject, text, html, files } = emailFor(id, k, w, local.postal);
  /* the attachments, as outreach/kit-files.js writes them: render before sending */
  const dir = path.join(__dirname, "kit-files", id);
  const out = { id, subject, text, html, attach: files.map((f) => path.join(dir, f)) };
  const absent = out.attach.filter((f) => !fs.existsSync(f));
  if (absent.length && !sample) throw new Error(`attachments not rendered: run node outreach/kit-files.js ${id}`);
  if (sample) out.sample = "PREVIEW ONLY: placeholder mailing address";
  console.log(JSON.stringify(out, null, 2));
  return out;
}

function markSent(id, skipped) {
  const { d, addr } = load();
  const k = d.kits[id];
  if (!k) throw new Error(`no kit ${id}`);
  const e = addr.get(k.k);
  /* A skip (the address does not plainly belong to the restaurant) is recorded
     the same way, so neither the kit nor the address comes up again. */
  fs.appendFileSync(SENT, JSON.stringify({ id, date: today(), to: e ? hash(e) : null, ...(skipped ? { skipped } : {}) }) + "\n");
  console.log(`${skipped ? "skipped" : "recorded"} ${id}`);
}

if (require.main === module) {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  ({ pick, stats: () => stats(), next: () => next(Number(arg) || 20), email: () => email(arg, process.argv.includes("--sample")), sent: () => markSent(arg),
     skip: () => { if (!rest.length) throw new Error("say why: node outreach/kits.js skip <id> <reason>"); markSent(arg, rest.join(" ")); } }[cmd]
    || (() => { console.log("usage: node outreach/kits.js pick|stats|next [N]|email <id> [--sample]|sent <id>|skip <id> <reason>"); process.exit(1); }))();
}

module.exports = { NOUN, FACTS, NOT_A_CAMPUS, headline, campusNames, shortOf, milesText, walkMin, kitText, emailFor, pageWords, markText, kitFiles };
