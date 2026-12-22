/* Purpose-built venue pages (data/revive.json).
 *
 * The shared venue template gives a stadium, a hospital and a museum the same
 * page: a list by distance, a map, a comparison, questions. These formats are
 * built around why someone is going there instead, so each is a different kind
 * of page, not the same page with other names in it:
 *
 *   gameday  stadiums, arenas, ballparks   sides of the venue, before, after, groups
 *   visitor  hospitals                     shortest walks, the wait, carry-back, a break
 *   dayout   museums, zoos, landmarks      a day as a timeline
 *   inside   malls, casinos                inside the building against the streets around it
 *   travel   airports, cruise ports        towns around it, a last local meal
 *   gateway  parks, resorts, tracks        the towns to eat in, town by town
 *   show     concert venues, theaters      walking time to the doors
 *   timebox  convention centers, stations  by how much time you have
 *
 * A venue with little within a 10-minute walk (an amphitheater by the
 * highway, a spring training park) is a drive, not a walk, and its page is
 * laid out for the drive: by town and direction rather than walking bands.
 * Every other section is built from the listings and appears only when they
 * support it (diets, breakfast, a picnic, a busy food street), so two pages
 * of one format differ as their places do. Numbers come from every listing
 * (data/venue-guides.json counts them all, by distance band, by town, by
 * side), and the lists from the closest 150. Nothing here ranks a place by
 * quality: the data has names, categories, addresses and distances, and
 * nothing about taste, price, ratings or opening hours.
 */
const { esc, isParked } = require("./page");
const { mapsLink, spotsLd, sourceNote } = require("./nearby");
const { chainName, onStreet } = require("./map");

