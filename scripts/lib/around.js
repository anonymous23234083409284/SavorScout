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
  /* So is the same slip cut in two at midnight: "midnight to 7 AM and 10 AM to midnight". */
  const slip = (v) => v.some(([a, b]) => b > 120 && b - a < 95) || (v.length > 1 && v[0][0] === 0 && v[0][1] > 24 && v[v.length - 1][1] >= 96);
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
/* "Sun & Mon", "Mon–Thu & Sun". */
function dayRuns(ds) {
  const g = [];
  ds.forEach((i) => { const l = g[g.length - 1]; if (l && l[1] === i - 1) l[1] = i; else g.push([i, i]); });
  return g.map(([a, b]) => (a === b ? DAY[a] : `${DAY[a]}${b === a + 1 ? " & " : "–"}${DAY[b]}`)).join(" & ");
}
/* The week in a few words, for a sentence: the hours it keeps most days. */
function usual(h) {
  const line = hoursLine(h);
  if (line.length <= 44) return line;
  const by = new Map();
  /* With the afternoon break, if there is one: "11:30 AM–9:45 PM" for a place that shuts from 2 to 5 sent people to a locked door. */
  h.forEach((d) => { if (d && d.length) { const k = allDay(d) ? "24 hours" : d.map(([a, b]) => `${clock(a)}–${clock(b)}`).join(" & "); by.set(k, (by.get(k) || 0) + 1); } });
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  const shut = h.map((d, i) => (d && !d.length ? i : -1)).filter((i) => i >= 0);
  if (!top) return "";
  return `${top[1] >= 4 ? "Most days" : "Some days"} ${top[0]}${shut.length ? `, closed ${dayRuns(shut)}` : ""}`;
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
  "Breakfast & brunch", "Tex-Mex", "Latin American", "Caribbean", "Cuban", "Middle Eastern", "Asian fusion", "Sushi", "Ramen", "Noodles", "Buffet", "Soul food"]);
/* A restaurant known by a country's food is one with tables too, unless its name says it is a shop: about 4,000 places, which "the closest
   sit-down place" used to pass over (Dec 28, 2026). The last few kinds are take-out windows as often as not, so only where the name says. */
const TABLE_TOO = new Set(("Comfort food|Pan-Asian|Asian|Vegetarian|Vegan|Salvadoran|Brazilian|Colombian|Dominican|Lebanese|Filipino|German|Dim sum|Kosher|Fondue|Pancakes|Ethiopian|Eritrean|Puerto Rican|African|West African|South African|"
  + "Nigerian|Senegalese|Venezuelan|Turkish|European|Eastern European|Persian|Nepalese|Portuguese|Honduran|Argentine|Taiwanese|Afghan|Guatemalan|Pakistani|Ecuadorian|Polish|British|Burmese|Irish|Mongolian|Nicaraguan|Syrian|"
  + "Cambodian|Moroccan|Russian|Ukrainian|Uzbek|Georgian|Indonesian|Malaysian|Singaporean|Sri Lankan|Bangladeshi|Armenian|Azerbaijani|Arabian|Israeli|Egyptian|Yemeni|Kurdish|Hungarian|Austrian|Swiss|Belgian|Scandinavian|Czech|"
  + "Romanian|Basque|Bolivian|Chilean|Uruguayan|Costa Rican|South American|Trinidadian|Cantonese|Sichuan|Shanghainese|Fujian|Dongbei|Indo-Chinese|North Indian|South Indian|Polynesian|Australian|Canadian|Bistro|Brasserie").split("|"));
const TABLE_IF = new Set(["Jamaican", "Haitian", "Hawaiian", "Halal", "Fish & chips"]);
const SHOP = /\b(?:store|market|mart|grocery|bakery|deli|nutrition|juice|smoothies?|catering|antojitos|cafeteria|food court)\b/i, SAYS_TABLE = /restaurant|bistro|\bgrille?\b|dining|lounge|steak ?house|\bpub\b/i;
/* Chains with waiters, whatever the food: Buffalo Wild Wings is no quick counter (Dec 28, 2026). */
const SERVED = /^(?:buffalo wild wings|red robin|mellow mushroom|california pizza kitchen|old chicago|lou malnati|giordano|wings etc|uno (?:pizzeria|chicago)|pizzeria uno|islands restaurant|bad daddy|true food kitchen|grimaldi|primanti|ford's garage|eureka|anthony's coal fired|via 313|dewey's pizza|hideaway pizza|larosa's pizzeria|emmy squared|condado tacos|bartaco|rocco's tacos|parry's pizzeria|mackenzie river|bareburger|native grill|(?:buffalo )?wings (?:and|&) rings|east coast wings|quaker steak|wild wing cafe|hooters|johnny rockets|beau jo's|big boy|bubba's 33|twin peaks)/i;
const NICE = new Set(["Steakhouse", "French", "Seafood", "Italian", "Tapas", "Spanish", "Japanese", "Gastropub", "Peruvian", "Greek"]);
/* A diner that posts "$$$" is still not where anyone goes to celebrate. */
/* The map files 400 pizzerias as Italian, ramen counters as Japanese and fish-and-chicken shops as Seafood. Good food, but not where to
   take a client or the grandparents, unless the name says restaurant or the place books tables. */
