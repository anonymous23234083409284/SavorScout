/* The places around a page, with what is known about each.
 *
 * data/places.json holds every place once; data/around.json holds, for each
 * campus, venue and city page, which places it lists and how far each is on
 * foot and by car (scripts/places/travel-times.py). Every listing has passed
 * the open check in scripts/places/verify.py, and each carries what backs it
 * up, so a page can say how it knows a place is open.
 *
 * Hours are the ones a place posts itself (its own website, or its brand's
 * store list). They are read as posted closing times: a kitchen can stop
 * before the door does, and the copy says so where it matters. A place with no
 * hours here is still listed; the page says its hours are not posted.
 *
 * Where data/places.json and data/around.json are not in the repository, PLACES
 * and AROUND are empty, and what is left is everything about one place: `make`
 * and the words for its hours, its proof and its map link
 * (make-region-pages.js uses only those).
 */
const fs = require("fs");
const path = require("path");
const { esc, dataMonth } = require("./page");
const { chainName } = require("./map");

const read = (f, or) => {
  const p = path.join(__dirname, "..", "data", f);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : or;
};
const PLACES = read("places.json", { source: "", rows: [] });
const AROUND = read("around.json", { source: "", pages: {} });
/* The same, for one food around one campus: "campus/<school>/<food>". */
const FOOD = read("campus-food.json", { source: "", pages: {} });
const MONTH = dataMonth(PLACES.source);

/* ---- hours ---------------------------------------------------------------- */
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/* "44-88" (every day) or seven comma-separated days, Monday first, in quarter
   hours: "x" shut, "?" not posted, "+" two sittings. Past 96 runs past midnight. */
