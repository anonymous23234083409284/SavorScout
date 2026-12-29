/* What a food or diet guide shows, and in what order.
 *
 * Until December 2026 every food guide was the same page: a paragraph, "What
 * separates a good one from a bad one", "What to order", and a list of cities.
 * A bowl of ramen, a slice of Detroit pizza and a dim sum cart do not get
 * judged the same way, so each guide now takes the layout its food calls for:
 *
 *   broth     which bowl, then how to judge it
 *   handheld  ten seconds at the counter
 *   styles    one pizza against its neighbours
 *   shared    how the table works, before anything else
 *   morning   when to get there
 *   sweet     the case first
 *   region    how it changes from place to place, and where it is a habit
 *   counter   lines, windows and trucks
 *   plate     how to tell from the plate, and what it should cost
 *   bowl      build-your-own
 *   kitchen   a big cuisine is several kitchens
 *   rare      where there is one at all
 *   diet      what to ask, and what the answer should sound like
 *
 * The tables are written by hand (data/dish-cards). Prices, hours, cities and
 * the places named are counted from open listings (data/dish-stats.json, by
 * places/dish-stats.py). A price is the $ sign a place puts on its own site;
 * nothing here turns one into dollars.
 */
const fs = require("fs");
const path = require("path");
const { esc, dataMonth, isParked } = require("./page");
const M = require("./modules");
const R = require("./around");
const { CARDS } = require("./dish-cards");
const { CITY } = require("./city-ranks");
const { CAMPUSES } = require("./campuses");
const { fmt, num, and, cap, low, vary } = M;
const { clock, spans, hoursLine, usual, nameOf } = R;

const FILE = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "dish-stats.json"), "utf8"));
const ALL = FILE.all;
const MONTH = dataMonth(FILE.source);
const pct = (a, b) => Math.round((100 * a) / Math.max(1, b));
const share = (a, b) => { const p = (100 * a) / Math.max(1, b); return a && p < 1 ? "under 1%" : `${Math.round(p)}%`; };

/* ---- words ------------------------------------------------------------------ */
/* The map's name for a kind of place, as people say it. */
const TAX = { bakery: "bakeries", cafe: "coffee shops and cafés", delicatessen: "delis", diner: "diners", steakhouse: "steakhouses", gastropub: "gastropubs", pancake_house: "pancake houses", tapas_bar: "tapas bars",
  salad_bar: "salad places", soul_food: "soul food places", acai_bowls: "açaí places", texmex_restaurant: "Tex-Mex restaurants", barbecue_restaurant: "barbecue places", taco_restaurant: "taquerias and taco shops",
  afghani_restaurant: "Afghan restaurants", yemenite_restaurant: "Yemeni restaurants", nepalese_restaurant: "Nepali restaurants", laotian_restaurant: "Lao restaurants", argentine_restaurant: "Argentinian restaurants",
  cajun_and_creole_restaurant: "Cajun and Creole restaurants", southern_american_restaurant: "Southern restaurants", breakfast_and_brunch_restaurant: "breakfast and brunch places", chicken_wings_restaurant: "wing places",
  doner_kebab_restaurant: "kebab shops", fish_and_chips_restaurant: "fish and chip shops", chicken_restaurant: "chicken places", burger_restaurant: "burger places", pizza_restaurant: "pizza places", asian_fusion_restaurant: "Asian fusion restaurants",
  middle_eastern_restaurant: "Middle Eastern restaurants", puerto_rican_restaurant: "Puerto Rican restaurants", sri_lankan_restaurant: "Sri Lankan restaurants", west_african_restaurant: "West African restaurants",
  rotisserie_chicken_restaurant: "rotisserie chicken places", hot_dog_restaurant: "hot dog places", dim_sum_restaurant: "dim sum restaurants", gluten_free_restaurant: "gluten-free restaurants", waffle_restaurant: "waffle places" };