const CASUAL = /\bpizz(?:a|as|eria|erias|aria)\b|\bramen\b|teriyaki|\bbuffet\b|\bdeli\b|delicatessen|\bsubs?\b|\bhoagies?\b|\bexpress\b|\bto[- ]?go\b|take ?-?out|\bshack\b|\bstand\b|\bfish (?:market|fry)\b|seafood market|\bfish(?:es)? ?(?:&|and|n|['’]n['’]?|\+) ?(?:chicken|grits|wings?|chips|poultry|subs)|\bchicken\b|\bpollos?\b|\bwings?\b|\bgyros?\b|\bnoodles?\b|\bbowls?\b|\bboil\b|\b(?:yummy|tasty|juicy|crafty|crazy|krazy|angry|mad|lucky) (?:crab|crawfish|seafood|cajun)|\bdiner\b|\bdonuts?\b|\bsnack/i;
const FORMAL = /ristorante|trattoria|osteria|\bsteak ?house\b|restaurant|chophouse|\bbistro\b|izakaya|omakase|kaiseki/i;
const PLAIN = new Set(["Diner", "Breakfast & brunch", "Pancakes", "Buffet", "Burgers", "Sandwiches", "Deli", "Hot dogs", "Wings", "Cafeteria", "Bagels", "Bakery", "Fast food", "Coffee"]);
const MORNING = new Set(["Breakfast & brunch", "Diner", "Bagels", "Donuts", "Bakery", "Coffee", "Pancakes", "Waffle", "Waffles"]);
/* A bakery that sells cookies, pretzels or cakes to take home is not where anyone has breakfast. */
const NOT_BREAKFAST = /\bcookies?\b|crumbl|cupcake|bundt|pretzel|auntie anne|wetzel|cinnabon|\bdesserts?\b|cheesecake|\bcandy\b|macaron|churro|ice cream|creamery|\bcake (?:shop|house|bar|boutique|studio)\b|(?:custom|wedding|birthday) cakes/i;
const KIDS = new Set(["Pizza", "Burgers", "Chicken", "American", "Diner", "Pancakes", "Sandwiches", "Mexican", "Barbecue", "Hot dogs", "Italian", "Buffet", "Bar & grill", "Tex-Mex"]);
/* A brewery files itself under American, and a salad counter is quick, but neither answers "where will the kids eat?" */
/* "Bar & grill" and "American" cover both a family restaurant and a sports bar. A chain counts by name; anywhere else has to say pizza, burgers or diner. */
const EITHER = new Set(["Bar & grill", "American"]), PLAIN_NAME = /\b(?:family|diner|burgers?|pizza|pizzeria|pancakes?|coney)\b/i;
const FAMILY = /applebee|chili's|red robin|perkins|cheesecake factory|bob evans|\bbj's|ruby tuesday|ninety nine|hard rock cafe|rainforest cafe|friendly's|shoney's|fridays|dave (?:&|and) buster|skyline chili|eat'?n park|marie callender|bubba's 33|big boy|cracker barrel|lazy dog|houlihan|quaker steak|walk-on's|glory days|beef 'o'|rusty bucket|flanigan|duffy's sports|54th street|burtons grill|golden corral/i;
const ADULT = /hooters|twin peaks|ojos locos|tilted kilt|tequila bar|tap ?house|kalaveras|rocco's tacos|winery|wine bar|cocktail|\blounge\b|martini/i;
const GROWN = new Set(["Salad", "Health food", "Vegan", "Vegetarian", "Poke", "Sushi", "Juice bar", "Açaí bowls"]);
const DRINKS_FIRST = /\b(?:brew\w*|taproom|tap ?house|ale ?house|beer garden|pub|tavern|wine|cocktails?|lounge|saloon|speakeasy|bar(?!\s?-?\s?b))\b/i;
const SHARE = new Set(["Pizza", "Barbecue", "Buffet", "Mexican", "Chinese", "Italian", "Korean", "Tex-Mex", "Indian", "Bar & grill", "Mediterranean", "Wings", "American", "Dim sum"]);
/* Never on a page: not somewhere to eat, or somewhere only a ticket holder can. */
const NEVER = /\bsysco\b|\bfood ?service(s)?\b|\bcargo\b|gentlem[ae]n['’]?s|strip club|\bcabaret\b|\bhookah\b|\bsmoke\s?shop\b|\badult\b|\bnightclub\b|\bconcessions?\b|\bclub level\b|\bgate [a-z]?\d+\b|\bconcourse\b|\bcounty jail\b|\bsuite level\b|\bat (?:the )?\w*\s?state fair\b/i;
/* Ordered at a counter, whatever the food: a table label alone ("Mexican", "Chinese") does not mean table service. */
const AT_COUNTER = new RegExp(`^(${["chipotle", "samurai sam'?s", "sam'?s southern eatery", "skrimp shack", "hartz chicken", "swig\\b", "qdoba", "moe'?s southwest", "taco (bell|cabana|john|time|bueno|mayo|casa)", "del taco", "baja fresh", "rubio'?s", "cafe rio", "costa vida", "panda express", "pei wei", "sarku", "manchu wok",
  "fazoli", "noodles (and|&) co", "cava\\b", "naf naf", "(the )?halal guys", "teriyaki madness", "l ?& ?l hawaiian", "waba grill", "yoshinoya", "(the )?flame broiler", "el pollo loco", "pollo (tropical|campero)", "boston market",
  "raising cane", "wingstop", "five guys", "shake shack", "smashburger", "whataburger", "culver'?s", "in-n-out", "jollibee", "taziki", "zo[eë]s kitchen", "luna grill", "garbanzo", "roti\\b", "mezeh", "salsarita", "freebirds",
  "pancheros", "barberitos", "california tortilla", "torchy'?s", "dickey'?s", "mission bbq", "firehouse subs", "blaze pizza", "mod pizza", "sbarro", "pizza hut", "domino'?s", "papa john'?s", "little caesars", "captain d'?s", "long john",
  "dig inn", "flower child", "veggie grill", "next level", "tudor'?s biscuit", "maple street biscuit", "jj fish", "golden krust", "shah'?s halal", "hawaiian bros", "ono hawaiian", "mo'? ?bettah", "l ?(?:&|and) ?l\\b", "wow bao", "naya\\b", "luby'?s", "piccadilly", "pick up stix",
  "church'?s", "popeyes", "bojangles", "zaxby'?s", "slim chickens", "sweetgreen", "just salad", "dos toros", "wahoo'?s", "freddy'?s", "steak ?(n|'n) shake", "cook ?out", "braum'?s",
  // order first, then find a seat, at every branch (Dec 29, 2026)
  "nick the greek", "(the )?great greek", "little greek fresh", "piada", "leeann chin", "california fish grill", "tijuana flats", "filiberto'?s", "rolberto'?s", "raliberto'?s", "los betos", "alberto'?s mexican food", "nando'?s(?! mexican)", "city barbeque",
  "mason'?s famous lobster", "luke'?s lobster", "bill miller", "spitz\\b", "la madeleine", "bibibop", "la granja\\b", "moe'?s original", "rosa'?s caf[eé]", "rudy'?s country store", "marugame udon", "sharks? (fish (&|and)|chicken)", "captain jay'?s", "hook fish",
  "tokyo joe'?s", "currito", "urban plates", "willy'?s mexicana", "el gallo giro", "zao asian", "surcheros", "dosbros", "pita mediterranean", "pita way", "juici patties", "smithfield'?s", "(the )?port of peri", "yogis grill", "mamoun'?s",
  "biscuitville", "biscuit belly", "rise (southern|biscuits|richmond)", "paris banh mi", "xi'?an famous", "showmars", "miguel'?s jr", "pollo regio", "bullritos", "asian chao", "great american bagel", "zambrero", "hello bistro", "spring creek barb",
  "pappas bar-b", "pura vida - ", "zoup", "ikea\\b", "charlies steakery", "amigos/king", "the stand$", "cilantro fresh"].join("|")})`, "i");
const COUNTER_NAME = /\btaquer[ií]a\b|\btacos?\b|\bburrito|\bexpress\b|\btruck\b|\bto[- ]?go\b|\btake ?-?out\b|\bcarry ?-?out\b|\bdrive[- ]?(in|thru)\b|\bquick\b|\bgrab\b/i;
/* On the list, but never put forward as the pick. */
/* Campus dining rooms too: on the list, since many let guests in, but nobody's idea of dinner out. */
const NOT_PICK = /\bcafeteria\b|\bfood court\b|\bterminal [a-z0-9]\b|\bemployee|(?<!boatwright['’]s )\bdining (?:hall|commons?|cent(?:er|re)|court)\b|^bon app[eé]tit(?: at\b.*)?$|\b(?:sodexo|aramark|chartwells|metz dining|university dining|campus dining|faculty club)\b/i;
/* Hours nobody keeps: "4:30-9:30" read as morning for a dinner house, "12-2" as midnight, a burger chain's breakfast times as its whole day.
   That day is not listed instead (about 90 of 96,000 places, Dec 28, 2026). */
const ODD = (d, early, chain) => d.length > 0 && ((!early && d.every(([, b]) => b <= 47) && (chain || d.some(([a]) => a < 24)))
  || (!early && !chain && d.some(([a, b]) => a >= 4 && a < 18 && b - a < 90)) || (d.some(([a, b]) => a < 4 && b >= 5 && b <= 62) && !d.some(([, b]) => b >= 96)));
/* And hours that make no sense next to the days around them (about 220 places, Dec 28, 2026): "11-10:30" read as running to 10:30 the
   next morning, one day marked 24 hours at a place shut by ten the night before, noon typed as midnight, a café's 3:30 PM typed as AM. */
const next = (h, k) => h[(k + 1) % 7], prev = (h, k) => h[(k + 6) % 7];
const ranOver = (d, early) => !early && !!d && d.some(([a, b]) => a === 0 && b >= 28 && b <= 48) && d.some(([a, b]) => a >= 28 && b >= 96);
function misfit(h, k, early, chain) {
  const d = h[k], b4 = prev(h, k), nx = next(h, k);
  const openAllNight = b4 ? b4.some(([, b]) => b >= 96) : null, goesOn = nx ? nx.some(([a]) => a === 0) || d.some(([, b]) => b > 96) : null;
  /* Two or three hours of an afternoon, where most days run eight or more, are a happy hour ("Sat–Sun 4 PM–6 PM"), not opening hours. */
  const run = (x) => x.reduce((s, [a, b]) => s + b - a, 0);
  if (!early && d.length === 1 && d[0][0] >= 56 && d[0][1] <= 78 && run(d) <= 12 && h.filter((x) => x && run(x) >= 32).length >= 3) return true;
  if (ranOver(d, early) || (ranOver(nx, early) && d.some(([, b]) => b === 96))) return true;
  /* A day of 24 hours needs a neighbour that bears it out, unless it is one of three or more: Christmas Day's hours turn up as one. */
  if (d.some(([a, b]) => a === 0 && b >= 96)) return h.filter((x) => x && x.some(([a, b]) => a === 0 && b >= 96)).length > 2 ? openAllNight === false && goesOn === false : openAllNight !== true && goesOn !== true;
  if (d.some(([a, b]) => (a === 0 ? openAllNight === false : a < 12 && !early) && b >= 64 && b < 96)) return true;
  return early && !chain && d.some(([a, b]) => a >= 16 && a <= 44 && b > 108 && b < 120);
}
/* A happy hour read as the opening hours ("Mon–Fri 3 PM–6 PM"), or a lunch rush as the whole day ("Daily 11 AM–1 PM"): about 65 places. */
const partOnly = (h, sweet) => {
  const d = h.filter((x) => x && x.length), n = (f) => d.filter(f).length;
  /* "7–9 AM and 5–7 PM" at a Krispy Kreme is when its Hot Light is on. */
  if (sweet && n((x) => x.length === 2 && x.every(([m, k]) => k - m <= 10) && x[1][0] - x[0][1] >= 16) >= 3) return true;
  return (!sweet && n((x) => x.length === 1 && x[0][0] >= 54 && x[0][1] <= 76 && x[0][1] - x[0][0] <= 16) >= 3) || (d.length > 0 && n((x) => x.reduce((a, [m, k]) => a + k - m, 0) <= 8) * 2 >= d.length);
};
const sane = (h, early, chain, sweet) => { if (!h || partOnly(h, sweet)) return null; const o = h.map((d, k) => (d && d.length && (ODD(d, early, chain) || misfit(h, k, early, chain)) ? null : d)); return o.filter((d) => d !== null).length >= 5 ? o : null; };

/* Words that only say what kind of place it is: "Namaste Biryani - Indian Restaurant", "Natural - Fruit Cups/Juices/Ice Cream". The label
   beside the name says that already. */
const KIND_WORDS = new Set(("restaurant restaurante restaurants bar bars grill grille kitchen cuisine cuisines food foods street authentic traditional modern contemporary classic fresh homemade "
  + "american italian mexican indian japanese thai chinese korean vietnamese mediterranean greek turkish lebanese persian peruvian peruvian-style cuban caribbean jamaican african ethiopian hawaiian latin spanish "
  + "french german european asian pan-asian north south southern northern nepali nepalese pakistani bangladeshi himalayan halal kosher vegan vegetarian boba bubble milk tea teas coffee espresso cafe café bakery "
  + "bistro eatery diner deli shop house smoothie smoothies juice juices fruit cups ice cream frozen yogurt gelato dessert desserts sushi hibachi ramen noodle noodles pho poke bbq barbecue barbeque smoked "
  + "hickory-smoked wood-fired meats meat steakhouse steak steaks seafood chicken wings burgers burger pizza pizzeria pasta tacos taco taqueria tandoori curry comfort fusion casual dining lounge pub wine martini "
  + "cocktails cocktail beer beers and & the of snacks acai açaí bowls bowl breakfast brunch lunch dinner catering sandwiches sandwich subs salads soup soups buffet cantina roaster roasters shawarma").split(" "));
const saysKind = (t, loc) => { const own = new Set((loc || "").toLowerCase().split(/\s+/)); const w = t.toLowerCase().replace(/[^\p{L}\p{N}&'’-]+/gu, " ").trim().split(/\s+/); return w.some((x) => KIND_WORDS.has(x) && x.length > 3) && w.every((x) => KIND_WORDS.has(x) || own.has(x)); };

/* The name to print: no slogan after a dash or bar, no branch after a chain. */
function nameOf(n, loc, chain) {
  /* "Hongyuan Kebab 홍원꼬치구이": the part in Latin letters, where there is enough of it to be the name. */
  const latin = n.replace(/[\u0400-\u04ff\u0530-\u08ff\u0900-\u0fff\u1000-\u109f\u10a0-\u10ff\u1100-\u11ff\u1780-\u17ff\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/g, " ").replace(/\s+/g, " ").replace(/[\s\-–—|/•·(,&]+$/, "").replace(/\(\s*\)/g, "").trim();
  if (latin !== n && /[A-Za-z]{3}/.test(latin)) n = latin;
  let s = n.split(/\s*\|+\s*|\s+•\s+/).find(Boolean).replace(/\s+[-–—]\s+[^-–—]*\b(?:best|famous|award|rated|#1)\b.*$/i, "").trim() || n;
  const tail = /^(.{4,}?)\s*(?:\s[-–—]|:)\s+(.+)$/.exec(s);
  if (tail && saysKind(tail[2], loc) && !saysKind(tail[1], loc)) s = tail[1];
  if (chain) s = chainName(s, loc);
  if (loc) s = s.replace(new RegExp(`\\s+[-–—|]\\s+(?:downtown\\s+)?${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:,?\\s+[A-Z]{2})?$`, "i"), "").trim() || s;
  return s.replace(/\s+[-–—]\s+(?:[A-Z][\w.']+\s?){1,3}$/, (m) => (chain ? "" : m)).trim() || n;
}

const cache = new Map();
const place = (i) => { if (!cache.has(i)) cache.set(i, make(PLACES.rows[i], i)); return cache.get(i); };
/* One of the examples in data/city-stats.json, which carry less: [name, kind, street, hours, chain, miles east, miles north]. */
/* Cities whose center, the point the page measures from, is downtown: a neighborhood of that name is mapped there, or three or more
   businesses around it call themselves that (scripts/places/downtown.py). */
const DOWNTOWN = new Set(require("../data/downtown.json").cities);
const loose = ([n, lab, st, hrs, chain, x, y], city) => Object.assign(make([n, lab, st, city.c, city.r, "", 0, 0, "", chain, 0, "", hrs, 0, 0, 0, "", 0], -1), { x, y, dt: DOWNTOWN.has(city.s) });
function make([n, lab, st, loc, reg, zip, lat, lng, g, chain, ver, vd, hrs, price, fl, seats, ph, cat], i) {
  const label = lab || (CAT[cat] === "fast_food_restaurant" ? "Fast food" : "");
  const h = sane(spans(hrs), MORNING.has(label) || g === "coffee", !!chain, SWEET.has(label) || g === "coffee");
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
  const served = !!chain && SERVED.test(n) && !/\bexpress\b|\bgo\b|\btruck\b|\bcarry/i.test(n), counter = !served && (AT_COUNTER.test(n) || COUNTER_NAME.test(n));
  /* The map files "Palermo Italian Restaurant" under fast food. A chain's word is good; an independent whose food and name both say table service has one. */
  const fast = p.cat === "fast_food_restaurant" && (p.chain || !TABLE.has(label) || !/restaurant|trattoria|ristorante|bistro|osteria|steak ?house|\bgrill\b|dining/i.test(n));
  p.quick = !p.coffee && !p.sweet && !served && !(p.books && !p.chain) && (fast || COUNTER.has(label) || counter);
  /* A pizza or burger place that books tables has them. */
  p.sit = !p.coffee && !p.sweet && (served || (!counter && !fast && p.cat !== "cafe" && (TABLE.has(label) || (TABLE_TOO.has(label) && !SHOP.test(n)) || (TABLE_IF.has(label) && SAYS_TABLE.test(n) && !SHOP.test(n))
    || (COUNTER.has(label) && p.books && !p.chain) || (!label && !p.quick))));
  p.nice = p.sit && price !== 1 && ((price >= 3 && !PLAIN.has(label)) || (NICE.has(label) && !p.chain)) && (p.books || !CASUAL.test(n) || FORMAL.test(n))
    && (!p.till || p.books || p.till.some((q) => q !== null && q > 80));   // shut by eight every night is no proper dinner
  p.morning = (MORNING.has(label) || p.coffee) && !NOT_BREAKFAST.test(n);
  p.kids = ((p.quick && !GROWN.has(label)) || (KIDS.has(label) && (!EITHER.has(label) || (p.chain ? FAMILY.test(n.replace(/’/g, "'")) : PLAIN_NAME.test(n) || (label === "American" && price > 0 && price <= 2 && !p.books)))))
    && !ADULT.test(n.replace(/’/g, "'")) && (p.chain || (!DRINKS_FIRST.test(n) && !p.nice && !(price >= 3)));
  /* A bar before it is a restaurant, by its name. */
  p.pours = ADULT.test(n.replace(/’/g, "'")) || (!p.chain && DRINKS_FIRST.test(n));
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
   straight-line miles (`mi`); -1 becomes null, for "no route on the map".
   An airport's own food comes last in the data, marked with a 1 (at_airport() in places/travel-times.py). It is in no count and on
   no list of places to go to: `inn` holds it, for the one section that shows it. */
function aroundFor(key) {
  const a = AROUND.pages[key] || FOOD.pages[key];
  if (!a) return null;
  const val = (x) => (x < 0 ? null : x);
  const inn = [], list = [];
  const read = ([i, mi, wk, ed, dr]) => { const c = val(wk), e = val(ed); return { ...place(i), mi: mi / 100, w: e !== null && (c === null || e < c) ? e : c, wc: c, we: e, d: val(dr) }; };
  for (const r of a.p) {
    const p = read(r);
    if (r[5]) inn.push({ ...p, shy: true, inside: "at the airport" });
    else if (!p.bad) list.push(p);
  }
  /* The nearest of a food that are too far down the list to be on it: the third-nearest Thai place may be the ninetieth place of all. */
  const more = (a.x || []).filter((r) => !r[5]).map(read).filter((p) => !p.bad);
  const car = a.how !== "w20";
  for (const p of [...list, ...more]) p.min = car ? p.d : p.w;
  return { ...a, car, list, more, inn, base: car ? `a ${a.how.slice(1)}-minute drive` : "a 20-minute walk" };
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

module.exports = { DOWNTOWN, AROUND, FOOD, PLACES, MONTH, DAY, aroundFor, place, make, loose, nameOf, spans, clock, hoursLine, usual, hoursLd, nights, mornings, lateFri, openAt, away, proof, mapsLink, listLd, esc,
  COUNTER, TABLE, SHARE, KIDS, MORNING, SWEET };