function spans(enc) {
  if (!enc) return null;
  let d = enc.split(",");
  if (d.length === 1) d = Array(7).fill(d[0]);
  if (d.length !== 7) return null;
  /* "11 AM to 10 AM the next day" is a slip for 10 PM (223 places, Dec 27, 2026): that day is unknown, not late. */
  const slip = (v) => v.some(([a, b]) => b > 120 && b - a < 95);
  const out = d.map((s) => (s === "?" ? null : s === "x" || s === "" ? [] : s.split("+").map((x) => x.split("-").map(Number)))).map((v) => (v && slip(v) ? null : v));
  /* Fewer than five days known says too little to print as a week. */
  return out.filter((x) => x !== null).length >= 5 ? out : null;
}
function clock(q) {
  const m = ((q % 96) + 96) % 96, h = Math.floor(m / 4), min = (m % 4) * 15;
  if (min === 0 && h === 0) return "midnight";
  if (min === 0 && h === 12) return "noon";
  return `${h % 12 || 12}${min ? `:${String(min).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
const allDay = (d) => d && d.some(([a, b]) => b - a >= 95);
const opens = (d) => (d && d.length ? Math.min(...d.map((x) => x[0])) : null);
const shuts = (d) => (d && d.length ? Math.max(...d.map((x) => x[1])) : null);

/* "Mon–Thu 11 AM–9 PM, Fri–Sat 11 AM–10 PM, closed Sun" */
function hoursLine(h) {
  if (!h) return "";
  if (h.every((d) => d === null || allDay(d)) && h.filter(allDay).length >= 5) return "Open 24 hours";
  const one = (d) => (d === null ? "?" : !d.length ? "closed" : allDay(d) ? "24 hours"
    : d.map(([a, b]) => `${clock(a)}–${clock(b)}`).join(" & "));
  const groups = [];
  h.forEach((d, i) => {
    const t = one(d), last = groups[groups.length - 1];
    if (last && last.t === t) last.to = i;
    else groups.push({ t, from: i, to: i });
  });
  if (groups.length === 1) return `Daily ${groups[0].t}`;
  const days = (g) => (g.from === g.to ? DAY[g.from] : `${DAY[g.from]}–${DAY[g.to]}`);
  /* Closed days go last, together: "Tue–Sat 11 AM–9 PM, closed Sun & Mon". */
  const open = groups.filter((g) => g.t !== "?" && g.t !== "closed").map((g) => `${days(g)} ${g.t}`);
  const shut = groups.filter((g) => g.t === "closed").map(days), unsaid = groups.filter((g) => g.t === "?").map(days);
  return [...open, ...(shut.length ? [`closed ${shut.join(" & ")}`] : []), ...(unsaid.length ? [`${unsaid.join(" & ")} not listed`] : [])].join(", ");
}
/* The week in a few words, for a sentence: the hours it keeps most days. */
function usual(h) {
  const line = hoursLine(h);
  if (line.length <= 44) return line;
  const by = new Map();
  h.forEach((d) => { if (d && d.length) { const k = `${clock(opens(d))}–${clock(shuts(d))}`; by.set(k, (by.get(k) || 0) + 1); } });
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  const shut = h.map((d, i) => (d && !d.length ? DAY[i] : "")).filter(Boolean);
  if (!top) return "";
  return `${top[1] >= 4 ? "Most days" : "Some days"} ${top[0]}${shut.length ? `, closed ${shut.join(" & ")}` : ""}`;
}
/* schema.org's text form: ["Mo-Th 11:00-21:00", ...]. */
const SD = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const hhmm = (q) => `${String(Math.floor((q % 96) / 4)).padStart(2, "0")}:${String((q % 4) * 15).padStart(2, "0")}`;
function hoursLd(h) {
  if (!h) return null;
  const by = new Map();
  h.forEach((d, i) => (d || []).forEach(([a, b]) => {
    const k = b - a >= 95 ? "00:00-23:59" : `${hhmm(a)}-${hhmm(b)}`;
    by.set(k, [...(by.get(k) || []), i]);
  }));
  return [...by].map(([k, ds]) => {
    const run = ds.length > 2 && ds.every((x, i) => !i || x === ds[i - 1] + 1);
    return `${run ? `${SD[ds[0]]}-${SD[ds[ds.length - 1]]}` : ds.map((x) => SD[x]).join(",")} ${k}`;
  });
}

/* ---- a place -------------------------------------------------------------- */
const CAT = ["restaurant", "casual_eatery", "fast_food_restaurant", "cafe"];
const SWEET = new Set(["Ice cream", "Dessert", "Frozen yogurt", "Gelato", "Shaved ice", "Donuts", "Cupcakes", "Chocolate", "Bakery", "Pretzels"]);
const COUNTER = new Set(["Tacos", "Sandwiches", "Deli", "Bagels", "Hot dogs", "Poke", "Salad", "Pizza", "Wraps", "Burgers", "Chicken", "Wings",
  "Açaí bowls", "Kebabs", "Falafel", "Cheesesteak", "Health food", "Soup", "Empanada", "Fast food"]);
const TABLE = new Set(["Steakhouse", "Seafood", "Italian", "French", "Japanese", "Thai", "Indian", "Greek", "Korean", "Spanish", "Tapas", "American",
  "Gastropub", "Bar & grill", "Vietnamese", "Mediterranean", "Peruvian", "Cajun & Creole", "Southern", "Barbecue", "Mexican", "Chinese", "Diner",
  "Breakfast & brunch", "Tex-Mex", "Latin American", "Caribbean", "Cuban", "Middle Eastern", "Asian fusion", "Sushi", "Ramen", "Buffet", "Soul food"]);
const NICE = new Set(["Steakhouse", "French", "Seafood", "Italian", "Tapas", "Spanish", "Japanese", "Gastropub", "Peruvian", "Greek"]);
const MORNING = new Set(["Breakfast & brunch", "Diner", "Bagels", "Donuts", "Bakery", "Coffee", "Pancakes", "Waffle"]);
const KIDS = new Set(["Pizza", "Burgers", "Chicken", "American", "Diner", "Pancakes", "Sandwiches", "Mexican", "Barbecue", "Hot dogs", "Italian", "Buffet", "Bar & grill", "Tex-Mex"]);
const SHARE = new Set(["Pizza", "Barbecue", "Buffet", "Mexican", "Chinese", "Italian", "Korean", "Tex-Mex", "Indian", "Bar & grill", "Mediterranean", "Wings", "American", "Dim sum"]);
/* Never on a page: not somewhere to eat, or somewhere only a ticket holder can. */
const NEVER = /\bsysco\b|\bfood ?service(s)?\b|\bcargo\b|gentlem[ae]n['’]?s|strip club|\bcabaret\b|\bhookah\b|\bsmoke\s?shop\b|\badult\b|\bnightclub\b|\bconcessions?\b|\bclub level\b|\bgate [a-z]?\d+\b|\bconcourse\b|\bcounty jail\b|\bsuite level\b/i;
/* Ordered at a counter, whatever the food: a table label alone ("Mexican", "Chinese") does not mean table service. */
const AT_COUNTER = new RegExp(`^(${["chipotle", "qdoba", "moe'?s southwest", "taco (bell|cabana|john|time|bueno|mayo|casa)", "del taco", "baja fresh", "rubio'?s", "cafe rio", "costa vida", "panda express", "pei wei", "sarku", "manchu wok",
  "fazoli", "noodles (and|&) co", "cava\\b", "naf naf", "(the )?halal guys", "teriyaki madness", "l ?& ?l hawaiian", "waba grill", "yoshinoya", "(the )?flame broiler", "el pollo loco", "pollo (tropical|campero)", "boston market",
  "raising cane", "wingstop", "five guys", "shake shack", "smashburger", "whataburger", "culver'?s", "in-n-out", "jollibee", "taziki", "zo[eë]s kitchen", "luna grill", "garbanzo", "roti\\b", "mezeh", "salsarita", "freebirds",
  "pancheros", "barberitos", "california tortilla", "torchy'?s", "dickey'?s", "mission bbq", "firehouse subs", "blaze pizza", "mod pizza", "sbarro", "pizza hut", "domino'?s", "papa john'?s", "little caesars", "captain d'?s", "long john",
  "church'?s", "popeyes", "bojangles", "zaxby'?s", "slim chickens", "sweetgreen", "just salad", "dos toros", "wahoo'?s", "freddy'?s", "steak ?(n|'n) shake", "cook ?out", "braum'?s"].join("|")})`, "i");
const COUNTER_NAME = /\btaquer[ií]a\b|\btacos?\b|\bburrito|\bexpress\b|\btruck\b|\bto[- ]?go\b|\btake ?-?out\b|\bcarry ?-?out\b|\bdrive[- ]?(in|thru)\b|\bquick\b|\bgrab\b/i;
/* On the list, but never put forward as the pick. */
const NOT_PICK = /\bcafeteria\b|\bfood court\b|\bterminal [a-z0-9]\b|\bemployee/i;

/* The name to print: no slogan after a dash or bar, no branch after a chain. */
function nameOf(n, loc, chain) {
  /* "Hongyuan Kebab 홍원꼬치구이": the part in Latin letters, where there is enough of it to be the name. */
  const latin = n.replace(/[\u0400-\u04ff\u0530-\u08ff\u0900-\u0fff\u1000-\u109f\u10a0-\u10ff\u1100-\u11ff\u1780-\u17ff\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/g, " ").replace(/\s+/g, " ").replace(/[\s\-–—|/•·(,]+$/, "").replace(/\(\s*\)/g, "").trim();
  if (latin !== n && /[A-Za-z]{3}/.test(latin)) n = latin;
  let s = n.split(/\s+[|•]\s+/)[0].replace(/\s+[-–—]\s+[^-–—]*\b(?:best|famous|award|rated|#1)\b.*$/i, "").trim() || n;
  if (chain) s = chainName(s, loc);
  if (loc) s = s.replace(new RegExp(`\\s+[-–—|]\\s+(?:downtown\\s+)?${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:,?\\s+[A-Z]{2})?$`, "i"), "").trim() || s;
  return s.replace(/\s+[-–—]\s+(?:[A-Z][\w.']+\s?){1,3}$/, (m) => (chain ? "" : m)).trim() || n;
}

const cache = new Map();
const place = (i) => { if (!cache.has(i)) cache.set(i, make(PLACES.rows[i], i)); return cache.get(i); };
/* One of the examples in data/city-stats.json, which carry less: [name, kind, street, hours, chain, miles east, miles north]. */
const loose = ([n, lab, st, hrs, chain, x, y], city) => Object.assign(make([n, lab, st, city.c, city.r, "", 0, 0, "", chain, 0, "", hrs, 0, 0, 0, "", 0], -1), { x, y });
function make([n, lab, st, loc, reg, zip, lat, lng, g, chain, ver, vd, hrs, price, fl, seats, ph, cat], i) {
  const h = spans(hrs);
  const label = lab || (CAT[cat] === "fast_food_restaurant" ? "Fast food" : "");
  const known = h ? h.filter((d) => d !== null) : [];
  const p = {
    i, n: nameOf(n, loc, chain), c: label, st, loc, reg, zip, lat, lng, g, chain: !!chain, ver, vd, h, price, fl, seats, ph, cat: CAT[cat],
    bad: NEVER.test(n), shy: NOT_PICK.test(n),
    h24: known.length >= 5 && known.every(allDay),
    till: h ? h.map(shuts) : null,
    from: h ? h.map(opens) : null,
    dt: !!(fl & 1), patio: !!(fl & 2), wifi: !!(fl & 4), books: !!(fl & 8), delivers: !!(fl & 16), walkins: !!(fl & 32),
  };
  p.sweet = SWEET.has(label);
  p.coffee = g === "coffee";
  const counter = AT_COUNTER.test(n) || COUNTER_NAME.test(n);
  p.quick = !p.coffee && !p.sweet && !(p.books && !p.chain) && (p.cat === "fast_food_restaurant" || COUNTER.has(label) || counter);
  p.sit = !p.coffee && !p.sweet && !counter && p.cat !== "fast_food_restaurant" && p.cat !== "cafe" && (TABLE.has(label) || (!label && !p.quick));
  p.nice = p.sit && (price >= 3 || (NICE.has(label) && !p.chain));
  p.morning = MORNING.has(label) || p.coffee;
  p.kids = KIDS.has(label) || p.quick;
  p.share = SHARE.has(label) || seats >= 100;
  return p;
}
/* Nights a place is posted open to `q` or later, and mornings it is open by `q`. */
const nights = (p, q) => (p.till ? p.till.filter((x) => x !== null && x >= q).length + (p.h24 ? 0 : 0) : 0);
const mornings = (p, q) => (p.from ? p.from.filter((x) => x !== null && x <= q).length : 0);
const lateFri = (p, q) => !!(p.till && ((p.till[4] || 0) >= q || (p.till[5] || 0) >= q));
/* Posted open at quarter-hour q on day d, counting the night before. */
function openAt(p, d, q) {
  if (!p.h) return null;
  if (p.h[d] === null) return null;
  const y = p.h[(d + 6) % 7];
  return p.h[d].some(([a, b]) => q >= a && q < b) || !!(y && y.some(([a, b]) => b > 96 && q < b - 96));
}

/* ---- a page --------------------------------------------------------------- */
/* { how, n, car, list, ...counts }: `list` is every place the page can show,
   nearest first, each with its minutes on foot (`w`, from the edge of a campus
   or a hospital's grounds when its outline is mapped), minutes by car (`d`) and
   straight-line miles (`mi`); -1 becomes null, for "no route on the map". */
function aroundFor(key) {
  const a = AROUND.pages[key] || FOOD.pages[key];
  if (!a) return null;
  const val = (x) => (x < 0 ? null : x);
  const list = a.p.map(([i, mi, wk, ed, dr]) => {
    const c = val(wk), e = val(ed);
    const w = e !== null && (c === null || e < c) ? e : c;
    return { ...place(i), mi: mi / 100, w, wc: c, we: e, d: val(dr) };
  }).filter((p) => !p.bad);
  const car = a.how !== "w20";
  list.forEach((p) => { p.min = car ? (p.d !== null ? p.d : p.mi >= 3 ? Math.round(p.mi * 2.4 + 3) : null) : p.w; });
  return { ...a, car, list, base: car ? `a ${a.how.slice(1)}-minute drive` : "a 20-minute walk" };
}

const mapsLink = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.n} ${p.st} ${p.loc} ${p.reg}`.replace(/\s+/g, " ").trim())}`;

/* "6-min walk", "4-min drive", "5.2 miles". On a page people drive from, a
   place within a quarter hour on foot says that too. */
function away(p, car) {
  if (p.inside) return p.inside;
  if (!car && p.w !== null) return p.w === 0 ? "on site" : `${Math.max(1, p.w)}-min walk`;
  if (p.d !== null) {
    const walk = p.w !== null && p.w <= 12;
    return walk ? `${Math.max(1, p.w)}-min walk` : `${Math.max(1, p.d)}-min drive`;
  }
  return p.w !== null && p.w <= 30 ? `${p.w}-min walk` : `${p.mi < 0.1 ? "0.1" : Math.round(p.mi * 10) / 10} miles`;
}

/* What backs the listing up, in a few words. */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function proof(p) {
  if (p.vd && p.ver & 1 && (p.vd >= "2025-07" || !(p.ver & 6))) { const [y, m] = p.vd.split("-").map(Number); if (y && m) return `inspected ${MON[m - 1]} ${y}`; }
  if (p.ver & 4) return "address on its own website";
  if (p.ver & 2) return "on the brand's store list";
  if (p.ver & 1) return "on the city's inspection list";
  return "";
}

/* The structured data for a list of places: only what the page shows. */
function listLd(rows, name) {
  if (!rows || rows.length < 3) return null;
  return {
    "@type": "ItemList", name, numberOfItems: rows.length,
    itemListElement: rows.map((p, i) => ({
      "@type": "ListItem", position: i + 1,
      item: {
        "@type": p.coffee ? "CafeOrCoffeeShop" : p.cat === "fast_food_restaurant" ? "FastFoodRestaurant" : p.c === "Bakery" ? "Bakery" : "Restaurant",
        name: p.n,
        address: { "@type": "PostalAddress", streetAddress: p.st, addressLocality: p.loc, addressRegion: p.reg, ...(p.zip ? { postalCode: p.zip } : {}), addressCountry: "US" },
        geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng },
        ...(p.c && !p.coffee && p.c !== "Fast food" ? { servesCuisine: p.c } : {}),
        ...(p.h ? { openingHours: hoursLd(p.h) } : {}),
        ...(p.price ? { priceRange: "$".repeat(p.price) } : {}),
      },
    })),
  };
}

module.exports = { AROUND, FOOD, PLACES, MONTH, DAY, aroundFor, place, make, loose, nameOf, spans, clock, hoursLine, usual, hoursLd, nights, mornings, lateFri, openAt, away, proof, mapsLink, listLd, esc,
  COUNTER, TABLE, SHARE, KIDS, MORNING, SWEET };