const fmt = (n) => n.toLocaleString("en-US");
const r1 = (x) => Math.round(x * 10) / 10;
const dist = (mi) => (r1(mi) < 0.1 ? "under 0.1 miles" : `${r1(mi)} ${r1(mi) === 1 ? "mile" : "miles"}`);
/* Straight-line distance at about 3 miles an hour; streets make it longer. */
const mins = (mi) => Math.max(1, Math.round(mi * 20));
const count = (n, one, many = `${one}s`) => (n === 0 ? `no ${many}` : `${fmt(n)} ${n === 1 ? one : many}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const milesWord = (r) => (r === 1 ? "a mile" : `${r} miles`);
const isAre = (n) => (n === 1 ? "is" : "are");

/* A venue is a walk, not a drive, when half a mile holds at least 8 places to
   eat and a mile at least 25: enough to fill a page with places on foot. */
const WALKABLE = 8;
const walkable = (B) => B(0.5) >= WALKABLE && B(1) >= 25;

/* Kinds of food, from the listings' categories. */
const COFFEE = new Set(["Coffee", "Bakery", "Donuts", "Bagels", "Breakfast & brunch", "Pancakes", "Waffle"]);
const SWEET = new Set(["Dessert", "Ice cream", "Frozen yogurt", "Gelato", "Chocolate", "Cupcakes", "Shaved ice",
  "Macaron Shop", "Pie Shop", "Açaí bowls", "Pretzels", "Donuts"]);
const QUICK = new Set(["Sandwiches", "Deli", "Pizza", "Burgers", "Hot dogs", "Chicken", "Wings", "Tacos", "Salad",
  "Poke", "Cheesesteak", "Falafel", "Kebabs", "Empanada", "Dumpling", "Health food", "Bagels", "Soup"]);
const SHARE = new Set(["Pizza", "Barbecue", "Wings", "Tacos", "Mexican", "Tex-Mex", "Chicken", "Buffet", "Dim sum",
  "Tapas", "Korean", "Hot dogs"]);
const BREAKFAST = new Set(["Breakfast & brunch", "Diner", "Bagels", "Donuts", "Pancakes", "Waffle", "Bakery"]);
const PICNIC = new Set(["Deli", "Sandwiches", "Bakery", "Bagels"]);
const DIET = new Set(["Vegan", "Vegetarian", "Halal", "Kosher", "Gluten Free"]);
const isCoffee = (p) => COFFEE.has(p.c);
const isSweet = (p) => SWEET.has(p.c);
const isQuick = (p) => QUICK.has(p.c);
const isShare = (p) => SHARE.has(p.c);
const isSit = (p) => !!p.c && !COFFEE.has(p.c) && !SWEET.has(p.c) && !QUICK.has(p.c) && !DIET.has(p.c) && p.c !== "Cafeteria";

/* "pizza", but "Mexican": a category as it reads inside a sentence. */
const GENERIC = new Set(["Pizza", "Coffee", "Bakery", "Burgers", "Sandwiches", "Bar & grill", "Ice cream", "Seafood",
  "Steakhouse", "Barbecue", "Sushi", "Deli", "Breakfast & brunch", "Diner", "Dessert", "Chicken", "Gastropub", "Donuts",
  "Tacos", "Bagels", "Buffet", "Chocolate", "Salad", "Wings", "Hot dogs", "Comfort food", "Soul food", "Tapas", "Poke",
  "Vegetarian", "Frozen yogurt", "Health food", "Ramen", "Vegan", "Pancakes", "Cupcakes", "Shaved ice", "Halal",
  "Pretzels", "Gelato", "Dim sum", "Soup", "Cafeteria", "Bistro", "Fish & chips", "Cheesesteak", "Açaí bowls",
  "Fondue", "Kosher", "Kebabs", "Falafel", "Dumpling", "Pie Shop", "Macaron Shop", "Empanada", "Waffle", "Brasserie"]);
const catWord = (c) => (GENERIC.has(c) ? c.toLowerCase() : c === "Gluten Free" ? "gluten-free" : c);
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const catList = (pairs) => andList(pairs.map(([c, k]) => `${catWord(c)} (${k})`));
/* "Atlanta, College Park, East Point and 2 other towns". */
const townsWord = (tl) => (tl.length > 3
  ? `${tl.slice(0, 3).map((t) => t.t).join(", ")} and ${count(tl.length - 3, "other town")}`
  : andList(tl.map((t) => t.t)));
/* "most often pizza", or "pizza and Mexican, tied" when the top two match. */
const commonest = (cs) => (cs.length > 1 && cs[1][1] === cs[0][1]
  ? `${esc(catWord(cs[0][0]))} and ${esc(catWord(cs[1][0]))} come up most, tied`
  : `most often ${esc(catWord(cs[0][0]))}`);
const catsOf = (ps) => [...new Set(ps.filter((p) => p.c).map((p) => catWord(p.c)))];

/* "the Museum of Modern Art", "the Port of Palm Beach", but "Fenway Park",
   "Zoo Atlanta", "Ripley's Aquarium" and "MoMA": the article a name takes
   inside a sentence. */
const THE = {
  museum: /./, zoo: /^(?!Zoo\b)/, aquarium: /./, garden: /Garden\b/,
  convention: /Center|Centre|Hall|Complex/, fairground: /Fairgrounds?|Expo|Exposition|Center/,
  cruiseport: /Terminal|^Port of|Pier/, concert: /Theat|Hall|Center|Centre|Amphitheat|Auditorium|Pavilion|Ballroom|Bowl/,
};
function nameIn(name, kind) {
  if (/^The /.test(name)) return `the ${name.slice(4)}`;
  if (!/[a-z]{3}/.test(name) || /^\S+['’]s\b/.test(name) || !/\s/.test(name)) return name;
  return THE[kind] && THE[kind].test(name) ? `the ${name}` : name;
}

/* Compass side of the venue a place is on (as data/venue-guides.json counts them). */
function bearing(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const SIDES = ["north", "east", "south", "west"];
const sideOf = (c, p) => SIDES[Math.round(bearing(c, p) / 90) % 4];
/* "3333 Bristol St Ste 2601" and "3333 Bristol Street" are one address (as data/venue-guides.json keys them). */
const addrKey = (st) => {
  const m = /^\s*(\d+[A-Za-z]?)\s+(?:[NSEW]\.?\s+)?([A-Za-z0-9]+)/.exec(st || "");
  return m ? `${m[1]} ${m[2].toLowerCase()}` : "";
};

/* The commonest categories in a set of places. */
function kinds(rows, n = 3) {
  const by = new Map();
  for (const p of rows) if (p.c) by.set(p.c, (by.get(p.c) || 0) + 1);
  return [...by.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

/* ---- markup ----------------------------------------------------------------- */

/* "NEW ORLEANS" and "new orleans" as "New Orleans". */
const townCase = (t) => (t && (t === t.toUpperCase() || t === t.toLowerCase()) ? t.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : t);
const guideHref = (g) => (g.startsWith("diet:") ? `/diet/${g.slice(5)}` : `/food/${g}`);
function li(p) {
  const kind = !p.c ? "" : p.g && !isParked(guideHref(p.g))
    ? ` <a class="pill pill--sm" href="${guideHref(p.g)}">${esc(p.c)}</a>`
    : ` <span class="pill pill--sm pill--plain">${esc(p.c)}</span>`;
  return `<li><a href="${mapsLink(p)}" rel="nofollow noopener" target="_blank"><strong>${esc(p.n)}</strong></a>${kind} · ${dist(p.mi)}` +
    `<br><span class="addr">${esc([p.st, townCase(p.loc)].filter(Boolean).join(", "))}${p.chain ? " · chain" : ""}</span></li>`;
}
/* Every place a page lists, in order, for its map and its ItemList. */
const shownRows = [];
const track = (rows) => { for (const p of rows) if (!shownRows.includes(p)) shownRows.push(p); return rows; };
const list = (rows) => (rows.length ? `
      <ul class="spots">
        ${track(rows).map(li).join("\n        ")}
      </ul>` : "");
/* The first cell of each row is its label. On a phone the rows stack into
   small cards (page.js), each value labelled from its column's heading. */
const table = (head, rows) => `
      <table class="tbl vf-tbl">
        <thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows.map((r) => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((c, i) =>
            `<td data-label="${head[i + 1].replace(/<[^>]+>/g, "")}">${c}</td>`).join("")}</tr>`).join("\n          ")}
        </tbody>
      </table>`;
const placeLink = (p) => `<a href="${mapsLink(track([p])[0])}" rel="nofollow noopener" target="_blank">${esc(p.n)}</a>`;
const section = (h, p, body = "") => `
      <h2>${h}</h2>${p ? `
      <p>${p}</p>` : ""}${body}`;

/* ---- what a page can say, given x ------------------------------------------
 * x: v, one ("ballpark"), who (short name), the ("the hospital"), name / Name
 * (its full name inside / at the start of a sentence), rows (closest first),
 * G (data/venue-guides.json), B(mi) (exact count within mi), sc, mapFrom. */

/* Places matching `test` within `hi` miles, closest first, skipping ones
   already listed on the page unless there are too few others. */
function pick(x, test, max, hi = Infinity, lo = -1, { fresh = true } = {}) {
  const all = x.rows.filter((p) => p.mi > lo && p.mi <= hi && test(p));
  const unseen = all.filter((p) => !shownRows.includes(p));
  return (fresh && unseen.length >= Math.min(3, max) ? unseen : all).slice(0, max);
}
/* How far the closest 150 reach: a count of the rows inside that is every place there. */
const reach = (x) => (x.rows.length >= x.G.n ? Infinity : x.rows[x.rows.length - 1].mi);
const exactly = (x, test, hi) => (hi < reach(x) ? x.rows.filter((p) => p.mi <= hi && test(p)).length : null);

function towns(G) {
  return (G.towns || []).map(([t, r, k, d, cs]) => ({ t, r, k, d, cs }));
}
const sameTown = (t) => (p) => (p.loc || "").toLowerCase() === t.t.toLowerCase() && (p.reg || "").toUpperCase() === t.r;
function townTable(x, head) {
  return table(["Town", head, `Within ${milesWord(x.G.r)}`, "Commonest kinds"],
    towns(x.G).slice(0, 8).map((t) => [`${esc(t.t)}, ${esc(t.r)}`, dist(t.d), fmt(t.k), t.cs.length ? esc(catList(t.cs.slice(0, 2))) : "—"]));
}

function dietSection(x, where) {
  const ps = pick(x, (p) => DIET.has(p.c), 6, x.G.r, -1, { fresh: false });
  if (ps.length < 2) return "";
  const labels = catsOf(ps);
  const k = exactly(x, (p) => DIET.has(p.c), x.G.r);
  return section(`${cap(andList(labels))} ${where}`,
    `${k ? `${count(k, "place")} within ${milesWord(x.G.r)} ${k === 1 ? "is" : "are"} listed as ${andList(labels)}. ` : ""}The closest ${ps.length},
        with a link to Savor Scout's guide for each diet:`, list(ps));
}

/* The busiest food street around the venue that the closest 150 reach. */
function streetSection(x, heading) {
  const sts = (x.sc.st || []).filter(([, n]) => n >= 5);
  const i = sts.findIndex(([st]) => onStreet(x.rows, st).length >= 3);
  if (i < 0) return "";
  const [st, n] = sts[i];
  const ps = onStreet(x.rows, st).slice(0, 4);
  return section(heading.replace("{street}", esc(st)),
    `${esc(st)} has ${n} of the ${fmt(x.sc.n)} places to eat within ${milesWord(x.sc.r)} of ${esc(x.the)}, ${
      i === 0 ? "more than any other street" : i === 1 ? `second only to ${esc(sts[0][0])}` : `behind ${esc(andList(sts.slice(0, i).map(([s]) => s)))}`}.
        The closest ${ps.length} on it:`, list(ps));
}

function breakfastSection(x, heading, hi, where = null) {
  const ps = pick(x, (p) => BREAKFAST.has(p.c) && (!where || where(p)), 5, hi);
  if (ps.length < 3) return "";
  const k = where ? null : exactly(x, (p) => BREAKFAST.has(p.c), hi);
  return section(heading, `${k ? `${count(k, "breakfast place")}, diner${k === 1 ? "" : "s"} and bakeries within ${milesWord(hi)}. ` : ""}${
    cap(andList(catsOf(ps)))}, closest first. Check opening times before you go.`, list(ps));
}

function picnicSection(x, heading, hi, note = "") {
  const ps = pick(x, (p) => PICNIC.has(p.c), 5, hi);
  if (ps.length < 3) return "";
  return section(heading, `${cap(andList(catsOf(ps)))} within ${milesWord(hi)}: food that packs and travels.${note}`, list(ps));
}

/* The first page section that is a drive rather than a walk. */
function directionGrid(x, hi, label) {
  const near = x.rows.filter((p) => p.mi <= hi);
  const sides = SIDES.map((s) => ({ s, ps: near.filter((p) => sideOf(x.v, p) === s) })).filter((g) => g.ps.length)
    .sort((a, b) => b.ps.length - a.ps.length);
  if (sides.length < 2) return "";
  return `
      <div class="vf-grid">
        ${sides.map(({ s, ps }) => `<div class="vf-box"><h3>${cap(s)}${label}</h3><p>${count(ps.length, "place")} within ${milesWord(hi)}${
          hi < reach(x) ? "" : " on this list"}</p>${list(ps.slice(0, 3))}</div>`).join("\n        ")}
      </div>`;
}

/* Exact counts within a mile on each side, with the closest few on each. */
function sideGrid(x, label = "") {
  const { G, v } = x;
  if (!G.sides) return "";
  const sides = SIDES.map((s) => ({ s, k: G.sides[s] || 0, ps: x.rows.filter((p) => p.mi <= 1 && sideOf(v, p) === s) }))
    .filter((g) => g.k).sort((a, b) => b.k - a.k);
  if (sides.length < 2) return "";
  return `
      <div class="vf-grid">
        ${sides.map(({ s, k, ps }) => `<div class="vf-box"><h3>${cap(s)}${label}</h3><p>${count(k, "place")} within a mile</p>${
          ps.length ? list(ps.slice(0, 3)) : ""}</div>`).join("\n        ")}
      </div>`;
}

/* ---- the formats ------------------------------------------------------------- */

function gameday(x) {
  const { v, rows, one, G, B, name, Name } = x;
  const mile = B(1), walk = B(0.5), onFoot = walkable(B);
  const teams = v.teams ? `, home of ${v.k === "soccer" ? "" : "the "}${esc(v.teams)},` : "";
  const out = [];
  if (onFoot) {
    const sides = SIDES.map((s) => ({ s, k: G.sides[s] || 0, ps: rows.filter((p) => p.mi <= 1 && sideOf(v, p) === s) }))
      .filter((g) => g.k).sort((a, b) => b.k - a.k);
    /* Where half a mile holds more than a page can show, "before" is the
       closest quarter mile and "after" starts there. */
    const near = walk > 60 ? 0.25 : 0.5;
    if (sides.length >= 2) out.push(section(`Pick your side of the ${esc(one)}`,
      `Where you park and which gate you use decide what is close. The ${count(mile, "place")} to eat within a mile of ${esc(name)},
        by side: ${andList(sides.map(({ s, k }) => `${fmt(k)} to the ${s}`))}.`, `
      <div class="vf-grid">
        ${sides.map(({ s, k, ps }) => `<div class="vf-box"><h3>${cap(s)} side</h3><p>${count(k, "place")} within a mile</p>${list(ps.slice(0, 3))}</div>`).join("\n        ")}
      </div>`));
    const before = pick(x, () => true, 8, near);
    out.push(section(`Before the game: within a ${near === 0.25 ? "5" : "10"}-minute walk`,
      `${count(B(near), "place")} to eat ${isAre(B(near))} within ${near === 0.25 ? "a quarter mile" : "half a mile"}.${
        rows[0].mi <= 0.15 ? ` The very closest can be inside the ${esc(one)} itself, behind the gates.` : ""}`, list(before)));
    const afterSit = pick(x, isSit, 8, 1.5, near);
    const after = afterSit.length >= 3 ? afterSit : pick(x, () => true, 8, 1.5, near);
    if (after.length) out.push(section(`After the game: ${near === 0.25 ? "a quarter mile" : "half a mile"} to a mile and a half out`,
      `Far enough to be clear of the crowd leaving the ${esc(one)}: ${count(B(1.5) - B(near), "place")} in that ring.${
        afterSit.length >= 3 ? " The closest sit-down places:" : ""}`, list(after)));
    const sweet = pick(x, isSweet, 4, 1);
    if (sweet.length >= 3) out.push(section("Something sweet after", `${cap(andList(catsOf(sweet)))} within a mile.`, list(sweet)));
    out.push(streetSection(x, "The street to walk: {street}"));
  } else {
    out.push(section("Where the food is",
      `${esc(Name)} is a drive from most of its food: ${count(walk, "place")} within a 10-minute walk, ${fmt(mile)} within a mile
        and ${fmt(G.n)} within ${milesWord(G.r)}.`, towns(G).length >= 2 ? townTable(x, "Closest place") : directionGrid(x, G.r, "")));
    out.push(section("Before the game: the closest", `Measured from ${esc(x.mapFrom)}.`, list(pick(x, () => true, 8))));
    const sit = pick(x, isSit, 8);
    if (sit.length >= 3) out.push(section("After the game: somewhere to sit down", `Sit-down places within ${milesWord(G.r)}, closest first.`, list(sit)));
  }
  const group = pick(x, isShare, 6, onFoot ? 1.5 : G.r);
  if (group.length >= 3) out.push(section("Feeding a group",
    `${cap(andList(catsOf(group)))}: food that splits easily, within ${onFoot ? "a mile and a half" : milesWord(G.r)}.`, list(group)));
  out.push(dietSection(x, `near the ${one}`));
  return {
    h1: `Restaurants Near ${esc(v.n)}: Before and After the Game`,
    titles: [`Restaurants Near ${v.n}: Before and After the Game`, `Restaurants Near ${x.who}: Before and After the Game`,
      `Restaurants Near ${x.who} on Game Day`, `Restaurants Near ${x.who}`],
    desc: onFoot
      ? `${fmt(mile)} places to eat within a mile of ${v.n}, sorted for game day: by side of the ${one}, a short walk before, and farther out for after.`
      : `${fmt(G.n)} places to eat within ${milesWord(G.r)} of ${v.n}, sorted for game day: where the food is, the closest before, and a sit-down after.`,
    lede: onFoot
      ? `${esc(Name)}${teams} has ${count(mile, "place")} to eat within a mile, ${fmt(walk)} of them within a 10-minute walk.
        They are laid out here the way a game day runs: which side of the ${esc(one)} you come in on, a quick bite before, and
        somewhere a little farther out once the crowd lets out.`
      : `${esc(Name)}${teams} has ${count(G.n, "place")} to eat within ${milesWord(G.r)} but ${walk ? `only ${fmt(walk)}` : "none"} within a
        10-minute walk, so most game-day food here is a short drive or a long walk away. They are laid out for that: which town the
        food is in, the closest for before, and somewhere to sit down after.`,
    sections: out.filter(Boolean), mapAt: 1,
  };
}

function visitor(x) {
  const { v, G, B, name, Name } = x;
  const walk = walkable(B);
  const hi = walk ? 0.75 : G.r;
  const out = [];
  const shortest = pick(x, () => true, 6);
  out.push(walk
    ? section("The shortest walks", "", table(["Place", "Kind", "On foot"], shortest.map((p) =>
      [placeLink(p), esc(p.c || "—"), `about ${mins(p.mi)} min (${dist(p.mi)})`])))
    : section("The closest", `Most of the food around ${esc(x.the)} is a short drive away. Measured from ${esc(x.mapFrom)}:`,
      table(["Place", "Kind", "Distance"], shortest.map((p) => [placeLink(p), esc(p.c || "—"), dist(p.mi)]))));
  const wait = pick(x, (p) => isCoffee(p) || isSweet(p), 6, hi);
  if (wait.length) out.push(section("Coffee and something sweet for the wait",
    `${cap(andList(catsOf(wait)))} within ${walk ? "about 15 minutes on foot" : milesWord(hi)}.`, list(wait)));
  const carry = pick(x, isQuick, 6, hi);
  if (carry.length) out.push(section("Food to carry back",
    `${cap(andList(catsOf(carry)))}: things that travel to a waiting room or a break room, within ${walk ? "about 15 minutes on foot" : milesWord(hi)}.`, list(carry)));
  const sit = pick(x, isSit, 6, walk ? 1.5 : G.r);
  if (sit.length) out.push(section("A sit-down break", `For a meal away from the building: ${andList(catsOf(sit))}.`, list(sit)));
  out.push(breakfastSection(x, "Before an early shift", walk ? 1 : G.r));
  out.push(dietSection(x, `near ${x.the}`));
  const bands = (walk ? [[0.25, "Within 5 minutes on foot"], [0.5, "Within 10 minutes"], [0.75, "Within 15 minutes"], [1, "Within 20 minutes"], [1.5, "Within 30 minutes"]]
    : [[0.5, "Within half a mile"], [1, "Within a mile"], [1.5, "Within a mile and a half"], [2, "Within 2 miles"], [3, "Within 3 miles"]])
    .filter(([mi]) => mi <= G.r);
  out.push(section("How far is everything?", `Every place to eat counted, not just the ones above, by ${walk ? "time on foot" : "distance"} from ${esc(x.the)}.`,
    table(["", "Places to eat"], bands.map(([mi, t]) => [`${t}${walk ? ` (${milesWord(mi)})` : ""}`, fmt(B(mi))]))));
  return {
    h1: `Restaurants Near ${esc(v.n)}: Food for Visitors and Staff`,
    titles: [`Restaurants Near ${v.n}: Food for Visitors and Staff`, `Restaurants Near ${x.who}: For Visitors and Staff`,
      `Restaurants Near ${x.who} for Visitors`, `Restaurants Near ${x.who}`],
    desc: `Food near ${v.n} for a long day there: the ${walk ? "shortest walks" : "closest places"}, coffee for the wait, food to carry back and a sit-down break.`,
    lede: walk
      ? `${esc(Name)} has ${count(B(0.5), "place")} to eat within a 10-minute walk and ${fmt(B(1))} within a mile. This page is
        laid out for a long day there: the shortest walks first, then coffee for the wait, food you can carry back, and somewhere
        to sit down for a real break.`
      : `${esc(Name)} has ${count(B(1), "place")} to eat within a mile and ${fmt(G.n)} within ${milesWord(G.r)}${
        (G.n - B(0.5)) * 2 > G.n ? ", most of them a short drive away" : ""}. This page is laid out for a long day there: the closest first, then coffee for the wait, food you can carry
        back, and somewhere to sit down for a real break.`,
    sections: out.filter(Boolean), mapAt: 99,
  };
}

function dayout(x) {
  const { v, rows, G, B, name } = x;
  const walk = walkable(B);
  /* Outdoors, where food to carry makes sense: zoos, gardens, and attractions
     that are a pier, a boardwalk, a bridge, a monument, a beach or a park. */
  const outdoor = ["zoo", "garden", "natpark"].includes(v.k)
    || (v.k === "attraction" && /\b(Pier|Boardwalk|Bridge|Monument|Beach|Park)\b/.test(v.n));
  const caps = walk ? [0.75, 0.5, 1, 1] : [G.r, G.r, G.r, G.r];
  const steps = [
    ["Morning", "coffee or breakfast on the way in", pick(x, isCoffee, 4, caps[0])],
    ["Midday", "a quick lunch close by", pick(x, isQuick, 4, caps[1])],
    ["Afternoon", "something sweet", pick(x, isSweet, 4, caps[2])],
    ["Evening", "dinner if you stay", pick(x, isSit, 4, caps[3])],
  ].filter((s) => s[2].length);
  const out = [];
  if (steps.length >= 2) out.push(section(`A day at ${esc(name)}, meal by meal`, walk ? "" : `Most of it is a short drive away, so the
        distances are from ${esc(x.mapFrom)}.`, `
      <ol class="vf-time">
        ${steps.map(([t, what, ps]) => `<li><h3>${t}: ${what}</h3>${list(ps)}</li>`).join("\n        ")}
      </ol>`));
  const hour = pick(x, () => true, 6, 0.25);
  out.push(hour.length
    ? section("Only have an hour?", `${count(B(0.25), "place")} to eat ${isAre(B(0.25))} within about 5 minutes on foot of ${esc(x.the)}${
      B(0.25) > hour.length ? `. ${hour.length === 6 ? "Six" : cap(count(hour.length, "other"))} not listed above` : ""}:`, list(hour))
    : section(`Closest to ${esc(x.the)}`, `Nothing is within 5 minutes on foot; ${count(B(1), "place")} ${isAre(B(1))} within a mile. The closest:`,
      list(pick(x, () => true, 4, Infinity, -1, { fresh: false }))));
  if (outdoor) out.push(picnicSection(x, "Food for a picnic", walk ? 1 : G.r, ["zoo", "garden"].includes(v.k)
    ? ` If you plan to take it in, check ${esc(x.the)}'s rules on outside food first.` : ""));
  if (walk) out.push(streetSection(x, "A street to wander: {street}"));
  const cats = (G.cats || []).slice(0, 6);
  if (cats.length >= 3) out.push(section("What the neighborhood eats", `The commonest kinds of food among the ${count(G.n, "place")} within ${milesWord(G.r)}:`,
    table(["Kind", "Places", "Closest"], cats.map(([c, k]) => { const p = rows.find((q) => q.c === c); return [esc(c), fmt(k), p ? `${placeLink(p)}, ${dist(p.mi)}` : "—"]; }))));
  out.push(dietSection(x, `near ${x.the}`));
  return {
    h1: `Restaurants Near ${esc(v.n)}: Coffee, Lunch and a Treat`,
    titles: [`Restaurants Near ${v.n}: Coffee, Lunch and a Treat`, `Restaurants Near ${x.who}: Coffee, Lunch and a Treat`,
      `Restaurants Near ${x.who}: Plan Your Day`, `Restaurants Near ${x.who}`],
    desc: `A day at ${name}, meal by meal: coffee on the way in, lunch close by, something sweet after and dinner nearby. ${fmt(G.n)} places within ${milesWord(G.r)}.`,
    lede: `A visit to ${esc(name)} can fill a day, so this page is laid out as one: coffee on the way in, a quick lunch close by,
        something sweet after and dinner if you stay. ${walk ? `${count(B(1), "place")} to eat are within a mile.`
        : `${count(G.n, "place")} to eat are within ${milesWord(G.r)}, though only ${fmt(B(0.5))} within a 10-minute walk.`}`,
    sections: out.filter(Boolean), mapAt: 2,
  };
}

function inside(x) {
  const { v, rows, one, G, B, name, Name } = x;
  const [addr, addrN] = G.addr || ["", 0];
  const shared = addr && addrN >= 3;
  const isIn = shared ? (p) => addrKey(p.st) === addr : (p) => p.mi <= 0.15;
  const inn = rows.filter(isIn);
  const inN = shared ? addrN : inn.length;
  const outN = G.n - inN;
  const outRows = rows.filter((p) => !isIn(p));
  const inChains = inn.filter((p) => p.chain).length;
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const inPct = pct(inChains, inn.length), outPct = pct(G.chains - inChains, outN);
  const inCats = new Map(kinds(inn, 99));
  const inKind = kinds(inn, 1)[0];
  const outKind = (G.cats || []).map(([c, k]) => [c, k - (inCats.get(c) || 0)]).sort((a, b) => b[1] - a[1])[0];
  const out = [];
  if (inN && outN) out.push(section("Inside or around it, side by side", "",
    table(["", `Inside the ${esc(one)}`, `Around it, within ${milesWord(G.r)}`], [
      ["Places to eat", fmt(inN), fmt(outN)],
      ["Chains", `${inPct}%`, `${outPct}%`],
      ["Commonest kind", inKind ? esc(inKind[0]) : "—", outKind && outKind[1] > 0 ? esc(outKind[0]) : "—"],
      ["Within a 10-minute walk", "all of them", fmt(Math.max(0, B(0.5) - inN))],
    ]) + `
      <p>${shared ? `"Inside" means the ${count(inN, "listing")} at the ${esc(one)}'s own street address.`
        : `"Inside" means within about 250 yards of the middle of the ${esc(one)}, which is mostly the building itself.`}
        ${inPct > outPct + 5 ? "Inside leans more on chains than the streets around it." : outPct > inPct + 5
          ? "The streets around it lean more on chains than the inside does." : "Inside and out are about as chain-heavy as each other."}</p>`));
  if (inn.length) out.push(section(`Inside ${esc(name)}`,
    inn.length > 12 ? `The 12 closest to the middle of the ${esc(one)}, of ${fmt(inN)}.` : `All ${count(inN, "place")}, closest to the middle first.`,
    list(inn.slice(0, 12))));
  if (inn.length >= 8) {
    const quick = inn.filter((p) => isQuick(p) || isCoffee(p) || isSweet(p)).length, sit = inn.filter(isSit).length;
    out.push(section("Quick bite or sit-down?", `Of the ${count(inn.length, "place")} inside, ${fmt(quick)} ${isAre(quick)} coffee, sweets
        or a quick bite and ${fmt(sit)} ${isAre(sit)} sit-down kinds of food. By kind:`,
      table(["Kind", "Inside"], kinds(inn, 6).map(([c, k]) => [esc(c), fmt(k)]))));
  }
  const local = outRows.filter((p) => !p.chain).slice(0, 8);
  if (local.length) out.push(section("Around it: independent places",
    `The closest places outside the ${esc(one)} that are not part of a chain: ${andList(catsOf(local).slice(0, 4))}.`, list(local)));
  const chains = outRows.filter((p) => p.chain).slice(0, 6);
  if (chains.length >= 2) out.push(section("Around it: chains you will recognize",
    `${esc(andList([...new Set(chains.map((p) => chainName(p.n, p.loc)))]))}, closest first.`, list(chains)));
  out.push(dietSection(x, `at and around ${x.the}`));
  return {
    h1: `Restaurants at ${esc(v.n)}: Inside or Around It`,
    titles: [`Restaurants at ${v.n}: Inside or Around It`, `Restaurants at ${x.who}: Inside or Around It`,
      `Restaurants at and Near ${x.who}`, `Restaurants Near ${x.who}`],
    desc: inN
      ? `Where to eat at ${v.n}: ${fmt(inN)} places inside the ${one} against ${fmt(outN)} within ${milesWord(G.r)} around it, chains and independents compared.`
      : `Where to eat around ${v.n}: ${fmt(outN)} places within ${milesWord(G.r)}, independents and chains apart.`,
    lede: inN
      ? `Eat inside ${esc(name)} or step out? ${count(inN, "place")} to eat ${isAre(inN)} inside the ${esc(one)} and
        ${fmt(outN)} more ${isAre(outN)} within ${milesWord(G.r)} of it. The two are compared below: how many, how many
        are chains, and what kind of food each has, then the places themselves.`
      : `${esc(Name)} has ${count(outN, "place")} to eat within ${milesWord(G.r)}, none of them inside the ${esc(one)} itself. Here they
        are as independents and chains.`,
    sections: out.filter(Boolean), mapAt: 99,
  };
}

function travel(x) {
  const { v, G, Name } = x;
  const air = v.k === "airport";
  const tl = towns(G);
  const out = [];
  if (tl.length >= 2) out.push(section(air ? "The towns around the airport" : "Where the food is around the port", "", townTable(x, "Closest place")));
  /* Addresses cannot reliably tell an airport's own restaurants from the ones
     across the road (a terminal's street address is often shared by a mall
     opposite), so the page says so instead of sorting them. */
  out.push(section(`Closest to ${esc(x.the)}`, air
    ? `Measured from the middle of the airport. The very closest listings are often the airport's own restaurants, some of them
        past security, so check which side of security a place is on before you plan a pickup around it.`
    : "The closest to the terminal, for before you board or after you get off.", list(pick(x, () => true, 8))));
  const local = pick(x, (p) => !p.chain, 6);
  const indep = 100 - Math.round((100 * G.chains) / G.n);
  if (local.length) out.push(section("A last local meal", `${indep}% of the places within ${milesWord(G.r)} are not part of a chain. The closest of them:`, list(local)));
  out.push(breakfastSection(x, air ? "Breakfast before an early flight" : "Breakfast before you board", G.r));
  const grab = pick(x, (p) => isCoffee(p) || isQuick(p), 6, air ? 3 : 1);
  if (grab.length) out.push(section(air ? "Coffee and a quick bite for the drive" : "Stock up before you board", `${cap(andList(catsOf(grab)))}, closest first.`, list(grab)));
  if (!air) {
    const sea = pick(x, (p) => p.c === "Seafood", 5, G.r);
    if (sea.length >= 3) out.push(section("Seafood near the port", "", list(sea)));
  }
  out.push(dietSection(x, air ? "near the airport" : "near the port"));
  const code = v.code ? ` (${esc(v.code)})` : "";
  const where = tl.length >= 2 ? `, in ${esc(townsWord(tl))}` : "";
  return {
    h1: air ? `Restaurants Near ${esc(v.n)}${code}: Before a Flight or a Pickup` : `Restaurants Near ${esc(v.n)}: Before You Board`,
    titles: air
      ? [`Restaurants Near ${v.n}${v.code ? ` (${v.code})` : ""}: Before You Fly`, `Restaurants Near ${x.who}: Before You Fly`, `Restaurants Near ${x.who} Before a Flight`, `Restaurants Near ${x.who}`]
      : [`Restaurants Near ${v.n}: Before You Board`, `Restaurants Near ${x.who}: Before You Board`, `Restaurants Near ${x.who}`],
    desc: air
      ? `Food around ${v.n}${v.code ? ` (${v.code})` : ""} town by town, for before a flight or a pickup: ${fmt(G.n)} places within ${milesWord(G.r)}, the closest and the local ones.`
      : `Food around ${v.n} for before you board: ${fmt(G.n)} places within ${milesWord(G.r)}, the closest, the local ones and somewhere to stock up.`,
    lede: air
      ? `${esc(Name)}${code} has ${count(G.n, "place")} to eat within ${milesWord(G.r)} of the middle of the airport${where}. For a
        meal before a flight or while you wait to pick someone up, here they are by town, with the closest and the local ones picked out.`
      : `${esc(Name)} has ${count(G.n, "place")} to eat within ${milesWord(G.r)}${where}: the closest for before you board, local places
        for a last meal ashore, and somewhere to stock up.`,
    sections: out.filter(Boolean), mapAt: 1,
  };
}

function gateway(x) {
  const { v, G, B, name, Name } = x;
  const tl = towns(G);
  /* Town by town only where at least two towns have ten or more places;
     around a park inside one city (Disneyland in Anaheim) it goes by direction. */
  const byTown = tl.filter((t) => t.k >= 10).length >= 2;
  const out = [];
  if (byTown) {
    out.push(section("The towns to eat in", v.k === "themepark" ? `The listings closest to the middle of the park may be inside its gates,
        where you need a ticket to reach them.` : "", townTable(x, `From ${esc(x.the)}`)));
    for (const t of tl.slice(0, 4)) {
      const ps = pick(x, sameTown(t), 4);
      if (ps.length < 2) continue;
      out.push(`
      <h3>${esc(t.t)}, ${esc(t.r)}</h3>
      <p>${count(t.k, "place")} to eat, the closest ${dist(t.d)} from ${esc(x.the)}${t.cs.length ? `; ${commonest(t.cs)}` : ""}.</p>${list(ps)}`);
    }
  } else {
    /* Within a mile when two or more sides have places that close, else over the whole radius. */
    const mile = sideGrid(x);
    const [k, within] = mile ? [B(1), "a mile"] : [G.n, milesWord(G.r)];
    out.push(section("Which way to head", `${count(k, "place")} to eat ${isAre(k)} within ${within} of ${esc(x.the)}. How many lie each way,
        with the closest on each side${v.k === "themepark" ? " (the very closest may be inside the gates)" : ""}:`, mile || directionGrid(x, G.r, "")));
  }
  out.push(byTown
    ? section(`Closest to ${esc(x.the)}`, `Measured from ${esc(x.mapFrom)}, so the first few can be on the grounds themselves.`,
      list(pick(x, () => true, 8, Infinity, -1, { fresh: false })))
    : section("More close by", "The closest places not listed above.", list(pick(x, () => true, 8))));
  out.push(breakfastSection(x, "Breakfast before an early start", G.r));
  /* On ticketed grounds the closest sit-down places are inside the gates, no
     use once you have left, so those pages list the ones over a mile out. */
  const ticketed = ["themepark", "racetrack", "fairground"].includes(v.k);
  const sit = pick(x, isSit, 6, G.r, ticketed ? 1 : -1);
  if (sit.length >= 3) out.push(ticketed
    ? section("Dinner a short drive away", `Sit-down places more than a mile from ${esc(x.mapFrom)}, closest first: ${esc(andList(catsOf(sit)))}.`, list(sit))
    : section(v.k === "ski" ? "Dinner after the slopes" : "Dinner after a day outdoors", `Sit-down places, closest first: ${esc(andList(catsOf(sit)))}.`, list(sit)));
  /* Not theme parks: many do not let outside food through the gates. */
  if (["natpark", "ski"].includes(v.k)) out.push(picnicSection(x, "Food to pack for the day", G.r));
  out.push(dietSection(x, `around ${x.the}`));
  return byTown ? {
    h1: `Restaurants Near ${esc(v.n)}: The Towns to Eat In`,
    titles: [`Restaurants Near ${v.n}: The Towns to Eat In`, `Restaurants Near ${x.who}: The Towns to Eat In`,
      `Restaurants Near ${x.who}: Town by Town`, `Restaurants Near ${x.who}`],
    desc: `Where to eat around ${name}, town by town: ${fmt(G.n)} places within ${milesWord(G.r)}, how far each town is and what it has.`,
    lede: `The ${count(G.n, "place")} to eat within ${milesWord(G.r)} of ${esc(name)} are spread across ${esc(townsWord(tl))}. Here they are town by town,
        in order of distance: how many places each has and what kind, then the closest few in each.`,
    sections: out.filter(Boolean), mapAt: 99,
  } : {
    h1: `Restaurants Near ${esc(v.n)}: Which Way to Head`,
    titles: [`Restaurants Near ${v.n}: Which Way to Head`, `Restaurants Near ${x.who}: Which Way to Head`,
      `Restaurants Near ${x.who} by Direction`, `Restaurants Near ${x.who}`],
    desc: `Where to eat around ${name}, by direction: ${fmt(G.n)} places within ${milesWord(G.r)}, how many lie each way and the closest on each side.`,
    lede: `${esc(Name)} has ${count(G.n, "place")} to eat within ${milesWord(G.r)}${tl[0] && tl[0].k * 2 > G.n ? `, most of them in ${esc(tl[0].t)}` : ""}.
        Here they are by direction, then more of the closest.`,
    sections: out.filter(Boolean), mapAt: 99,
  };
}

function show(x) {
  const { v, rows, G, B, name, Name } = x;
  const walk = B(0.75) >= 20;
  const out = [];
  if (walk) {
    const sitFirst = (ps) => [...ps.filter(isSit), ...ps.filter((p) => !isSit(p))];
    for (const [h, why, lo, hi] of [
      ["Within a 5-minute walk", "Close enough to finish dessert and still make the doors", 0, 0.25],
      ["A 5- to 10-minute walk", "Sit-down places first", 0.25, 0.5],
      ["A 10- to 15-minute walk", "Farther out, for an early dinner", 0.5, 0.75],
    ]) {
      const k = B(hi) - (lo ? B(lo) : 0);
      const ps = sitFirst(rows.filter((p) => p.mi > lo && p.mi <= hi)).slice(0, 6);
      if (ps.length) out.push(section(h, `${count(k, "place")} to eat. ${why}${k > 6 ? "; six of them" : ""}:`, list(ps)));
    }
    const outAfter = pick(x, (p) => isQuick(p) || isSweet(p), 5, 0.5);
    if (outAfter.length) out.push(section("On the way out", `${cap(andList(catsOf(outAfter)))} within half a mile, for after the encore.
        Hours vary, so check before you go.`, list(outAfter)));
    out.push(streetSection(x, "Dinner on {street}"));
  } else {
    const tl = towns(G);
    out.push(section("Dinner on the drive in", `${esc(Name)} has ${count(B(0.75), "place")} to eat within a 15-minute walk, so dinner
        before the show is a drive. ${tl.length >= 2 ? "The towns around it:" : "By direction:"}`, tl.length >= 2 ? townTable(x, "Closest place") : directionGrid(x, G.r, "")));
    for (const t of tl.slice(0, 4)) {
      const ps = pick(x, (p) => sameTown(t)(p) && isSit(p), 3);
      if (ps.length) out.push(`
      <h3>Sit-down in ${esc(t.t)}</h3>${list(ps)}`);
    }
    out.push(section(`Closest to ${esc(x.the)}`, `Measured from ${esc(x.mapFrom)}.`, list(pick(x, () => true, 8, Infinity, -1, { fresh: false }))));
    const after = pick(x, (p) => isQuick(p) || isSweet(p), 5);
    if (after.length >= 3) out.push(section("After the show", `${cap(andList(catsOf(after)))} on the way home. Hours vary, so check before you go.`, list(after)));
  }
  out.push(dietSection(x, `before the show`));
  return {
    h1: `Restaurants Near ${esc(v.n)}: Dinner Before the Show`,
    titles: [`Restaurants Near ${v.n}: Dinner Before the Show`, `Restaurants Near ${x.who}: Dinner Before the Show`,
      `Restaurants Near ${x.who} Before a Show`, `Restaurants Near ${x.who}`],
    desc: walk
      ? `Dinner before a show at ${name}, by walking time to the doors: ${fmt(B(0.75))} places within a 15-minute walk, sit-down places first.`
      : `Dinner before a show at ${name}: ${fmt(G.n)} places within ${milesWord(G.r)}, town by town, with sit-down places and a bite for after.`,
    lede: walk
      ? `On a show night the question is how far you can walk and still make the doors. ${count(B(0.5), "place")} to eat ${
        isAre(B(0.5))} within a 10-minute walk of ${esc(name)} and ${fmt(B(0.75))} within 15, sorted here by walking time with
        sit-down places first.`
      : `${esc(Name)} is a drive from most of its food: ${count(G.n, "place")} to eat within ${milesWord(G.r)}. Here they are the way a
        show night goes: dinner in the towns on the way in, the closest to the doors, and a bite on the way home.`,
    sections: out.filter(Boolean), mapAt: 99,
  };
}

function timebox(x) {
  const { v, G, B, name } = x;
  const station = v.k === "station";
  const walk = walkable(B);
  const out = [];
  if (walk) {
    for (const [t, what, ps] of [
      ["15 minutes", "coffee or something to carry", pick(x, (p) => isCoffee(p) || isQuick(p), 6, 0.2)],
      ["30 minutes", "a quick lunch", pick(x, isQuick, 6, 0.35, 0.2)],
      ["An hour", "sit down", pick(x, isSit, 6, 0.5)],
      ...(station ? [] : [["After the sessions", "dinner a little farther out", pick(x, isSit, 6, 1, 0.5)]]),
    ]) if (ps.length) out.push(section(`${t}: ${what}`, `${cap(andList(catsOf(ps)))}.`, list(ps)));
    out.push(streetSection(x, station ? "The street outside: {street}" : "Where the restaurants are: {street}"));
  } else {
    out.push(section(`Closest to ${esc(x.the)}`, `Only ${count(B(0.5), "place")} ${isAre(B(0.5))} within a 10-minute walk. The closest:`, list(pick(x, () => true, 8))));
    const sit = pick(x, isSit, 8);
    if (sit.length) out.push(section("Sit down nearby", `${cap(andList(catsOf(sit)))} within ${milesWord(G.r)}.`, list(sit)));
  }
  const group = pick(x, isShare, 5, walk ? 0.75 : G.r);
  if (!station && group.length >= 3) out.push(section("Taking a group", `${cap(andList(catsOf(group)))}: food that splits easily.`, list(group)));
  if (station) out.push(breakfastSection(x, "Breakfast before an early train", walk ? 0.75 : G.r));
  out.push(dietSection(x, `near ${x.the}`));
  return {
    h1: station ? `Restaurants Near ${esc(v.n)}: Food Before Your Train` : `Restaurants Near ${esc(v.n)}: Lunch Between Sessions`,
    titles: station
      ? [`Restaurants Near ${v.n}: Food Before Your Train`, `Restaurants Near ${x.who}: Food Before Your Train`, `Restaurants Near ${x.who}`]
      : [`Restaurants Near ${v.n}: Lunch Between Sessions`, `Restaurants Near ${x.who}: Lunch Between Sessions`, `Restaurants Near ${x.who}`],
    desc: `Food near ${name} by how much time you have, from 15 minutes to an hour${station ? "" : " and dinner after"}: ${fmt(B(0.5))} places within a 10-minute walk.`,
    lede: `How long have you got? ${count(B(0.25), "place")} to eat ${isAre(B(0.25))} within a 5-minute walk of
        ${esc(name)} and ${fmt(B(0.5))} within 10. They are sorted here by the time a round trip takes, from something to carry in
        15 minutes to an hour sitting down${station ? "" : ", then dinner a little farther out once the day's sessions end"}.`,
    sections: out.filter(Boolean), mapAt: 99,
  };
}

const FORMATS = { gameday, visitor, dayout, inside, travel, gateway, show, timebox };

/* ctx: v, one, who, the, mapFrom, rows, G, sc, map (rows -> html), aka,
   around (link cards), appLink, month. */
function build(format, ctx) {
  shownRows.length = 0;
  const key = (mi) => (Number.isInteger(mi) ? mi.toFixed(1) : String(mi));
  const B = (mi) => {
    const n = ctx.G.bands[key(mi)];
    if (n === undefined) throw new Error(`venue-formats: no count within ${mi} mi for ${ctx.v.s}`);
    return n;
  };
  const name = nameIn(ctx.v.n, ctx.v.k);
  const x = { ...ctx, B, name, Name: cap(name) };
  const f = FORMATS[format](x);
  const shown = shownRows.slice();
  const parts = [...f.sections];
  const map = ctx.map ? ctx.map(shown) : "";
  if (map) parts.splice(Math.min(f.mapAt, parts.length), 0, `
      <h2>Where they are</h2>
${map}`);
  const desc = f.desc.length > 160
    ? f.desc.split(ctx.v.n).join(ctx.who).split(name).join(nameIn(ctx.who, ctx.v.k)).replace(/ \(([A-Z]{3})\) \(\1\)/, " ($1)") : f.desc;
  return {
    h1: f.h1, titles: f.titles, desc,
    body: `      <p class="lede">${f.lede}</p>${ctx.aka && ctx.aka.length ? `
      <p>Also known as ${esc(andList(ctx.aka))}.</p>` : ""}
      <p><a class="cta" href="${ctx.appLink}">Pick one near ${esc(ctx.who)} &rarr;</a></p>
${parts.join("\n")}
      <p>Distances are straight lines from ${esc(ctx.mapFrom)}; walking times assume about 3 miles an hour.</p>
      ${sourceNote(ctx.month)}
      <h2>Around ${esc(nameIn(ctx.who, ctx.v.k))}</h2>
      <ul class="cards">
        ${ctx.around.join("\n        ")}
      </ul>`,
    ld: spotsLd(shown, `Places to eat near ${ctx.v.n}`),
    shown: shown.length,
  };
}

module.exports = { build, FORMATS, nameIn };