const PLAIN = /^(seafood|sushi|ramen|poke|soup|buffet|vegan|vegetarian|kosher|halal|falafel|dumpling|empanada|wrap|cheesesteak|sandwich|bagel|donut|dessert|gelato|ice|frozen|shaved)/;
const kindWords = (t) => TAX[t] || (PLAIN.test(t) ? t : cap(t)).replace(/_/g, " ").replace(/(restaurant|shop|house|bar)$/, "$1s");
/* The first kind behind a guide, in the plural: "ramen restaurants" for ramen, "taquerias and taco shops" for tacos. */
const kindWord = (g) => { const s = FILE.guides[g]; return s && s.kinds && s.kinds[0] ? kindWords(s.kinds[0]) : ""; };
/* "ramen restaurants"; "places with birria or birrieria in the name". `x` is the guide with its card and numbers. */
/* The words its places really have in their names, as places/dish-stats.py found them. */
const or = (v) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} or ${v[v.length - 1]}` : v[0]);
const PROPER = /\b(philly|chicago|nashville|new york|brooklyn|korean|cuban[oas]*|jamaican|lanzhou|xi'?an|italian|oaxaca|oaxaque\S+|cajun|baja|ensenada|maine|portillo's|al's|johnnie's|lou malnati's|giordano's|luke's lobster|hattie b's|roscoe's|bonchon|kyochon|pelicana|din tai fung|haidilao|mochinut|udupi|saravana+|bibibop|wingstop|smashburger|hong kong|szechuan|sichuan)\b/g;
const inName = (w) => w.replace(PROPER, (m) => m.replace(/(^|[ -])([a-z])/g, (_, a, b) => a + b.toUpperCase())).replace(/\b(ny|nyc|k?-?bbq|k-bbq|xlb|ayce)\b/g, (m) => m.toUpperCase()).replace(/quen([ao])\b/, "queñ$1");
const quoted = (s, each = inName) => or([...s.w.map((w) => `“${each(w)}”`), ...(s.etc ? ["the like"] : [])]);
const EVERY_ASIAN = "Asian restaurants of every kind";
function kinds(x) {
  const s = x.S;
  if (x.s === "asian-food") return EVERY_ASIAN;
  if (x.s === "new-mexican-food") return "Mexican restaurants in New Mexico, and places elsewhere named for its food,";
  if (x.s === "meat-and-three") return "places with “meat and three” in the name, and branches of the Southern cafeteria lines,";
  if (s.by === "name") {
    const cuisine = /-food$/.test(x.s);
    const w = (n) => inName(n).replace(/(^|[ -])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    if (x.key.startsWith("diet:")) return `places ${s.kinds.length ? `listed as ${x.name} or with it in` : `with ${quoted(s)} in`} the name`;
    if (cuisine) return `places ${s.kinds.length ? `listed as ${x.name.replace(/ food$/, "")} or with it in` : `with ${quoted(s, w)} in`} the name`;
    return `places ${s.kinds.length ? `listed for ${x.name} or ` : ""}with ${quoted(s)} in the name`;
  }
  /* "Caribbean and Jamaican restaurants", not "Caribbean restaurants and Jamaican restaurants". */
  const ks = s.kinds.map(kindWords), last = (k) => k.split(" ").pop();
  return ks.length > 1 && ks.every((k) => k.includes(" ") && last(k) === last(ks[0])) ? `${and(ks.map((k) => k.slice(0, k.lastIndexOf(" "))))} ${last(ks[0])}` : and(ks);
}
/* "We count 556 ramen restaurants open across the US", or, for a food counted by name, "Across the US, 150 open places have
   “birria” in their name". */
function counted(x) {
  const k = kinds(x), n = fmt(x.S.n);
  if (x.s === "meat-and-three") return `Across the US, ${n} open places have “meat and three” in their name or belong to one of the Southern cafeteria lines, such as Piccadilly, Luby’s and S & S`;
  if (x.S.by !== "name") return `We count ${n} ${k.replace(/,$/, "")} open across the US`;
  return `Across the US, ${n} open ${k.replace(/^places listed/, "places are listed").replace(/ or with it in the name$/, " or say so in their name").replace(/ or with (“.*?) in the name$/, " or have $1 in their name").replace(/^places with (.*) in the name$/, "places have $1 in their name")}`;
}
/* The short form, for a table cell. */
const noun = (x) => (x.S.by === "name" ? `Places named for ${x.name}` : cap(x.s === "asian-food" ? "Asian restaurants" : kinds(x).replace(/,$/, "")));

/* ---- a place in another city -------------------------------------------------- */
const cellOf = ([n, kind, st, hrs, chain, slug, town, reg]) => ({ n: nameOf(n, town, !!chain), kind, st, h: spans(hrs), chain, slug, town, reg });
const mapsOf = (p) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.n} ${p.st} ${p.town} ${p.reg}`.replace(/\s+/g, " ").trim())}`;
const a = (p) => `<a href="${esc(mapsOf(p))}" rel="nofollow noopener" target="_blank"><strong>${esc(p.n)}</strong></a>`;
const cityLive = (s) => CITY.has(s) && !isParked(`/eat/${s}`);
const cityName = (s) => `${CITY.get(s).c}, ${CITY.get(s).r}`;

/* ---- the pick: above the fold --------------------------------------------------- */
const app = (craving) => `/#craving=${encodeURIComponent(craving)}&go=1`;
const short = (t) => t.split(/\s*[,(:]|\s+or\s|\s+and\s(?=[a-z]+$)/)[0].trim();
/* A style as something to search for: "Tonkotsu ramen", "Mole negro". */
function craving(x, st) {
  const L = x.card.layout, base = L === "kitchen" ? short(st.when.replace(/^(a|an|the|whatever is|whatever|whole)\s+/i, "")) : short(st.name);
  if (!base || base.length > 24) return "";
  if (L === "kitchen" || L === "rare") return cap(base);
  if (L === "diet") return x.chip ? `${x.chip} ${KEEP.test(base) ? base : base.toLowerCase()}` : "";
  const word = x.name.replace(/ (food|pizza)$/, "").split(" ").pop().replace(/s$/, "").toLowerCase();
  return cap(base.toLowerCase().includes(word) ? base : `${base} ${x.name}`);
}
function pickHtml(x, { ask, btn, q }) {
  const chips = [...new Set(x.card.styles.map((s) => craving(x, s)).filter((c) => c && c.length <= 34))].slice(0, 4);
  return `
      <div class="ss-pick">
        <p class="ss-pick__q">${esc(ask)}</p>
        <p class="ss-pick__go"><a class="ss-btn" href="${esc(app(q || x.n))}">${esc(btn)}</a></p>${chips.length ? `
        <p class="ss-pick__or"><span>Or go straight to</span> ${chips.map((c) => `<a class="pill" href="${esc(app(c))}">${esc(c)}</a>`).join(" ")}</p>` : ""}
      </div>`;
}

/* Style names that keep their capital mid-sentence: places and peoples. */
const KEEP = /^(Texas|Carolina|Memphis|Kansas|St\.|Saint|Alabama|Detroit|New|Chicago|Neapolitan|Roman|Sicilian|Grandma|California|Nashville|Buffalo|Korean|Japanese|Chinese|Thai|Viet|Indian|Mexican|Cuban|Greek|Turkish|Lebanese|Israeli|Persian|Polish|German|French|Italian|Spanish|Portuguese|Peruvian|Filipino|Hawaiian|Cajun|Creole|Louisiana|Maryland|Maine|Connecticut|Boston|Philadelphia|Baja|Oaxaca|Jalisco|Sinaloa|Yucatan|Isan|Punjab|Tamil|Hyderabad|Gujarat|Sichuan|Cantonese|Shanghai|Xi'an|Hong|Taiwan|Hanoi|Saigon|Hue|Vietnamese|American|Southern|Northern|Belgian|Dutch|Danish|Liege|Tampa|Miami|Colombian|Venezuelan|Salvadoran|Honduran|Argentine|Trinidad|Jamaican|Haitian|Dominican|Puerto|Pacific|Atlantic|Gulf|Dungeness|Alaskan|Manhattan|Rhode|English|Scottish|Irish|British|Tex-Mex|Sonoran|Santa|Szechuan|Mandarin|Mediterranean|Middle|South|North|East|West|Hainanese|Tokyo|Osaka|Kyoto|Kansai|Hiroshima|Nikkei|Italian-American)\b/;

/* ---- the tables -------------------------------------------------------------------- */
const table = (cols, rows) => `
      <table class="tbl">
        <thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>
${rows.map((r) => `          <tr><th scope="row">${r[0]}</th>${r.slice(1).map((v, i) => `<td data-label="${esc(cols[i + 1])}">${v}</td>`).join("")}</tr>`).join("\n")}
        </tbody>
      </table>`;
const section = (h, intro, inner) => (inner ? `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${inner}` : "");
/* Card text: curly quotes, and a capital first letter, inside a quotation too. */
const typo = (t) => String(t).replace(/(^|[\s(])"/g, "$1“").replace(/"/g, "”").replace(/'/g, "’");
const say = (t) => esc(typo(t).replace(/^(“?)([a-zà-ÿ])/, (m, q, c) => q + c.toUpperCase()));

function rubric(x, { h, intro, cols }) {
  return section(h, intro, table(cols, x.card.checks.map((r) => [esc(typo(r[0])), say(r[1]), say(r[2])])));
}
/* The styles side by side. The last column names a real place that says the style in its own name, where most rows have
   one; otherwise there is no such column. */
function matrix(x, { h, intro, cols, named = "One named for it" }) {
  const st = x.card.styles, ex = st.map((_, i) => (x.S && x.S.st[i] ? x.S.st[i][1] : []).map(cellOf));
  const used = new Set(), one = ex.map((ps) => { const p = ps.find((q) => !used.has(q.n)); if (p) used.add(p.n); return p; });
  const found = one.filter(Boolean).length, where = found >= 3 || (found === 2 && st.length <= 3);
  const town = (p) => (p.slug && cityLive(p.slug) && CITY.get(p.slug).c === p.town ? `<a href="/eat/${p.slug}">${esc(p.town)}, ${esc(p.reg)}</a>` : `${esc(p.town)}, ${esc(p.reg)}`);
  x.named = one.filter(Boolean);
  const rows = st.map((s, i) => [
    s.to && x.has(s.to) ? `<a href="/food/${s.to}">${esc(s.name)}</a>` : esc(s.name), say(s.what), ...(cols.length > 2 ? [s.when ? say(s.when) : "&nbsp;"] : []),
    ...(where ? [one[i] ? `${a(one[i])}, ${town(one[i])}` : "&nbsp;"] : [])]);
  /* With only one or two, a sentence instead of a column of blanks. */
  const tail = !where && found ? `
      <p>${found === 1 ? "One place that says so" : "Two places that say so"} in the name: ${one.map((p, i) => (p ? `${a(p)} in ${town(p)} (${esc(st[i].name.charAt(0).toLowerCase() === st[i].name.charAt(0) ? st[i].name : KEEP.test(st[i].name) ? st[i].name : st[i].name.charAt(0).toLowerCase() + st[i].name.slice(1))})` : "")).filter(Boolean).join(" and ")}.</p>` : "";
  return section(h, intro, table([...cols, ...(where ? [named] : [])], rows) + tail);
}
const wrong = (x, { h, intro }) => section(h, intro, `
      <ul>
        ${x.card.wrong.map((t) => `<li>${esc(typo(t))}</li>`).join("\n        ")}
      </ul>`);

/* ---- prices, as the places put it --------------------------------------------------- */
function price(x, { h }) {
  if (!x.S || x.S.by === "via") return "";
  const p = x.S.price, n = p.reduce((s, v) => s + v, 0), A = ALL.price, N = A.reduce((s, v) => s + v, 0);
  if (n < 20) return "";
  const cheap = p[0] / n, dear = (p[2] + p[3]) / n, C = A[0] / N, D = (A[2] + A[3]) / N;
  const lead = cheap >= 1.5 * C ? `Cheaper than most: ${share(p[0], n)} call themselves $, against ${share(A[0], N)} of all places to eat.`
    : dear >= 1.5 * D ? `Dearer than most: ${share(p[2] + p[3], n)} call themselves $$$ or $$$$, against ${share(A[2] + A[3], N)} of all places to eat.`
    : dear <= 0.5 * D ? `Rarely expensive: ${share(p[2] + p[3], n)} call themselves $$$ or more, against ${share(A[2] + A[3], N)} of all places to eat.`
    : cheap <= 0.5 * C ? `Rarely the cheapest meal around: ${share(p[0], n)} call themselves $, against ${share(A[0], N)} of all places to eat.`
    : `Priced much like everything else: ${share(p[1], n)} call themselves $$, against ${share(A[1], N)} of all places to eat.`;
  return section(h, esc(lead), `${table(["", "$", "$$", "$$$", "$$$$"], [[esc(noun(x)), ...p.map((v) => share(v, n))], ["All places to eat", ...A.map((v) => share(v, N))]])}
      <p class="note">From the ${fmt(n)} that put a price sign on their own site. The sign is theirs, not a dollar amount.</p>`);
}

/* Foods someone might want before noon, where "almost none open early" is news. */
const MORNING = new Set(["pho", "congee", "menudo", "pozole", "bun-bo-hue", "soup", "tacos", "dim-sum", "tamales", "burritos", "chicken-and-waffles", "crepes", "sandwiches", "deli", "waffles", "boba", "smoothies", "matcha", "banh-mi", "filipino-food", "taiwanese-food"]);

/* ---- hours: only what sets this food apart ------------------------------------------- */
function hourFacts(x) {
  if (!x.S || x.S.by === "via") return [];
  const h = x.S.h, A = ALL.h;
  if (h.n < 20) return [];
  const f = [], r = (k, n = h.n, m = A.n) => [h[k] / n, A[k] / m];
  const odd = ([p, q], d = 0.1) => (p >= q * 1.6 && p - q >= 0.04 ? 1 : q - p >= d ? -1 : 0);
  const add = (k, w, t) => f.push([w, t]);
  const e = r("early"), l = r("late"), s3 = r("shut3"), g = r("gap"), mon = r("mon", h.monk, A.monk), sun = [1 - h.sun / h.sunk, 1 - A.sun / A.sunk], all = r("all");
  if (all[0] >= 0.05 && all[0] > all[1] * 1.6) add("all", "Round the clock", `${share(h.all, h.n)} never close, against ${share(A.all, A.n)} of all places.`);
  if (odd(e) > 0) add("early", "Mornings", `${share(h.early, h.n)} are open by 8 AM, against ${share(A.early, A.n)} of all places.`);
  if (odd(e) < 0 && e[0] < 0.08 && MORNING.has(x.s)) add("early", "Mornings", `Almost none open early: ${share(h.early, h.n)} are open by 8 AM.`);
  if (odd(s3, 9) > 0) add("shut3", "Afternoons", `${share(h.shut3, h.n)} have shut for the day by 3 PM, against ${share(A.shut3, A.n)} of all places.`);
  if (g[0] >= 0.05 && g[0] > g[1] * 1.5) add("gap", "Mid-afternoon", `${share(h.gap, h.n)} close between lunch and dinner, against ${share(A.gap, A.n)} of all places. Check before a 3 PM meal.`);
  if (odd(l) > 0) add("late", "Late", `${share(h.late, h.n)} stay open to 11 PM or later most nights, against ${share(A.late, A.n)} of all places.`);
  if (odd(l) < 0) add("late", "Late", `Go early. ${h.late ? `Only ${share(h.late, h.n)} are open to 11 PM most nights` : "None of them posts hours to 11 PM most nights"}, against ${share(A.late, A.n)} of all places.`);
  if (mon[0] >= 0.1 && mon[0] > mon[1] * 1.4) add("mon", "Mondays", `${share(h.mon, h.monk)} are closed, against ${share(A.mon, A.monk)} of all places.`);
  if (sun[0] >= 0.1 && sun[0] > sun[1] * 1.4) add("sun", "Sundays", `${share(h.sunk - h.sun, h.sunk)} are closed, against ${share(A.sunk - A.sun, A.sunk)} of all places.`);
  return f;
}
function hours(x, { h }) {
  const f = hourFacts(x);
  if (!f.length) return "";
  const u = x.S.h;
  return section(h, `The usual day runs ${esc(clock(u.op))} to ${esc(clock(u.cl))}, going by the ${fmt(u.n)} that post their hours. What to know beyond that:`, `
      <ul>
        ${f.map(([w, t]) => `<li><strong>${esc(w)}.</strong> ${esc(t)}</li>`).join("\n        ")}
      </ul>`);
}

/* ---- where --------------------------------------------------------------------------- */
function placeLine(p, withTown) {
  const bits = [p.st, withTown ? `${p.town}, ${p.reg}` : ""].filter(Boolean).join(", ");
  return `<li>${a(p)}<br><span class="addr">${esc(bits)}</span>${p.h ? `<br><span class="hrs">${esc(hoursLine(p.h))}</span>` : ""}</li>`;
}
/* The cities with the most, and the ones with far more than their size explains, each with a place to start. */
function cities(x, { h, hi = "Where it is a local habit", first = "most" }) {
  const s = x.S;
  if (!s) return "";
  x.shown = [];
  if (s.by === "via") {
    h = `Where to find ${x.name}`;
    const up = (s.up || []).filter((g) => x.has(g) && g !== x.s);
    return section(h, `Few places put ${esc(x.name)} in their name, so look at ${esc(kinds(x))}: we count ${fmt(s.n)} open across the country.${up.length ? ` ${up.length > 1 ? `The <a href="/food/${up[0]}">${esc(x.nameOf(up[0]))}</a> and <a href="/food/${up[1]}">${esc(x.nameOf(up[1]))}</a> guides list` : `The <a href="/food/${up[0]}">${esc(x.nameOf(up[0]))}</a> guide lists`} the cities with the most.` : ""}`, " ");
  }
  const top = s.top.filter(([c]) => cityLive(c)), more = s.hi.filter(([c]) => cityLive(c)).slice(0, 7);
  const n = `${esc(counted(x))}${s.ind < s.n && s.n >= 40 ? (s.ind >= 0.985 * s.n ? "; nearly all are independent" : `; ${share(s.ind, s.n)} are not part of a chain`) : ""}.`;
  if (s.few && s.few.length && (s.n <= 40 || top.length < 4)) {
    const ps = s.few.map(cellOf);
    x.shown = ps;
    return section(h, `${n} ${s.few.length === s.n ? "That is few enough to print them all, by state." : "Some of them, by state:"}`, `
      <ul class="spots">
        ${ps.map((p) => placeLine(p, true)).join("\n        ")}
      </ul>`);
  }
  if (top.length < 2 && more.length < 2) return s.by === "name" && s.n < 40 ? "" : section(h, n, " ");
  const pills = top.length >= 2 ? `
      <h3>The most</h3>
      <p class="pills">
        ${top.map(([c, k]) => `<a class="pill" href="/eat/${c}">${esc(cityName(c))} <span class="ct">${fmt(k)}</span></a>`).join("\n        ")}
      </p>` : "";
  const habit = more.length >= 2 ? `
      <h3>${esc(hi)}</h3>
      <p>${vary({ slug: x.s }, "hi", ["Cities with far more of it than their size explains, and a place to start in each.", "Set against how many places to eat each city has, these stand out. One name to start with in each.", "More than their size explains, with one place in each to begin with."])}</p>
      <ul class="spots">
        ${more.map(([c, k, t]) => {
    const p = (s.ex[c] || []).map(cellOf)[0];
    if (p) x.shown.push(p);
    return `<li><a href="/eat/${c}"><strong>${esc(cityName(c))}</strong></a> <span class="go">${fmt(k)} places, ${t >= 10 ? fmt(Math.round(t)) : t} times the national share</span>${p ? `<br><span class="addr">${a(p)}, ${esc(p.st)}</span>${p.h ? `<br><span class="hrs">${esc(usual(p.h) || hoursLine(p.h))}</span>` : ""}` : ""}</li>`;
  }).join("\n        ")}
      </ul>` : "";
  if (!habit) x.shown = top.map(([c]) => (s.ex[c] || []).map(cellOf)[0]).filter(Boolean).slice(0, 5);
  const start = !habit && x.shown.length ? `
      <h3>A few to start with</h3>
      <ul class="spots">
        ${x.shown.map((p) => placeLine(p, true)).join("\n        ")}
      </ul>` : "";
  return section(h, n, (first === "habit" ? habit + pills + start : pills + habit + start) + campuses(x));
}
/* The campuses with the most of a food inside a 20-minute walk, from the walking counts on their own pages. */
const BY_CAMPUS = new Map();
for (const [key, p] of Object.entries(R.AROUND.pages)) {
  if (!key.startsWith("campus/") || p.how !== "w20" || isParked(`/${key}`)) continue;
  for (const [, n, g] of p.cu) if (g && n >= 3) BY_CAMPUS.set(g, [...(BY_CAMPUS.get(g) || []), [key.slice(7), n]]);
}
const CAMPUS = new Map(CAMPUSES.map((c) => [c.s, c]));
/* In full: on a national page "HU" could be Howard, Harvard or Hampton. */
const campusName = (c) => c.n.split(";")[0].replace(/-Main Campus$| at [A-Z][a-z]+ Campus$/, "").replace(/^The (?=University)/, "");
function campuses(x) {
  const top = (BY_CAMPUS.get(x.s) || []).filter(([s]) => CAMPUS.has(s)).sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0])).slice(0, 10);
  return top.length < 4 ? "" : `
      <h3>Campuses with the most inside a 20-minute walk</h3>
      <p class="pills">
        ${top.map(([s, n]) => `<a class="pill" href="/campus/${s}">${esc(campusName(CAMPUS.get(s)))} <span class="ct">${fmt(n)}</span></a>`).join("\n        ")}
      </p>`;
}
const countNote = (x) => (x.S ? `
      <p class="note">Places are counted from <a href="https://overturemaps.org/" rel="nofollow noopener">Overture Maps</a> open data, ${MONTH}, after checking that each is open (<a href="/about/data">how we check and count</a>). A place is given as an example because of its name or its kind, not because we ate there.</p>` : "");

/* ---- the same places, for search engines ------------------------------------------------ */
const ldOf = (p, type) => ({ "@type": type, name: p.n, address: { "@type": "PostalAddress", streetAddress: p.st, addressLocality: p.town, addressRegion: p.reg, addressCountry: "US" } });
function placesLd(x, type = "Restaurant") {
  const ps = [...(x.shown || []), ...(x.named || [])].filter((p, i, all) => all.findIndex((q) => q.n === p.n && q.st === p.st) === i).slice(0, 12);
  return ps.length < 2 ? null : { "@type": "ItemList", name: `Places to find ${x.what || x.name}`, numberOfItems: ps.length, itemListElement: ps.map((p, i) => ({ "@type": "ListItem", position: i + 1, item: ldOf(p, type) })) };
}

/* The guide with its card and its numbers. `name` reads mid-sentence; `has` and `nameOf` know the other guides. */
function guide(x, { name, key = x.s, has, nameOf: nm, what, chip }) {
  const card = CARDS.get(key);
  return card ? { ...x, name, key, what, chip, card, S: FILE.guides[key] || null, has, nameOf: nm } : null;
}

module.exports = { guide, pickHtml, rubric, matrix, wrong, price, hours, cities, countNote, placesLd, section, short, craving, kinds, noun, num, low, CARDS, STATS: FILE.guides, kindWord, MONTH, vary };
