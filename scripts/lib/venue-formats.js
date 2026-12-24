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
 *   questions  museums                     the questions a visit raises, answered
 *   rings    landmarks                     5, 10 and 20 minutes out, one of each kind
 *   longstay hospitals                     a week of different meals for a long stay
 *   family   zoos, aquariums               the kinds of food a family day runs on
 *   parkday  theme parks                   breakfast in, dinner out, outside the gates
 *   tailgate college football stadiums     food to pick up for the tailgate, then the game
 *
 * A venue with little within a 10-minute walk (an amphitheater by the
 * highway, a spring training park) is a drive, not a walk, and its page is
 * laid out for the drive: by town and direction rather than walking bands.
 * Two venues a few blocks apart share their restaurants, so lists that do not
 * promise the closest take places no other live page lists first.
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
    `<br><span class="addr">${esc([String(p.st || "").replace(/\b(\d+|St|Ave|Rd|Blvd|Dr|Ln|Way|Hwy|Pkwy|Ct|Pl) \1\b/g, "$1"), townCase(p.loc)].filter(Boolean).join(", "))}${p.chain ? " · chain" : ""}</span></li>`;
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

/* Places other live pages already list (campus, city and venue pages, and the
   guides built before this one), by the query of their map link. Two venues a
   few blocks apart have the same restaurants around them, so lists that do not
   promise "the closest" take places no other page shows first. */
let elsewhere = new Set();
const placeKey = (p) => mapsLink(p).split("query=")[1];
const isElsewhere = (p) => elsewhere.has(placeKey(p));

/* Places matching `test` within `hi` miles, closest first, skipping ones
   already listed on the page unless there are too few others. Unless
   `strict` (a list that says it is the closest), places no other page lists
   come first, topped up with the rest, and are shown closest first. */
function pick(x, test, max, hi = Infinity, lo = -1, { fresh = true, strict = false } = {}) {
  const all = x.rows.filter((p) => p.mi > lo && p.mi <= hi && test(p));
  const unseen = all.filter((p) => !shownRows.includes(p));
  const pool = fresh && unseen.length >= Math.min(3, max) ? unseen : all;
  if (strict || !fresh) return pool.slice(0, max);
  return [...pool.filter((p) => !isElsewhere(p)), ...pool.filter(isElsewhere)].slice(0, max).sort((a, b) => a.mi - b.mi);
}
/* One place of each kind, closest first, places no other page lists first. */
function oneOfEach(x, ps, max) {
  const seen = new Set(), got = [];
  for (const p of [...ps.filter((p) => !isElsewhere(p) && !shownRows.includes(p)), ...ps.filter((p) => isElsewhere(p) && !shownRows.includes(p))]) {
    if (!p.c || seen.has(p.c)) continue;
    seen.add(p.c);
    got.push(p);
    if (got.length >= max) break;
  }
  return got.sort((a, b) => a.mi - b.mi);
}

/* What the area has far more of than the US as a whole, from the venue's
   scene: [label, guide, times as common, places]. Three places at least, and
   twice the national share at least. */
const standouts = (x, n = 2) => (x.sc.hi || []).filter(([, , t, k]) => t >= 2 && k >= 3).slice(0, n);
const timesWord = (t) => (t >= 10 ? `${Math.round(t)} times` : `${Math.round(t * 10) / 10} times`);
function standoutLine(x, [l, , t, k]) {
  return `${cap(esc(catWord(l)))} places are ${timesWord(t)} as common within ${milesWord(x.sc.r)} of ${esc(x.the)} as across the US:
        ${fmt(k)} of the ${fmt(x.sc.n)} places there.`;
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
        ${kindsLead(ps)} among the closest on it:`, list(ps));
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
  const plan = [];
  if (onFoot) {
    const sides = SIDES.map((s) => ({ s, k: G.sides[s] || 0, ps: rows.filter((p) => p.mi <= 1 && sideOf(v, p) === s) }))
      .filter((g) => g.k).sort((a, b) => b.k - a.k);
    /* Where half a mile holds more than a page can show, "before" is the
       closest quarter mile and "after" starts there. */
    const near = walk > 60 ? 0.25 : 0.5;
    if (sides.length >= 2) out.push(section(`Pick your side of the ${esc(one)}`,
      `${B(0.25) >= 10 ? "With this much close by, the gate you leave from decides what is nearest." : B(0.25) >= 3
        ? "Where you park and which gate you use decide what is close." : "Little is right outside the gates, so most of it is a short walk."} The ${count(mile, "place")} to eat within a mile of ${esc(name)},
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
    const street = streetSection(x, "The street to walk: {street}");
    out.push(street);
    plan.push(sides.length >= 2 && `which side of the ${esc(one)} you come in on`, "a quick bite before", after.length && "somewhere a little farther out once the crowd lets out",
      sweet.length >= 3 && "something sweet after", street && "the street to walk");
  } else {
    out.push(section("Where the food is",
      `${esc(Name)} is a drive from most of its food: ${count(walk, "place")} within a 10-minute walk, ${fmt(mile)} within a mile
        and ${fmt(G.n)} within ${milesWord(G.r)}.`, towns(G).length >= 2 ? townTable(x, "Closest place") : directionGrid(x, G.r, "")));
    out.push(section("Before the game: the closest", `Measured from ${esc(x.mapFrom)}.`, list(pick(x, () => true, 8, Infinity, -1, { strict: true }))));
    const sit = pick(x, isSit, 8);
    if (sit.length >= 3) out.push(section("After the game: somewhere to sit down", `Sit-down places within ${milesWord(G.r)}, closest first.`, list(sit)));
  }
  const group = pick(x, isShare, 6, onFoot ? 1.5 : G.r);
  if (group.length >= 3) out.push(section("Feeding a group",
    `${cap(andList(catsOf(group)))}: food that splits easily, within ${onFoot ? "a mile and a half" : milesWord(G.r)}.`, list(group)));
  if (group.length >= 3) plan.push("food for a group");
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
        Here they are in game-day order: ${andList(plan.filter(Boolean))}.`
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
  const shortest = pick(x, () => true, 6, Infinity, -1, { strict: true });
  out.push(walk
    ? section("The shortest walks", "", table(["Place", "Kind", "On foot"], shortest.map((p) =>
      [placeLink(p), esc(p.c || "—"), `about ${mins(p.mi)} min (${dist(p.mi)})`])))
    : section("The closest", `Most of the food around ${esc(x.the)} is a short drive away. Measured from ${esc(x.mapFrom)}:`,
      table(["Place", "Kind", "Distance"], shortest.map((p) => [placeLink(p), esc(p.c || "—"), dist(p.mi)]))));
  const wait = pick(x, (p) => isCoffee(p) || isSweet(p), 6, hi);
  if (wait.length) out.push(section(`${cap(esc(catsOf(wait)[0]))}${catsOf(wait).length > 1 ? ` and ${esc(catsOf(wait)[1])}` : ""} for the wait`,
    `${cap(andList(catsOf(wait)))} within ${walk ? "about 15 minutes on foot" : milesWord(hi)}.`, list(wait)));
  const carry = pick(x, isQuick, 6, hi);
  if (carry.length) out.push(section(`${cap(esc(catsOf(carry)[0]))} and more to carry back`,
    `${cap(andList(catsOf(carry)))}: things that travel to a waiting room or a break room, within ${walk ? "about 15 minutes on foot" : milesWord(hi)}.`, list(carry)));
  const sit = pick(x, isSit, 6, walk ? 1.5 : G.r);
  if (sit.length) out.push(section("A sit-down break", `${cap(esc(andList(catsOf(sit))))}, for a meal away from the building${clauses(groupFacts(x, sit, { kind: true }), 1)}.`, list(sit)));
  const early = breakfastSection(x, "Before an early shift", walk ? 1 : G.r);
  out.push(early);
  out.push(dietSection(x, `near ${x.the}`));
  const dayPlan = [walk ? "the shortest walks first" : "the closest first", wait.length && `${esc(andList(catsOf(wait).slice(0, 2)))} for the wait`,
    carry.length && `${esc(andList(catsOf(carry).slice(0, 2)))} to carry back`, sit.length && `${esc(catsOf(sit)[0])} for a sit-down break`,
    early && "breakfast before an early shift"].filter(Boolean);
  const bands = (walk ? [[0.25, "Within 5 minutes on foot"], [0.5, "Within 10 minutes"], [0.75, "Within 15 minutes"], [1, "Within 20 minutes"], [1.5, "Within 30 minutes"]]
    : [[0.5, "Within half a mile"], [1, "Within a mile"], [1.5, "Within a mile and a half"], [2, "Within 2 miles"], [3, "Within 3 miles"]])
    .filter(([mi]) => mi <= G.r);
  out.push(section("How far is everything?", `${farWord(x)}. Every place to eat counted, not just the ones above, by ${walk ? "time on foot" : "distance"}:`,
    table(["", "Places to eat"], bands.map(([mi, t]) => [`${t}${walk ? ` (${milesWord(mi)})` : ""}`, fmt(B(mi))]))));
  return {
    h1: `Restaurants Near ${esc(v.n)}: Food for Visitors and Staff`,
    titles: [`Restaurants Near ${v.n}: Food for Visitors and Staff`, `Restaurants Near ${x.who}: For Visitors and Staff`,
      `Restaurants Near ${x.who} for Visitors`, `Restaurants Near ${x.who}`],
    desc: `Food near ${v.n} for a long day there: the ${walk ? "shortest walks" : "closest places"}, coffee for the wait, food to carry back and a sit-down break.`,
    lede: walk
      ? `${esc(Name)} has ${count(B(0.5), "place")} to eat within a 10-minute walk and ${fmt(B(1))} within a mile. For a long day there: ${andList(dayPlan)}.`
      : `${esc(Name)} has ${count(B(1), "place")} to eat within a mile and ${fmt(G.n)} within ${milesWord(G.r)}${
        (G.n - B(0.5)) * 2 > G.n ? ", most of them a short drive away" : ""}. For a long day there: ${andList(dayPlan)}.`,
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
  const am = pick(x, isCoffee, 4, caps[0]), noon = pick(x, isQuick, 4, caps[1]), sweet = pick(x, isSweet, 4, caps[2]), pm = pick(x, isSit, 4, caps[3]);
  /* The town most of the dinner places are in, where it is a drive. */
  const town = (() => {
    if (walk || !pm.length) return "";
    const by = new Map();
    for (const p of pm) if (p.loc) { const t = townCase(p.loc); by.set(t, (by.get(t) || 0) + 1); }
    const top = [...by].sort((a, b) => b[1] - a[1])[0];
    return top && top[1] >= 2 ? top[0] : "";
  })();
  const steps = [
    ["Morning", am.some((p) => BREAKFAST.has(p.c) && p.c !== "Bakery") ? "breakfast on the way in" : "coffee on the way in", am],
    ["Midday", walk ? "a quick lunch close by" : `a quick lunch${noon.length ? `, ${esc(catsOf(noon)[0])} or ${esc(catsOf(noon)[1] || "more")}` : ""}`, noon],
    ["Afternoon", sweet.length ? `${esc(catsOf(sweet)[0])} for a treat` : "something sweet", sweet],
    ["Evening", walk ? "dinner if you stay" : town ? `dinner in ${esc(town)}` : "dinner on the way home", pm],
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
  if (cats.length >= 3) out.push(section(`What the neighborhood eats most: ${esc(catWord(cats[0][0]))}`, `The commonest kinds of food among the ${count(G.n, "place")} within ${milesWord(G.r)}:`,
    table(["Kind", "Places", "Closest"], cats.map(([c, k]) => { const p = rows.find((q) => q.c === c); return [esc(c), fmt(k), p ? `${placeLink(p)}, ${dist(p.mi)}` : "—"]; }))));
  out.push(dietSection(x, `near ${x.the}`));
  return {
    h1: `Restaurants Near ${esc(v.n)}: Coffee, Lunch and a Treat`,
    titles: [`Restaurants Near ${v.n}: Coffee, Lunch and a Treat`, `Restaurants Near ${x.who}: Coffee, Lunch and a Treat`,
      `Restaurants Near ${x.who}: Plan Your Day`, `Restaurants Near ${x.who}`],
    desc: `A day at ${name}, meal by meal: coffee on the way in, lunch close by, something sweet after and dinner nearby. ${fmt(G.n)} places within ${milesWord(G.r)}.`,
    lede: `${walk ? `${cap(count(B(1), "place"))} to eat ${isAre(B(1))} within a mile of ${esc(name)}, ${fmt(B(0.25))} of them within 5 minutes on foot.`
      : `${cap(count(G.n, "place"))} to eat ${isAre(G.n)} within ${milesWord(G.r)} of ${esc(name)}, though only ${fmt(B(0.5))} within a 10-minute walk.`}${
      steps.length >= 2 ? ` This page follows a day there: ${andList(steps.map(([, what]) => what))}.` : ""}`,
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
  if (chains.length >= 2) out.push(section(`Around it: ${esc(chainName(chains[0].n, chains[0].loc))} and other chains`,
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
        ${fmt(outN)} more ${isAre(outN)} within ${milesWord(G.r)} of it. ${inKind && outKind && outKind[1] > 0 && inKind[0] !== outKind[0]
          ? `Inside, the commonest kind of food is ${esc(catWord(inKind[0]))}; on the streets around it, ${esc(catWord(outKind[0]))}.`
          : inKind ? `${cap(esc(catWord(inKind[0])))} is the commonest kind of food inside and out.` : ""}`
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
    : "The closest to the terminal, for before you board or after you get off.", list(pick(x, () => true, 8, Infinity, -1, { strict: true }))));
  const local = pick(x, (p) => !p.chain, 6, Infinity, -1, { strict: true });
  const indep = 100 - Math.round((100 * G.chains) / G.n);
  if (local.length) out.push(section("A last local meal", `${indep}% of the places within ${milesWord(G.r)} are not part of a chain. ${kindsLead(local)} among the closest of them:`, list(local)));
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
    : (() => { const ps = pick(x, () => true, 8, Infinity, -1, { strict: true });
      return section("More close by", `${kindsLead(ps)} and more, not listed above:`, list(ps)); })());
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
        Here they are by direction${G.sides ? `, the ${SIDES.slice().sort((a, b) => (G.sides[b] || 0) - (G.sides[a] || 0))[0]} side first` : ""}, then more of the closest.`,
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
  const slots = [];
  if (walk) {
    for (const [t, what, ps, say] of [
      ["15 minutes", "coffee or something to carry", pick(x, (p) => isCoffee(p) || isQuick(p), 6, 0.2), "15 minutes for coffee or something to carry"],
      ["30 minutes", "a quick lunch", pick(x, isQuick, 6, 0.35, 0.2), "30 for a quick lunch"],
      ["An hour", "sit down", pick(x, isSit, 6, 0.5), "an hour to sit down"],
      ...(station ? [] : [["After the sessions", "dinner a little farther out", pick(x, isSit, 6, 1, 0.5), "dinner a little farther out once the sessions end"]]),
    ]) if (ps.length) { slots.push(say); out.push(section(`${t}: ${what}`, `${cap(andList(catsOf(ps)))}.`, list(ps))); }
    out.push(streetSection(x, station ? "The street outside: {street}" : "Where the restaurants are: {street}"));
  } else {
    out.push(section(`Closest to ${esc(x.the)}`, `Only ${count(B(0.5), "place")} ${isAre(B(0.5))} within a 10-minute walk. The closest:`, list(pick(x, () => true, 8, Infinity, -1, { strict: true }))));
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
    lede: walk
      ? `${cap(count(B(0.25), "place"))} to eat ${isAre(B(0.25))} within a 5-minute walk of ${esc(name)} and ${fmt(B(0.5))} within 10. They are
        sorted here by the time a round trip takes${slots.length ? `: ${andList(slots)}` : ""}.`
      : `${fewOnFoot(B)} of ${esc(name)}${station ? "" : ", so lunch between sessions takes planning"}: the closest places come first here, then somewhere to sit
        down within ${milesWord(G.r)}.`,
    sections: out.filter(Boolean), mapAt: 99,
  };
}

/* "a quarter mile", "half a mile", "a mile and a half": a distance as words. */
const distWord = (mi) => ({ 0.25: "a quarter mile", 0.5: "half a mile", 0.75: "three quarters of a mile", 1: "a mile", 1.5: "a mile and a half" }[mi]
  || `${mi} miles`);
/* The exact count within mi, or every place on the page's radius. */
const upto = (x, mi) => (mi >= x.G.r ? x.G.n : x.B(mi));
/* The first description that fits in 160 characters. */
const fitDesc = (...ds) => ds.find((d) => d.length <= 160) || ds[ds.length - 1];
const orList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);
const fewOnFoot = (B) => (B(0.5) ? `Only ${count(B(0.5), "place")} ${isAre(B(0.5))} within a 10-minute walk` : "Nothing is within a 10-minute walk");

/* Museums: the questions a visit raises about food, each answered from the
   listings, asked only where the listings can answer them. */
function questions(x) {
  const { v, rows, G, B, name } = x;
  const walk = walkable(B);
  const near = walk ? 0.5 : G.r;
  const so = standouts(x);
  const Q = {
    door: () => {
      const door = rows.filter((p) => p.mi <= 0.1);
      return door.length
        ? section(`Is there anywhere to eat at ${esc(x.the)} itself?`, door.length <= 4
          ? `${cap(count(door.length, "listing"))} ${isAre(door.length)} within about two minutes on foot of the middle of ${esc(x.the)}. Listings
        this close are often inside the building, a café or a restaurant you may need a ticket to reach:`
          : `${cap(count(door.length, "listing"))} are within about two minutes on foot of the middle of ${esc(x.the)}, so food is never far.
        The very closest can be inside the building, where you may need a ticket. The four closest:`,
        list(door.slice(0, 4)))
        : section(`Is there anywhere to eat at ${esc(x.the)} itself?`, `Nothing is listed right at it. The closest place is ${placeLink(rows[0])},
        ${dist(rows[0].mi)} away${rows[0].mi <= 1 ? `, about ${mins(rows[0].mi)} minutes on foot` : ""}.`);
    },
    lunch: () => {
      const lunch = pick(x, (p) => isQuick(p) || isSit(p), 6, near);
      if (!lunch.length) return "";
      return walk
        ? section("Where can I get lunch within a 10-minute walk?", `${count(B(0.5), "place")} to eat ${isAre(B(0.5))} within half a mile, about 10
        minutes on foot. Lunch places among them: ${esc(andList(catsOf(lunch)))}.`, list(lunch))
        : section("Where is the nearest lunch?", `${fewOnFoot(B)}, so lunch here is a short drive. Lunch places within ${milesWord(G.r)}:`, list(lunch));
    },
    coffee: () => {
      const cof = pick(x, isCoffee, 3, near, -1, { strict: true });
      const k = exactly(x, isCoffee, near);
      return cof.length ? section("Where is the closest coffee?", `${k ? `${count(k, "place")} for coffee or breakfast ${isAre(k)} within ${
        walk ? "a 10-minute walk" : milesWord(G.r)}. ` : ""}The closest ${cof.length === 1 ? "one" : cof.length}:`, list(cof)) : "";
    },
    sit: () => {
      const sit = pick(x, isSit, 5, walk ? 0.75 : G.r);
      return sit.length >= 2 ? section("Is there a sit-down restaurant for a longer meal?", `Yes: ${esc(andList(catsOf(sit)))}, ${
        walk ? "within about 15 minutes on foot" : `within ${milesWord(G.r)}`}.`, list(sit)) : "";
    },
    known: () => {
      if (so.length) {
        const ps = pick(x, (p) => p.c === so[0][0], 4, G.r);
        return section("What is this area known for, food-wise?", `${so.map((s) => standoutLine(x, s)).join(" ")}${
          ps.length ? ` The closest ${esc(catWord(so[0][0]))} places:` : ""}`, list(ps));
      }
      const cs = (G.cats || []).slice(0, 5);
      return cs.length >= 3 ? section("What kinds of food are around it?", `The commonest among the ${count(G.n, "place")} within ${milesWord(G.r)}:`,
        table(["Kind", "Places"], cs.map(([c, k]) => [esc(c), fmt(k)]))) : "";
    },
    street: () => (walk ? streetSection(x, "Which street nearby has the most places to eat?") : ""),
    group: () => {
      const g = pick(x, isShare, 5, walk ? 1 : G.r);
      return g.length >= 3 ? section("Where can a group eat together?", `${cap(esc(andList(catsOf(g))))}: food that is easy to share, within ${
        walk ? "a mile" : milesWord(G.r)}.`, list(g)) : "";
    },
    sweet: () => {
      const s = pick(x, isSweet, 4, walk ? 0.75 : G.r);
      return s.length >= 2 ? section("Anything sweet for after?", `${cap(esc(andList(catsOf(s))))}, closest first.`, list(s)) : "";
    },
    diet: () => {
      const d = pick(x, (p) => DIET.has(p.c), 5, G.r, -1, { fresh: false });
      if (!d.length) return "";
      const k = exactly(x, (p) => DIET.has(p.c), G.r);
      return section(`Is there ${esc(orList(catsOf(d)))} food nearby?`, `${k ? `${count(k, "place")} within ${milesWord(G.r)} ${isAre(k)} listed as ${
        esc(andList(catsOf(d)))}. ` : ""}The closest:`, list(d));
    },
    far: () => {
      const bands = walk ? [[0.25, "5 minutes"], [0.5, "10 minutes"], [0.75, "15 minutes"], [1, "20 minutes"]]
        : [[0.5, "half a mile"], [1, "a mile"], [1.5, "a mile and a half"], [2, "2 miles"], [3, "3 miles"]];
      return section(walk ? "How much is within walking distance?" : "How far is the food?", "", table([walk ? "On foot" : "Distance", "Places to eat"],
        bands.filter(([mi]) => mi <= G.r).map(([mi, t]) => [walk ? `Within ${t} (${milesWord(mi)})` : `Within ${t}`, fmt(B(mi))])));
    },
  };
  const order = walk ? ["door", "lunch", "coffee", "sit", "known", "street", "group", "sweet", "diet", "far"]
    : ["door", "lunch", "coffee", "known", "sit", "group", "sweet", "diet", "far"];
  const asked = order.map((k) => [k, Q[k]()]).filter(([, h]) => h);
  const out = asked.map(([, h]) => h);
  const TOPIC = { door: `anything at ${x.the} itself`, lunch: walk ? "lunch on foot" : "the nearest lunch", coffee: "the closest coffee",
    sit: "a sit-down meal", known: so.length ? "what the area is known for" : "the kinds of food around it", street: "the busiest food street",
    group: "somewhere for a group", sweet: "something sweet", diet: "food for special diets", far: walk ? "how much is in walking distance" : "how far the food is" };
  const cof = rows.find(isCoffee);
  const opener = walk
    ? `${cap(count(B(0.5), "place"))} to eat ${isAre(B(0.5))} within a 10-minute walk of ${esc(name)}${
      cof ? `, and the closest coffee is ${cof.mi <= 0.1 ? "right by it" : `${dist(cof.mi)} away`}` : ""}.`
    : `${fewOnFoot(B)} of ${esc(name)}, but ${fmt(G.n)} ${isAre(G.n)} within ${milesWord(G.r)}, so most meals here start with a short drive.`;
  return {
    h1: `Where to Eat Near ${esc(name)}: What Visitors Ask`,
    titles: [`Where to Eat Near ${name}: What Visitors Ask`, `Where to Eat Near ${x.who}: What Visitors Ask`,
      `Where to Eat Near ${x.who}`, `Restaurants Near ${x.who}`],
    desc: walk
      ? fitDesc(`Where to eat near ${name}, answered: lunch on foot (${fmt(B(0.5))} places within 10 minutes), the closest coffee${so.length ? ", what the area is known for" : ""} and more.`,
        `Where to eat near ${name}, answered: lunch on foot (${fmt(B(0.5))} places within 10 minutes), the closest coffee and more.`,
        `Where to eat near ${x.who}: lunch on foot (${fmt(B(0.5))} places within 10 minutes), the closest coffee and more.`)
      : fitDesc(`Where to eat near ${name}, answered: the nearest lunch, the closest coffee, a sit-down meal and how far the food is (${fmt(G.n)} places).`,
        `Where to eat near ${name}, answered: the nearest lunch, the closest coffee and a sit-down meal (${fmt(G.n)} places).`,
        `Where to eat near ${x.who}: the nearest lunch, the closest coffee and a sit-down meal (${fmt(G.n)} places).`),
    lede: `${opener} What a visit raises about food, answered from the listings: ${esc(andList(asked.map(([k]) => TOPIC[k])))}.`,
    sections: out, mapAt: 3,
  };
}

/* Landmarks: the food around it ring by ring, how much each ring holds, what
   it leans toward and one place of each kind in it. */
function rings(x) {
  const { v, rows, G, B, name, Name } = x;
  const walk = walkable(B);
  const R = walk
    ? [[0, 0.25, "Within 5 minutes on foot"], [0.25, 0.5, "5 to 10 minutes on foot"], [0.5, 1, "10 to 20 minutes on foot"]]
    : [[0, 0.5, "Within half a mile"], [0.5, 1, "Half a mile to a mile"], [1, G.r, `A mile to ${milesWord(G.r)}`]];
  const out = [];
  const held = [];
  for (const [lo, hi, h] of R) {
    const k = upto(x, hi) - (lo ? B(lo) : 0);
    held.push(k);
    const ring = rows.filter((p) => p.mi > lo && p.mi <= hi);
    const where = lo ? `between ${distWord(lo)} and ${distWord(hi)}` : `within ${distWord(hi)}`;
    if (!k) {
      out.push(section(h, `Nothing to eat is listed ${where} of ${esc(x.the)}.`));
      continue;
    }
    if (!ring.length) {
      out.push(section(h, `${cap(count(k, "place"))} to eat ${where}. This page lists the closest ${fmt(rows.length)}, all of them nearer than that.`));
      continue;
    }
    const full = hi < reach(x);
    const ks = kinds(ring, 3);
    const chainPct = Math.round((100 * ring.filter((p) => p.chain).length) / ring.length);
    const ps = oneOfEach(x, ring, 5);
    out.push(section(h, `${cap(count(k, "place"))} to eat ${where}${full && ks.length ? `, ${commonest(ks)}` : ""}${
      full ? `; ${chainPct}% of them ${chainPct === 1 ? "is a chain" : "chains"}` : ""}. One of each kind${full ? "" : " among the closest"}:`, list(ps)));
  }
  const so = standouts(x);
  if (so.length) {
    const ps = pick(x, (p) => p.c === so[0][0], 4, G.r);
    out.push(section(`What stands out around ${esc(x.the)}`, `${so.map((s) => standoutLine(x, s)).join(" ")}${
      ps.length ? ` The closest ${esc(catWord(so[0][0]))} places:` : ""}`, list(ps)));
  }
  if (walk) out.push(streetSection(x, "A street to wander: {street}"));
  const sit = pick(x, isSit, 5, walk ? 1 : G.r);
  if (sit.length >= 3) out.push(section("Dinner nearby", `Sit-down places, closest first: ${esc(andList(catsOf(sit)))}.`, list(sit)));
  const indep = pick(x, (p) => !p.chain, 5, walk ? 1 : G.r);
  const ip = 100 - Math.round((100 * G.chains) / G.n);
  if (indep.length >= 3) out.push(section("Independents nearby", `${ip}% of the ${count(G.n, "place")} within ${milesWord(G.r)} are not part of a chain.
        ${kindsLead(indep)} among them, closest first:`, list(indep)));
  out.push(dietSection(x, `near ${x.the}`));
  return {
    h1: walk ? `Restaurants Near ${esc(v.n)}: 5, 10 and 20 Minutes on Foot` : `Restaurants Near ${esc(v.n)}: Half a Mile, a Mile and Beyond`,
    titles: walk
      ? [`Restaurants Near ${v.n}: 5, 10 and 20 Minutes on Foot`, `Restaurants Near ${x.who}: 5, 10 and 20 Minutes on Foot`,
        `Restaurants Near ${x.who} on Foot`, `Restaurants Near ${x.who}`]
      : [`Restaurants Near ${v.n}: Half a Mile, a Mile and Beyond`, `Restaurants Near ${x.who}: A Mile and Beyond`,
        `Restaurants Near ${x.who} by Distance`, `Restaurants Near ${x.who}`],
    desc: walk
      ? `The food around ${v.n} in rings: ${fmt(B(0.25))} places within 5 minutes on foot, ${fmt(B(0.5))} within 10 and ${fmt(B(1))} within 20, one of each kind per ring.`
      : `The food around ${v.n} by distance: ${fmt(B(0.5))} places within half a mile, ${fmt(B(1))} within a mile and ${fmt(G.n)} within ${milesWord(G.r)}.`,
    lede: walk
      ? `${cap(count(B(1), "place"))} to eat ${isAre(B(1))} within a 20-minute walk of ${esc(name)}: ${fmt(held[0])} within 5 minutes, ${fmt(held[1])} between 5 and 10
        and ${fmt(held[2])} between 10 and 20. ${held[0] * 3 >= B(1) ? "A third or more are in the closest ring, so food is rarely more than a few minutes away."
          : held[2] * 2 >= B(1) ? "Half or more are in the outer ring, so a longer walk opens up most of the choice." : "They spread fairly evenly across the three rings."}
        Each ring below has its count, what it leans toward and one place of each kind.`
      : `${esc(Name)} has ${count(G.n, "place")} to eat within ${milesWord(G.r)}, ${B(0.5) ? fmt(B(0.5)) : "none"} of them within half a mile${
        held[2] * 2 >= G.n ? " and most of them more than a mile out" : ""}. Each ring below, from half a mile out to ${milesWord(G.r)}, has its count, what it
        leans toward and one place of each kind.`,
    sections: out.filter(Boolean), mapAt: 3,
  };
}

/* Hospitals, for a stay that runs for days: a week of different meals. */
function longstay(x) {
  const { v, rows, G, B, name } = x;
  const walk = walkable(B);
  const hi = walk ? 1 : G.r;
  const span = walk ? "a 20-minute walk" : milesWord(hi);
  const week = oneOfEach(x, rows.filter((p) => p.mi <= hi && (isSit(p) || isQuick(p))), 7);
  const out = [];
  if (week.length >= 4) out.push(section(week.length === 7 ? "A week of different meals" : `${cap(count(week.length, "day"))} of different meals`,
    `${cap(count(week.length, "kind"))} of food within ${span}, and the closest place on this page for each, so no two days need to repeat:`,
    table(["Day", "Kind of food", "Place", walk ? "On foot" : "Distance"], week.map((p, i) => [`Day ${i + 1}`, esc(p.c), placeLink(p),
      walk ? `about ${mins(p.mi)} min (${dist(p.mi)})` : dist(p.mi)]))));
  out.push(section(walk ? "When you cannot go far" : "The closest", walk ? `The shortest walks from ${esc(x.the)}, for a quick break:`
    : `Measured from ${esc(x.mapFrom)}; most of the food here is a short drive.`, list(pick(x, () => true, 5, Infinity, -1, { strict: true }))));
  const cof = pick(x, isCoffee, 4, walk ? 0.5 : G.r);
  const k = exactly(x, isCoffee, walk ? 0.5 : G.r);
  if (cof.length >= 2) out.push(section("Coffee runs", `${k ? `${count(k, "place")} for coffee or breakfast within ${walk ? "a 10-minute walk" : milesWord(G.r)}. ` : ""}${
    cap(esc(andList(catsOf(cof))))}:`, list(cof)));
  const take = pick(x, isQuick, 5, hi);
  if (take.length >= 3) out.push(section("Takeout to bring back", `${cap(esc(andList(catsOf(take))))}: food that travels, within ${span}.`, list(take)));
  const sit = pick(x, isSit, 5, walk ? 1.5 : G.r);
  if (sit.length >= 3) out.push(section(`An hour away from ${esc(x.the)}`, `For a sit-down meal: ${esc(andList(catsOf(sit)))}, closest first.`, list(sit)));
  const bf = breakfastSection(x, "Breakfast nearby", walk ? 1 : G.r);
  out.push(bf);
  const dt = dietSection(x, `near ${x.the}`);
  out.push(dt);
  const rest = [walk ? "the shortest walks" : "the closest places", cof.length >= 2 && "coffee runs", take.length >= 3 && "takeout to bring back",
    sit.length >= 3 && "a sit-down meal away from it", bf && "breakfast", dt && "food for special diets"].filter(Boolean);
  const opener = walk
    ? `${cap(count(B(1), "place"))} to eat ${isAre(B(1))} within a 20-minute walk of ${esc(name)}${week.length >= 7 ? ", enough for a different kind of food every day of a week-long stay" : ""}.`
    : `Most of the food near ${esc(name)} is a short drive away: ${count(B(1), "place")} within a mile and ${fmt(G.n)} within ${milesWord(G.r)}. When a stay runs for days, meals take planning.`;
  const plan = week.length >= 4
    ? `The week below runs through ${esc(andList(week.map((p) => catWord(p.c))))}, one place for each, then ${andList(rest)}.`
    : `Below: ${andList(rest)}.`;
  return {
    h1: `Restaurants Near ${esc(v.n)}: A Week of Meals for Families`,
    titles: [`Restaurants Near ${v.n}: A Week of Meals Nearby`, `Restaurants Near ${x.who}: A Week of Meals Nearby`,
      `Restaurants Near ${x.who} for Families`, `Restaurants Near ${x.who}`],
    desc: week.length >= 4
      ? fitDesc(`A week of meals near ${v.n}: ${count(week.length, "kind")} of food within ${span}, one place each, plus coffee, takeout and a sit-down break.`,
        `A week of meals near ${v.n}: ${count(week.length, "kind")} of food within ${span}, one place each, plus coffee and takeout.`,
        `A week of meals near ${x.who}: ${count(week.length, "kind")} of food within ${span}, one place each, plus coffee and takeout.`)
      : `Food near ${v.n} for a stay that runs for days: the closest places, coffee, takeout and a sit-down break, ${fmt(G.n)} places in all.`,
    lede: `${opener} ${plan}`,
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* Zoos and aquariums: food for a family day, by the kind of food. */
const FAMILY = ["Pizza", "Burgers", "Chicken", "Mexican", "Tacos", "Sandwiches", "Hot dogs", "Wings", "Barbecue", "Diner", "Italian", "American"];
function family(x) {
  const { v, rows, G, B, name } = x;
  const walk = walkable(B);
  const hi = walk ? 1 : G.r;
  const span = walk ? "a 20-minute walk" : milesWord(hi);
  const zoo = v.k === "zoo";
  const out = [];
  const boxes = FAMILY.map((c) => ({ c, ps: rows.filter((p) => p.c === c && p.mi <= hi) })).filter((b) => b.ps.length)
    .sort((a, b) => b.ps.length - a.ps.length || a.c.localeCompare(b.c)).slice(0, 6);
  if (boxes.length >= 3) out.push(section("Pick a kind of food", `Kinds of food most families can agree on: how many of each are within ${span}${
    hi < reach(x) ? "" : " on this list"}, and two of each.`, `
      <div class="vf-grid">
        ${boxes.map(({ c, ps }) => {
          const two = [...ps.filter((p) => !isElsewhere(p) && !shownRows.includes(p)), ...ps.filter((p) => isElsewhere(p) && !shownRows.includes(p))]
            .slice(0, 2).sort((a, b) => a.mi - b.mi);
          return `<div class="vf-box"><h3>${esc(c)}</h3><p>${count(ps.length, "place")}</p>${list(two)}</div>`;
        }).join("\n        ")}
      </div>`));
  const cof = pick(x, isCoffee, 3, walk ? 0.75 : G.r);
  if (cof.length >= 2) out.push(section("Coffee for the grown-ups", `${cap(esc(andList(catsOf(cof))))} on the way in.`, list(cof)));
  const sweet = pick(x, isSweet, 4, hi);
  if (sweet.length >= 2) out.push(section("A treat on the way home", `${cap(esc(andList(catsOf(sweet))))} within ${span}.`, list(sweet)));
  if (zoo) out.push(picnicSection(x, "Packing a picnic", hi, ` Check ${esc(x.the)}'s rules on outside food before you take it in.`));
  const sit = pick(x, isSit, 5, hi);
  if (sit.length >= 3) out.push(section("Dinner out after", `Sit-down places, closest first: ${esc(andList(catsOf(sit)))}.`, list(sit)));
  const so = standouts(x, 1);
  if (so.length) {
    const ps = pick(x, (p) => p.c === so[0][0], 3, G.r);
    out.push(section("Something different for the grown-ups", `${standoutLine(x, so[0])}${ps.length ? " The closest:" : ""}`, list(ps)));
  }
  const bands = walk ? [[0.25, "Within 5 minutes on foot"], [0.5, "Within 10 minutes"], [1, "Within 20 minutes"]]
    : [[0.5, "Within half a mile"], [1, "Within a mile"], [G.r, `Within ${milesWord(G.r)}`]];
  out.push(section("How far is the food?", "", table(["", "Places to eat"], bands.map(([mi, t]) => [t, fmt(upto(x, mi))]))));
  out.push(dietSection(x, `near ${x.the}`));
  const rest = [boxes.length >= 3 && "two places of each kind", cof.length >= 2 && "coffee for the grown-ups", sweet.length >= 2 && "a treat for the way home",
    out.some((h) => h.includes("Packing a picnic")) && "a picnic to pack", sit.length >= 3 && "dinner out after", so.length && "something different for the grown-ups"].filter(Boolean);
  const opener = boxes.length >= 3
    ? `The kinds of food most children will eat are close to ${esc(name)}: ${esc(catList(boxes.slice(0, 3).map((b) => [b.c, b.ps.length])))} within ${span}${hi < reach(x) ? "" : " among the places listed here"}.`
    : `${cap(count(G.n, "place"))} to eat ${isAre(G.n)} within ${milesWord(G.r)} of ${esc(name)}, sorted here for a day out with children.`;
  return {
    h1: `Restaurants Near ${esc(name)}: Eating Out with Kids`,
    titles: [`Restaurants Near ${name}: Eating Out with Kids`, `Restaurants Near ${x.who}: Eating Out with Kids`,
      `Restaurants Near ${x.who} for Families`, `Restaurants Near ${x.who}`],
    desc: `Family food near ${name}: ${fmt(G.n)} places within ${milesWord(G.r)}, by kind of food, with coffee, a treat for the way home${zoo ? ", a picnic" : ""} and dinner.`,
    lede: `${opener}${rest.length ? ` Below: ${andList(rest)}.` : ""}`,
    sections: out.filter(Boolean), mapAt: 1,
  };
}

/* A grid of kinds of food: how many of each within hi, and two of each, places
   no other page lists first. */
function kindGrid(x, kindsWanted, hi) {
  const boxes = kindsWanted.map((c) => ({ c, ps: x.rows.filter((p) => p.c === c && p.mi <= hi) })).filter((b) => b.ps.length)
    .sort((a, b) => b.ps.length - a.ps.length || a.c.localeCompare(b.c)).slice(0, 6);
  const html = `
      <div class="vf-grid">
        ${boxes.map(({ c, ps }) => {
          const two = [...ps.filter((p) => !isElsewhere(p) && !shownRows.includes(p)), ...ps.filter((p) => isElsewhere(p) && !shownRows.includes(p))]
            .slice(0, 2).sort((a, b) => a.mi - b.mi);
          return `<div class="vf-box"><h3>${esc(c)}</h3><p>${count(ps.length, "place")}</p>${list(two)}</div>`;
        }).join("\n        ")}
      </div>`;
  return { boxes, html };
}

/* Theme parks: the two meals outside the gates, breakfast on the way in and
   dinner on the way out, town by town. */
function parkday(x) {
  const { v, G, B, name } = x;
  const tl = towns(G);
  const gate = B(0.25);
  const outside = (p) => p.mi > 0.25;
  const out = [];
  out.push(section("Inside the gates or outside?", !gate
    ? `Nothing is listed within a quarter mile of ${esc(x.mapFrom)}, so every place below is outside the park: ${count(G.n, "place")} within ${milesWord(G.r)}.`
    : gate <= 5
      ? `${cap(count(gate, "listing"))} ${isAre(gate)} within a quarter mile of ${esc(x.mapFrom)}, and listings that close can be the park's own, behind
        the gates. The lists below start beyond that quarter mile, where ${count(G.n - gate, "place")} ${isAre(G.n - gate)} within ${milesWord(G.r)}.`
      : `${cap(count(gate, "listing"))} are within a quarter mile of ${esc(x.mapFrom)}; that close, many can be the park's own restaurants, where you
        need a ticket. Beyond that quarter mile ${count(G.n - gate, "more place")} ${isAre(G.n - gate)} within ${milesWord(G.r)}, and the lists below start there.`));
  out.push(breakfastSection(x, "Breakfast on the way in", G.r, outside));
  const sits = tl.length >= 2 ? [] : pick(x, (p) => outside(p) && isSit(p), 6, G.r);
  if (tl.length >= 2) {
    out.push(section("Dinner on the way out, town by town", "", townTable(x, `From ${esc(x.the)}`)));
    for (const t of tl.slice(0, 4)) {
      const ps = pick(x, (p) => outside(p) && sameTown(t)(p) && isSit(p), 3);
      if (ps.length >= 2) out.push(`
      <h3>Sit-down in ${esc(t.t)}</h3>${list(ps)}`);
    }
  } else if (sits.length >= 3) {
    out.push(section("Dinner on the way out", `Sit-down places outside the gates: ${esc(andList(catsOf(sits)))}.`, list(sits)));
  }
  const quick = pick(x, (p) => outside(p) && isQuick(p), 5, G.r);
  if (quick.length >= 3) out.push(section("Something quick for the drive back", `${cap(esc(andList(catsOf(quick))))}, closest first.`, list(quick)));
  const group = pick(x, (p) => outside(p) && isShare(p), 5, G.r);
  if (group.length >= 3) out.push(section("Feeding the whole group", `${cap(esc(andList(catsOf(group))))}: food that splits easily.`, list(group)));
  const sweet = pick(x, (p) => outside(p) && isSweet(p), 4, G.r);
  if (sweet.length >= 2) out.push(section("A sweet stop", `${cap(esc(andList(catsOf(sweet))))} outside the park.`, list(sweet)));
  out.push(dietSection(x, `around ${x.the}`));
  const below = [out.some((h) => h.includes("Breakfast on the way in")) && "breakfast on the way in",
    out.some((h) => h.includes("Dinner on the way out")) && `dinner on the way out${tl.length >= 2 ? ", town by town" : ""}`,
    quick.length >= 3 && "something quick for the drive back", group.length >= 3 && "food for the whole group", sweet.length >= 2 && "a sweet stop"].filter(Boolean);
  return {
    h1: `Restaurants Near ${esc(name)}: Before and After the Park`,
    titles: [`Restaurants Near ${name}: Before and After the Park`, `Restaurants Near ${x.who}: Before and After the Park`,
      `Restaurants Near ${x.who} Outside the Park`, `Restaurants Near ${x.who}`],
    desc: `Food outside the gates of ${name}: breakfast on the way in, dinner on the way out${tl.length >= 2 ? " town by town" : ""} and a quick bite for the drive back. ${fmt(G.n)} places.`,
    lede: `${tl.length >= 2
      ? `The meals outside ${esc(name)} happen in ${esc(townsWord(tl))}: ${count(G.n - gate, "place")} to eat within ${milesWord(G.r)}${gate ? ", not counting those by the gates" : ""}.`
      : `${cap(count(G.n - gate, "place"))} to eat ${isAre(G.n - gate)} within ${milesWord(G.r)} of ${esc(name)}, outside its gates${tl[0] && tl[0].k * 2 > G.n ? `, most in ${esc(tl[0].t)}` : ""}.`}${
      below.length ? ` Below: ${andList(below)}.` : ""}`,
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* College football stadiums: food to pick up for the tailgate, then game day. */
const TAILGATE = ["Pizza", "Wings", "Barbecue", "Chicken", "Sandwiches", "Tacos", "Mexican", "Burgers", "Deli", "Hot dogs"];
function tailgate(x) {
  const { v, G, B, name, Name } = x;
  const walk = walkable(B);
  const hi = walk ? 1.5 : G.r;
  const span = walk ? "a mile and a half" : milesWord(hi);
  const out = [];
  const grid = kindGrid(x, TAILGATE, hi);
  if (grid.boxes.length >= 3) out.push(section("Food to pick up for the tailgate", `Kinds of food that feed a crowd: how many of each are within ${span}${
    hi < reach(x) ? "" : " on this list"}, and two of each.`, grid.html));
  out.push(walk
    ? section("Walk-up food before kickoff", `${cap(count(B(0.5), "place"))} to eat ${isAre(B(0.5))} within a 10-minute walk of ${esc(x.the)}:`, list(pick(x, () => true, 6, 0.5)))
    : section("The closest to the stadium", `${fewOnFoot(B)}, so most game-day food is a drive. Measured from ${esc(x.mapFrom)}:`,
      list(pick(x, () => true, 6, Infinity, -1, { strict: true }))));
  out.push(breakfastSection(x, "Breakfast before an early kickoff", hi));
  const sit = pick(x, isSit, 6, hi, walk ? 0.5 : -1);
  if (sit.length >= 3) out.push(section("Dinner after the game", `Sit-down places${walk ? " a little away from the crowd" : ""}: ${esc(andList(catsOf(sit)))}.`, list(sit)));
  if (walk) out.push(streetSection(x, "The game-day street: {street}"));
  const cof = pick(x, isCoffee, 3, hi);
  if (cof.length >= 2) out.push(section("Coffee for the morning drive", `${cap(esc(andList(catsOf(cof))))}, closest first.`, list(cof)));
  out.push(dietSection(x, `near ${x.the}`));
  const teams = v.teams ? `, home of ${v.k === "soccer" ? "" : "the "}${esc(v.teams)},` : "";
  const top = grid.boxes.slice(0, 2);
  const has = (h) => out.some((s) => s.includes(h));
  const plan = [grid.boxes.length >= 3 && (top.length === 2 ? `tailgate food (${esc(catWord(top[0].c))} and ${esc(catWord(top[1].c))} lead)` : "tailgate food"),
    walk ? "walk-up food before kickoff" : "the closest places for before the game", has("Breakfast before an early kickoff") && "breakfast for an early game",
    sit.length >= 3 && "dinner once it is over", has("The game-day street") && "the game-day street", cof.length >= 2 && "coffee for the drive"].filter(Boolean);
  return {
    h1: `Restaurants Near ${esc(v.n)}: Tailgate Food and Game Day`,
    titles: [`Restaurants Near ${v.n}: Tailgate Food and Game Day`, `Restaurants Near ${x.who}: Tailgate Food and Game Day`,
      `Restaurants Near ${x.who} for Tailgating`, `Restaurants Near ${x.who}`],
    desc: `Game day at ${v.n}: food to pick up for the tailgate, ${walk ? "walk-up food before kickoff" : "the closest to the stadium"}, breakfast and dinner after. ${fmt(G.n)} places.`,
    lede: `${esc(Name)}${teams} has ${count(G.n, "place")} to eat within ${milesWord(G.r)}${walk ? `, ${fmt(B(0.5))} of them within a 10-minute walk` : ""}.
        In the order a football Saturday goes: ${andList(plan)}.`,
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* ---- formats any kind of venue can take ---------------------------------------
 * Built on what every venue's listings have (counts by distance, by side, by
 * kind and by town, the closest 150 and the streets they are on), so the
 * venues of one kind can be spread across several page structures instead of
 * sharing one. A venue only gets one of these where its listings fill it
 * (fits(), and data/revive.json says which it has). */

/* Why people eat near a venue of each kind, inside a sentence. */
const WHY = {
  hospital: "on a visit, a long wait or a shift", museum: "before or after a visit", attraction: "on a visit", garden: "on a visit",
  mall: "on a shopping trip", casino: "on a stay", zoo: "on a day out", aquarium: "on a day out", themepark: "on a park day",
  stadium: "on game day", ballpark: "on game day", arena: "on an event night", soccer: "on match day", minorballpark: "on game day",
  springtraining: "during spring training", hockeyarena: "on game night", collegearena: "on game night", college: "on game day",
  natpark: "on a trip", ski: "on a ski trip", racetrack: "on race day", fairground: "on an event day", concert: "before a show",
  convention: "between sessions", station: "before a train", airport: "before a flight or a pickup", cruiseport: "before you board",
};
const why = (x) => WHY[x.v.k] || "nearby";

/* What sets a group of places apart (the places of one kind, on one street
   or on one side), as clauses, the most telling first: so the groups on one
   page, and the pages of one format, do not repeat one sentence with other
   numbers in it. `skip` leaves out what the group is (a street's street). */
function groupFacts(x, ps, skip = {}) {
  const { v } = x;
  const n = ps.length;
  const of = (k) => (k === n ? (n === 2 ? "both" : "all of them") : `${k} of the ${n}`);
  const out = [];
  if (n >= 4 && !skip.chain) {
    const ch = ps.filter((p) => p.chain).length;
    if (ch === 0) out.push([3, `none of the ${n} closest is a chain`]);
    else if (ch === n) out.push([3, `every one of the ${n} closest is a chain`]);
    else if (ch / n >= 0.6) out.push([2, `${ch} of the ${n} closest are chains`]);
    else if (ch / n <= 0.2) out.push([1.5, `only ${ch} of the ${n} closest ${ch === 1 ? "is a chain" : "are chains"}`]);
  }
  if (n >= 3 && !skip.street) {
    const st = commonStreet(ps);
    if (st && st[1] >= 3 && st[1] / n >= 0.4) out.push([1 + (2.5 * st[1]) / n, `${of(st[1])} ${st[1] === 1 ? "is" : "are"} on ${esc(st[0])}`]);
  }
  if (n >= 4 && !skip.side) {
    const by = new Map();
    for (const p of ps) if (p.mi > 0.05) { const sd = sideOf(v, p); by.set(sd, (by.get(sd) || 0) + 1); }
    const [sd, k] = [...by].sort((a, b) => b[1] - a[1])[0] || [];
    if (k && k / n >= 0.6) out.push([(2 * k) / n, `${of(k)} ${k === 1 ? "is" : "are"} ${k === n ? "" : "on "}the ${sd} side`.replace(" are the", " are on the")]);
  }
  if (n >= 3 && !skip.kind) {
    const ks = kinds(ps, 2);
    if (ks.length && ks[0][1] / n >= 0.3 && ks[0][1] >= 2) out.push([1.2 + ks[0][1] / n, commonest(ks)]);
  }
  if (n >= 3 && !skip.town) {
    const by = new Map();
    for (const p of ps) if (p.loc) { const t = townCase(p.loc); by.set(t, (by.get(t) || 0) + 1); }
    const [t, k] = [...by].sort((a, b) => b[1] - a[1])[0] || [];
    if (t && k / n >= 0.5 && t.toLowerCase() !== String(v.c || "").toLowerCase()) out.push([1.8, `${of(k)} ${k === 1 ? "is" : "are"} in ${esc(t)}`]);
  }
  const close = ps.filter((p) => p.mi <= 0.25).length;
  if (close >= 2 && !skip.close) out.push([1 + close / n, `${close === n ? (n === 2 ? "both are" : "all of them are") : `${close} ${close === 1 ? "is" : "are"}`} within 5 minutes on foot`]);
  return out.sort((a, b) => b[0] - a[0]).map(([, t]) => t);
}
/* "Pizza, sushi and tacos" for a list of places, or `or` when none of them has a kind. */
const kindsLead = (ps, or = "Places", n = 3) => { const ks = catsOf(ps).slice(0, n); return ks.length ? cap(esc(andList(ks))) : or; };
const clauses = (cs, max = 2) => (cs.length ? `; ${cs.slice(0, max).join(", and ")}` : "");

/* Counts as bars, scaled to the largest, with an optional note under each label. */
function barTable(head, rows, show = fmt) {
  const max = Math.max(...rows.map((r) => r[1])) || 1;
  return `
      <table class="rank-tbl">
        <thead><tr><th scope="col">${head[0]}</th><th scope="col">${head[1]}</th></tr></thead>
        <tbody>
          ${rows.map(([l, n, note]) => `<tr><th scope="row" class="sch">${l}${note ? `<small>${note}</small>` : ""}</th><td class="ct"><span class="bar">${
            n ? `<i style="width:${((70 * n) / max).toFixed(1)}%"></i>` : ""}<b>${show(n)}</b></span></td></tr>`).join("\n          ")}
        </tbody>
      </table>`;
}
const tiles = (ts) => `
      <div class="stats">
        ${ts.map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join("\n        ")}
      </div>`;
/* "Pizza (Kreate Pizza, 1.2 miles)": a place named inside a sentence. */
const inline = (p, withDist = true) => `${placeLink(p)} (${esc(catWord(p.c || "food"))}${withDist ? `, ${dist(p.mi)}` : ""})`;
/* The street a listing is on, without its number or suite. */
const streetOf = (p) => String(p.st || "").replace(/^\s*\d+[A-Za-z]?(?:-\d+)?\s+/, "").split(/,|\s(?:ste|suite|unit|#)\b/i)[0].trim();
function commonStreet(ps) {
  const by = new Map();
  for (const p of ps) { const s = streetOf(p); if (s && /[a-z]/i.test(s)) by.set(s, (by.get(s) || 0) + 1); }
  return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || null;
}
/* The chains among the closest, by how many locations each has there. */
function chainCounts(rows) {
  const by = new Map();
  for (const p of rows.filter((q) => q.chain)) { const n = chainName(p.n, p.loc); by.set(n, (by.get(n) || 0) + 1); }
  return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
/* Counted bands out from the venue: on foot where it is a walk, in miles where it is a drive. */
function bandRows(x, walk) {
  const { G } = x;
  const bands = walk ? [[0.25, "Within 5 minutes on foot"], [0.5, "Within 10 minutes"], [1, "Within 20 minutes"], [G.r > 1 ? G.r : null, `Within ${milesWord(G.r)}`]]
    : [[0.5, "Within half a mile"], [1, "Within a mile"], [2, "Within 2 miles"], [3, "Within 3 miles"], [G.r > 3 ? G.r : null, `Within ${milesWord(G.r)}`]];
  return bands.filter(([mi]) => mi && mi <= G.r).map(([mi, t]) => [t, upto(x, mi)]);
}

/* How the food falls by distance, as a heading. */
function farWord(x) {
  const { G, B } = x;
  const near1 = upto(x, Math.min(1, G.r)) / G.n;
  return G.r <= 1 ? (B(0.5) / G.n >= 0.5 ? "Half of it or more within a 10-minute walk" : "Most of it 10 to 20 minutes away on foot")
    : near1 >= 0.6 ? "Most of it within a mile" : near1 >= 0.3 ? `${near1 >= 0.45 ? "About half" : "A third or more"} of it within a mile`
      : "Most of it more than a mile away";
}
/* Sections in order of their weight, heaviest first: what is furthest from
   the usual comes first, so pages of one format rarely share an order. */
const byWeight = (ws) => ws.filter(([, h]) => h).sort((a, b) => b[0] - a[0]).map(([, h]) => h);

/* By the numbers: how much food, what kind, how chain-heavy and where, in
   counts and bars before any list. */
function census(x) {
  const { v, rows, G, B, name, sc } = x;
  const walk = walkable(B);
  const ch = Math.round((100 * G.chains) / G.n);
  const cats = (G.cats || []).filter(([, k]) => k > 0);
  const kindsN = new Set(rows.filter((p) => p.c).map((p) => p.c)).size;
  const rest = [];
  if (cats.length >= 3) {
    const [a, b, c] = cats.map(([k]) => esc(catWord(k)));
    const pct = Math.round((100 * cats[0][1]) / G.n);
    rest.push([1 + pct / 8, section(`${cap(a)}, ${b} and ${c} lead`, `${cap(a)} alone is ${pct}% of the ${fmt(G.n)} places within ${milesWord(G.r)}${
      cats.length >= 8 ? `, and ${esc(catWord(cats[7][0]))}, eighth, has ${fmt(cats[7][1])}` : ""}. Every listing counted, with the closest of each kind:`,
    barTable(["Kind of food", "Places"], cats.slice(0, 8).map(([k, n]) => {
      const p = rows.find((q) => q.c === k);
      return [esc(k), n, p ? `closest: ${placeLink(p)}, ${dist(p.mi)}` : ""];
    }))), "the kinds of food"]);
  }
  const so = standouts(x, 3);
  if (so.length) rest.push([Math.min(so[0][2], 10) / 2, section(`Commoner here than across the US: ${esc(andList(so.map(([l]) => catWord(l))))}`,
    `How many times as common within ${milesWord(sc.r)} of ${esc(x.the)} as in the country as a whole:`,
    barTable(["Kind of food", "Times as common"], so.map(([l, , t, k]) => [cap(esc(catWord(l))), t, `${fmt(k)} of the ${fmt(sc.n)} places within ${milesWord(sc.r)}`]),
      (t) => timesWord(t).replace(" times", "×"))), `what the area has more of than most, ${esc(catWord(so[0][0]))} first`]);
  rest.push([0.9, section(farWord(x), "", barTable(["", "Places to eat"], bandRows(x, walk))), "how far it all is"]);
  if (G.sides) {
    const sides = SIDES.map((s) => [s, G.sides[s] || 0]).filter(([, k]) => k).sort((a, b) => b[1] - a[1]);
    const tot = sides.reduce((t, [, k]) => t + k, 0);
    if (sides.length >= 2) rest.push([(4 * sides[0][1]) / tot - 0.5, section(`The ${sides[0][0]} side has the most`, sides[0][1] >= 2 * sides[1][1]
      ? `More than twice as many places within a mile as the ${sides[1][0]}, the next busiest side:` : `Within a mile, ahead of the ${sides[1][0]}:`,
    barTable(["Side", "Places within a mile"], sides.map(([s, k]) => {
      const ks = kinds(rows.filter((p) => p.mi <= 1 && sideOf(v, p) === s), 1);
      return [cap(s), k, ks.length ? `most often ${esc(catWord(ks[0][0]))}` : ""];
    }))), `which side has the most, the ${sides[0][0]}`]);
  }
  const three = cats.slice(0, 3).map(([c]) => [c, pick(x, (p) => p.c === c, 2)]).filter(([, ps]) => ps.length);
  if (three.length >= 2) rest.push([0.8, section(`The closest ${esc(andList(three.map(([c]) => catWord(c))))}`, "", three.map(([c, ps]) => `
      <h3>${esc(c)}</h3>${list(ps)}`).join("")), "the closest of the commonest kinds"]);
  const cc = chainCounts(rows);
  const indep = pick(x, (p) => !p.chain, 5, G.r);
  if (indep.length >= 2) rest.push([0.5 + Math.abs(ch - US_CHAINS) / 10, section(ch <= 20 ? "Few chains" : ch >= 50 ? "Mostly chains" : "Chains and independents",
    `${ch}% of the ${count(G.n, "place")} within ${milesWord(G.r)} ${ch === 1 ? "is a chain" : "are chains"}.${
      cc.length ? cc[0][1] > 1 ? ` The chains with the most locations among the closest ${fmt(rows.length)}: ${esc(andList(cc.slice(0, 4).map(([n, k]) => `${n} (${k})`)))}.`
        : ` The closest chains: ${esc(andList(cc.slice(0, 4).map(([n]) => n)))}.` : ""} ${kindsLead(indep)} among the closest independent places:`, list(indep)), ch <= 20 ? "how few chains there are" : "the chains"]);
  rest.sort((a, b) => b[0] - a[0]);
  const out = [section(walk ? `Counted on foot from ${esc(x.the)}` : `Counted from ${esc(x.the)}`, "", tiles(walk
    ? [[fmt(B(0.25)), "within 5 minutes on foot"], [fmt(B(0.5)), "within 10 minutes on foot"], [fmt(upto(x, 1)), "within a mile"],
      G.r > 1 ? [fmt(G.n), `within ${milesWord(G.r)}`] : [fmt(B(0.75)), "within 15 minutes on foot"],
      [`${ch}%`, `chains, against ${US_CHAINS}% across the US`], [fmt(kindsN), `kinds of food among the ${fmt(rows.length)} closest`]]
    : [[fmt(B(0.5)), "within half a mile"], [fmt(upto(x, 1)), "within a mile"], [fmt(G.n), `within ${milesWord(G.r)}`],
      [`${ch}%`, `chains, against ${US_CHAINS}% across the US`], [fmt(kindsN), `kinds of food among the ${fmt(rows.length)} closest`],
      [r1(rows[0].mi) < 0.1 ? "&lt;0.1" : String(r1(rows[0].mi)), `${r1(rows[0].mi) === 1 ? "mile" : "miles"} to the closest place to eat`]])),
  ...rest.map(([, h]) => h), dietSection(x, `near ${x.the}`)];
  const lead = cats.length >= 2 ? `; ${esc(catWord(cats[0][0]))} leads with ${fmt(cats[0][1])}, then ${esc(catWord(cats[1][0]))} with ${fmt(cats[1][1])}` : "";
  return {
    h1: `Restaurants Near ${esc(v.n)}, by the Numbers`,
    titles: [`Restaurants Near ${v.n} by the Numbers`, `Restaurants Near ${x.who} by the Numbers`, `Restaurants Near ${x.who}: The Numbers`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`${fmt(G.n)} places to eat within ${milesWord(G.r)} of ${name}, counted: ${fmt(B(0.5))} within a 10-minute walk, ${ch}% chains${cats[0] ? `, ${catWord(cats[0][0])} the commonest kind` : ""}.`,
      `${fmt(G.n)} places to eat within ${milesWord(G.r)} of ${x.who}, counted: ${fmt(B(0.5))} within a 10-minute walk and ${ch}% chains.`,
      `${fmt(G.n)} places to eat near ${x.who}, counted by distance, kind of food and side, with the closest of each.`),
    lede: `How much is there to eat around ${esc(name)}, and what kind? ${cap(count(G.n, "place"))} within ${milesWord(G.r)}, ${fmt(B(0.5))} of them within a
        10-minute walk${lead}. The counts come first, then ${rest.length ? rest[0][2] : "the places"}.`,
    said: ["chains", "kind", "standout"], mapHead: "The places named, on a map",
    sections: out.filter(Boolean), mapAt: 3,
  };
}

/* Street by street: the streets around a venue with the most places to eat,
   what each leans toward and its closest places, then the side streets. */
function streets(x) {
  const { v, rows, G, B, name, sc } = x;
  const walk = walkable(B);
  const sts = (sc.st || []).map(([st, n]) => ({ st, n, ps: onStreet(rows, st) })).filter((s) => s.ps.length >= 2);
  const out = [];
  const on = new Set();
  sts.forEach((s, i) => {
    for (const p of s.ps) on.add(p);
    const ps = pick(x, (p) => s.ps.includes(p), 5);
    const first = s.ps[0];
    const rank = i === 0 ? `The busiest food street within ${milesWord(sc.r)} of ${esc(x.the)}`
      : i === 1 ? `Second to ${esc(sts[0].st)}` : `Behind ${esc(andList(sts.slice(0, i).map((t) => t.st)))}`;
    const at = first.mi <= 0.25 ? `it starts about ${mins(first.mi)} minutes on foot from ${esc(x.mapFrom)}`
      : first.mi <= 1 ? `its closest listing is ${dist(first.mi)} away, about ${mins(first.mi)} minutes on foot`
        : `its closest listing is ${dist(first.mi)} from ${esc(x.mapFrom)}`;
    out.push(section(`${esc(s.st)}: ${count(s.n, "place")} to eat`, `${rank}, and ${at}${clauses(groupFacts(x, s.ps, { street: true }))}.`, list(ps)));
  });
  const between = oneOfEach(x, rows.filter((p) => !on.has(p) && p.mi <= (walk ? 1 : G.r)), 6);
  if (between.length >= 3) out.push(section(`Off ${esc(andList(sts.slice(0, 2).map((s) => s.st)))}`, `Places on the other streets, one of each kind: ${esc(andList(catsOf(between)))}.`, list(between)));
  const closest = pick(x, () => true, 5, Infinity, -1, { strict: true });
  const cst = commonStreet(closest);
  out.push(section("The closest of all", `${kindsLead(closest, "Places", 4)}, measured from ${esc(x.mapFrom)}${cst && cst[1] >= 2 ? `, ${cst[1]} of them on ${esc(cst[0])}` : ""}:`, list(closest)));
  out.push(dietSection(x, `near ${x.the}`));
  const top3 = sts.slice(0, 3);
  return {
    h1: `Restaurants Near ${esc(v.n)}, Street by Street`,
    titles: [`Restaurants Near ${v.n}, Street by Street`, `Restaurants Near ${x.who}, Street by Street`, `Restaurants Near ${x.who} by Street`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`The streets near ${name} with the most places to eat: ${andList(top3.map((s) => `${s.st} (${s.n})`))}, each with its kinds of food and closest places.`,
      `The streets near ${x.who} with the most places to eat: ${andList(top3.slice(0, 2).map((s) => `${s.st} (${s.n})`))}, with the closest places on each.`,
      `The food streets near ${x.who}: ${andList(top3.slice(0, 2).map((s) => `${s.st} (${s.n})`))}, with the closest places on each.`,
      `The streets near ${x.who} with the most places to eat, with the kinds of food and closest places on each.`),
    lede: `${esc(top3[0].st)} leads the streets around ${esc(name)} with ${fmt(top3[0].n)} of the ${fmt(sc.n)} places to eat within ${milesWord(sc.r)}${top3.length > 1
      ? `, then ${esc(andList(top3.slice(1).map((s) => `${s.st} with ${fmt(s.n)}`)))}` : ""}. ${top3.reduce((t, s) => t + s.n, 0) * 2 >= sc.n
      ? "Between them they hold half the places or more." : top3.reduce((t, s) => t + s.n, 0) * 4 >= sc.n ? "Between them they hold a quarter of the places or more."
        : "The rest are spread over many smaller streets."} For eating ${why(x)}, here they are street by street.`,
    said: ["street"], mapHead: "The streets on a map",
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* Kind by kind: the kinds of food near the venue, the commonest first, each
   with its count and closest places, then the kinds there are only one or two of. */
function cuisines(x) {
  const { v, rows, G, name } = x;
  const exact = new Map((G.cats || []).map(([c, k]) => [c, k]));
  const by = new Map();
  for (const p of rows) if (p.c && !DIET.has(p.c)) { if (!by.has(p.c)) by.set(p.c, []); by.get(p.c).push(p); }
  const groups = [...by].map(([c, ps]) => ({ c, ps, k: exact.get(c) || 0 }))
    .sort((a, b) => (b.k || b.ps.length) - (a.k || a.ps.length) || b.ps.length - a.ps.length || a.c.localeCompare(b.c));
  const main = groups.filter((g) => g.ps.length >= 2).slice(0, 8);
  const rare = groups.filter((g) => g.ps.length <= 2 && !main.includes(g));
  const out = [];
  out.push(section(`From ${esc(catWord(groups[0].c))} to ${esc(catWord(groups[groups.length - 1].c))}`, `${cap(count(groups.length, "kind"))} of food among the ${fmt(rows.length)} places closest to ${esc(x.mapFrom)}, with how many of each:`, `
      <p class="pills">
        ${groups.slice(0, 28).map((g) => `<span class="pill pill--plain">${esc(g.c)} <span class="ct">${g.ps.length}</span></span>`).join("\n        ")}
      </p>`));
  for (const g of main) {
    const ps = pick(x, (p) => p.c === g.c, 3);
    const first = g.ps[0];
    const many = g.k ? `${cap(count(g.k, "place"))} within ${milesWord(G.r)}` : `${cap(count(g.ps.length, "place"))} among the closest`;
    const at = first.mi <= 0.25 ? `the closest about ${mins(first.mi)} minutes on foot` : first.mi <= 1 ? `the closest ${dist(first.mi)} away`
      : `the closest a drive of ${dist(first.mi)}`;
    const so = (x.sc.hi || []).find(([l, , t, k]) => l === g.c && t >= 2 && k >= 3);
    out.push(section(`${esc(g.c)} near ${esc(x.the)}`, `${many}, ${at}${so ? `; ${timesWord(so[2])} as common as across the US` : ""}${
      clauses(groupFacts(x, g.ps, { kind: true }), so ? 1 : 2)}.`, list(ps)));
  }
  if (rare.length >= 3) {
    const ps = rare.slice(0, 8).map((g) => g.ps[0]);
    out.push(section(`Rarer finds: ${esc(andList(rare.slice(0, 3).map((g) => catWord(g.c))))}${rare.length > 3 ? " and more" : ""}`,
      `${cap(count(rare.length, "kind"))} of food have only one or two places among the closest. The nearest ${esc(catWord(rare[0].c))}, ${esc(catWord(rare[1].c))} and the rest:`, list(ps)));
  }
  out.push(dietSection(x, `near ${x.the}`));
  const m3 = main.slice(0, 3).map((g) => catWord(g.c));
  return {
    h1: `Restaurants Near ${esc(v.n)} by Cuisine`,
    titles: [`Restaurants Near ${v.n} by Cuisine`, `Restaurants Near ${x.who} by Cuisine`, `Restaurants Near ${x.who} by Kind of Food`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`Restaurants near ${name} by cuisine: ${catList(main.slice(0, 4).map((g) => [g.c, g.k || g.ps.length]))} and ${groups.length - 4} more kinds, each with its closest places.`,
      `Restaurants near ${x.who} by cuisine: ${catList(main.slice(0, 3).map((g) => [g.c, g.k || g.ps.length]))} and ${groups.length - 3} more kinds of food.`),
    lede: `What kind of food is near ${esc(name)}? ${cap(count(groups.length, "kind"))} among the ${fmt(rows.length)} closest places${m3.length === 3
      ? `, ${esc(m3[0])}, ${esc(m3[1])} and ${esc(m3[2])} the commonest` : ""}${rare.length >= 3 ? `, and ${count(rare.length, "kind")} with only one or two places` : ""}.
        Each kind gets its own short list below, for eating ${why(x)}.`,
    said: ["kind"], mapHead: "Every kind on a map",
    sections: out.filter(Boolean), mapAt: 3,
  };
}

/* Who is eating: alone, as two, with children, with a crowd, or meeting over coffee. */
const SOLO = new Set(["Sandwiches", "Deli", "Burgers", "Hot dogs", "Tacos", "Poke", "Ramen", "Salad", "Soup", "Falafel", "Kebabs",
  "Cheesesteak", "Dumpling", "Empanada", "Health food", "Noodles", "Pho"]);
const PARTY = [
  ["solo", "Eating alone", "Counter food, quick to order and fine on your own", (p) => SOLO.has(p.c), "eating alone"],
  ["two", "For two", "Independent sit-down places", (p) => isSit(p) && !p.chain, "a meal for two"],
  ["kids", "With children", "The kinds of food most children will eat", (p) => FAMILY.includes(p.c), "eating with children"],
  ["crowd", "With a crowd", "Food that splits easily across a big table", isShare, "feeding a crowd"],
  ["meet", "Meeting someone", "Coffee shops and bakeries, for a coffee and a talk", isCoffee, "meeting someone"],
];
function partyGroups(x) {
  const walk = walkable(x.B);
  const hi = walk ? 1 : x.G.r;
  return PARTY.map(([key, h, what, t, noun]) => {
    const all = x.rows.filter((p) => p.mi <= hi && t(p));
    return { key, h, what, t, noun, all, k: exactly(x, t, hi) };
  }).filter((g) => g.all.length >= 2);
}
function party(x) {
  const { v, G, B, name } = x;
  const walk = walkable(B);
  const hi = walk ? 1 : G.r;
  const span = walk ? "a 20-minute walk" : milesWord(hi);
  const n = (g) => (g.k !== null ? g.k : g.all.length);
  const gs = partyGroups(x).sort((a, b) => n(b) - n(a));
  const out = [];
  out.push(section(`Most choice: ${gs[0].noun}`, `Places within ${span}${gs.some((g) => g.k === null) ? ", counted among the closest" : ""}, by who they suit:`,
    table(["Who", "Kinds of food", "Places", "Closest"], gs.map((g) => {
      const ks = kinds(g.all, 3).map(([c]) => catWord(c));
      return [g.h, esc(andList(ks)), fmt(n(g)), `${placeLink(g.all[0])}, ${dist(g.all[0].mi)}`];
    }))));
  for (const g of gs) {
    const ps = pick(x, g.t, 5, hi);
    if (ps.length < 2) continue;
    const ks = kinds(g.all, 1);
    out.push(section(`${g.h}: ${count(n(g), "place")}${ks.length ? `, most often ${esc(catWord(ks[0][0]))}` : ""}`,
      `${g.what}, the closest ${dist(ps[0].mi)} away${clauses(groupFacts(x, g.all.slice(0, 20), { kind: true }), 1)}.`, list(ps)));
  }
  out.push(dietSection(x, `near ${x.the}`));
  const by = Object.fromEntries(gs.map((g) => [g.key, g]));
  const parts = [by.solo && `${fmt(n(by.solo))} for a quick meal alone`, by.two && `${fmt(n(by.two))} independent sit-down places for two`,
    by.kids && `${fmt(n(by.kids))} that most children will eat at`, by.crowd && `${fmt(n(by.crowd))} that feed a crowd`].filter(Boolean);
  return {
    h1: `Restaurants Near ${esc(v.n)}: For One, Two or a Crowd`,
    titles: [`Restaurants Near ${v.n}: For One, Two or a Crowd`, `Restaurants Near ${x.who}: For One, Two or a Crowd`,
      `Restaurants Near ${x.who} for Groups and Families`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`Where to eat near ${name} by who is coming: ${andList(parts.slice(0, 3))}, with the closest of each.`,
      `Where to eat near ${x.who} by who is coming: alone, for two, with children or with a crowd, with the closest of each.`,
      `Where to eat near ${x.who}: alone, for two, with children or with a crowd, with the closest of each.`),
    lede: `Who are you eating with? Within ${span} of ${esc(name)}${gs.some((g) => g.k === null) ? ", among the closest places," : ""} there are ${andList(parts)}.
        The groups below run from ${gs[0].noun}, where there is the most choice, to ${gs[gs.length - 1].noun}.`,
    said: [], mapHead: "On a map",
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* North, south, east and west: which way to head, side by side. */
function compassSides(x) {
  const { v, rows, G, B } = x;
  const walk = walkable(B) && !!G.sides;
  const hi = walk ? 1 : G.r;
  return { walk, hi, sides: SIDES.map((s) => {
    const ps = rows.filter((p) => p.mi <= hi && p.mi > 0.03 && sideOf(v, p) === s);
    return { s, k: walk ? G.sides[s] || 0 : ps.length, ps };
  }).filter((g) => g.k && g.ps.length >= 2).sort((a, b) => b.k - a.k) };
}
function compass(x) {
  const { v, G, name } = x;
  const { walk, hi, sides } = compassSides(x);
  const within = walk ? "a mile" : `${milesWord(G.r)}, among the closest ${fmt(x.rows.length)}`;
  const out = [];
  out.push(section(`Head ${sides[0].s} for the most`, `Places to eat within ${within}, by side of ${esc(x.the)}:`,
    barTable(["Side", "Places to eat"], sides.map((g) => {
      const ks = kinds(g.ps, 1);
      return [cap(g.s), g.k, ks.length ? `most often ${esc(catWord(ks[0][0]))}; closest ${dist(g.ps[0].mi)}` : `closest ${dist(g.ps[0].mi)}`];
    }))));
  const per = sides.length >= 4 ? 4 : 6;
  for (const g of sides) {
    const ks = kinds(g.ps, 3);
    const ps = pick(x, (p) => g.ps.includes(p), per);
    const facts = groupFacts(x, g.ps.slice(0, 20), { side: true, kind: true });
    out.push(section(`${cap(g.s)} of ${esc(x.the)}: ${count(g.k, "place")}`, `${ks.length ? cap(commonest(ks)) : "A mix"}, the closest ${dist(g.ps[0].mi)} away${
      clauses(facts)}.`, list(ps)));
  }
  const center = x.rows.filter((p) => p.mi <= 0.03);
  if (center.length) out.push(section(`Right at ${esc(x.the)}`, `${cap(count(center.length, "listing"))} ${isAre(center.length)} at the middle of ${esc(x.the)} itself, on no side of it:`, list(center.slice(0, 4))));
  out.push(dietSection(x, `near ${x.the}`));
  const [a, b] = sides;
  return {
    h1: `Restaurants Near ${esc(v.n)}: North, South, East and West`,
    titles: [`Restaurants Near ${v.n}: North, South, East and West`, `Restaurants Near ${x.who}: North, South, East and West`,
      `Restaurants Near ${x.who} by Direction`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`Restaurants near ${name} by direction: ${andList(sides.map((g) => `${fmt(g.k)} ${g.s}`))} within ${walk ? "a mile" : milesWord(G.r)}, with the kinds of food and closest places each way.`,
      `Restaurants near ${x.who} by direction, ${walk ? "within a mile" : `within ${milesWord(G.r)}`}: how many lie each way, what they serve and the closest on each side.`,
      `Restaurants near ${x.who} by direction: how many lie each way, what they serve and the closest on each side.`),
    lede: `Which way should you head from ${esc(name)}? Within ${within}: ${andList(sides.map((g) => `${fmt(g.k)} to the ${g.s}`))}. ${b && a.k >= 2 * b.k
      ? `The ${a.s} side has more than twice as many as any other.` : `The ${a.s} side has the most${b ? `, with the ${b.s} close behind` : ""}.`} Each side below
        has what it leans toward and its closest places, for eating ${why(x)}.`,
    said: [], mapHead: "Each side on a map",
    sections: out.filter(Boolean), mapAt: 1,
  };
}

/* The closest of each kind: one table, every kind of food and its nearest place. */
function nearest(x) {
  const { v, rows, G, B, name } = x;
  const walk = walkable(B);
  const seen = new Set(), firsts = [];
  for (const p of rows) if (p.c && !seen.has(p.c)) { seen.add(p.c); firsts.push(p); }
  const rest = [];
  const common = kinds(rows, 3).map(([c]) => [c, pick(x, (p) => p.c === c, 2)]).filter(([, ps]) => ps.length);
  const table1 = section("The closest of each kind", `From ${esc(catWord(firsts[0].c))}, ${dist(firsts[0].mi)} away, to ${esc(catWord(firsts[Math.min(17, firsts.length - 1)].c))}, ${
    dist(firsts[Math.min(17, firsts.length - 1)].mi)}: the nearest place of each kind, nearest first.`, table(["Kind of food", "Closest place", walk ? "On foot" : "Distance"], firsts.slice(0, 18).map((p) =>
    [esc(p.c), placeLink(p), walk && p.mi <= 1.5 ? `about ${mins(p.mi)} min (${dist(p.mi)})` : dist(p.mi)])));
  if (common.length >= 2) rest.push([1 + common.length / 4, section(`More ${esc(andList(common.map(([c]) => catWord(c))))}`,
    "", common.map(([c, ps]) => `
      <h3>${esc(c)}</h3>${list(ps)}`).join(""))]);
  const needs = [["Coffee", isCoffee], ["A quick bite", isQuick], ["Something sweet", isSweet], ["A sit-down meal", isSit]]
    .map(([h, t]) => [h, pick(x, t, 2)]).filter(([, ps]) => ps.length);
  if (needs.length >= 3) rest.push([1.2, section("If the closest is not the one", "", `
      <div class="vf-grid">
        ${needs.map(([h, ps]) => `<div class="vf-box"><h3>${h}</h3>${list(ps)}</div>`).join("\n        ")}
      </div>`)]);
  const far = firsts.filter((p) => p.mi > (walk ? 0.5 : 2));
  if (far.length >= 3) rest.push([0.5 + far.length / 10, section(`${cap(count(far.length, "kind"))} of food ${walk ? "more than ten minutes away" : "more than 2 miles away"}`,
    `The kinds whose closest place is ${walk ? "beyond a 10-minute walk" : "a longer drive"}: ${esc(andList(far.slice(0, 6).map((p) => catWord(p.c))))}${far.length > 6 ? " and more" : ""}.`, "")]);
  rest.push([0.9, section(farWord(x), `Every place to eat counted, by ${walk ? "time on foot" : "distance"}:`, barTable(["", "Places to eat"], bandRows(x, walk)))]);
  const out = [table1, ...byWeight(rest), dietSection(x, `near ${x.the}`)];
  const f3 = firsts.slice(0, 3);
  return {
    h1: `Restaurants Near ${esc(v.n)}: The Closest of Each Kind`,
    titles: [`Restaurants Near ${v.n}: The Closest of Each Kind`, `Restaurants Near ${x.who}: The Closest of Each Kind`, `Closest Restaurants to ${x.who}`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`The closest restaurant of each kind to ${name}: ${andList(f3.map((p) => `${catWord(p.c)} ${dist(p.mi)} away`))}, and ${firsts.length - 3} more kinds of food.`,
      `The closest restaurant of each kind to ${x.who}: ${andList(f3.slice(0, 2).map((p) => `${catWord(p.c)} ${dist(p.mi)} away`))}, and ${firsts.length - 2} more kinds.`,
      `The closest restaurant of each kind to ${x.who}, for ${fmt(firsts.length)} kinds of food, nearest first.`),
    lede: `The closest place to eat to ${esc(name)} is ${placeLink(rows[0])}, ${dist(rows[0].mi)} away${rows[0].c ? `, listed as ${esc(catWord(rows[0].c))}` : ""}. For each
        of the ${count(firsts.length, "kind")} of food among the closest ${fmt(rows.length)} places, the nearest one${walk ? " and how long the walk is" : ""}.`,
    said: [], mapHead: "The nearest of each, on a map",
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* The independent places: what they serve, the closest, one of each kind, and the chains last. */
function locals(x) {
  const { v, rows, G, name } = x;
  const ip = 100 - Math.round((100 * G.chains) / G.n);
  const indie = rows.filter((p) => !p.chain);
  const ks = kinds(indie, 8);
  const first = section(ks.length >= 3 ? `The independents: ${esc(catWord(ks[0][0]))}, ${esc(catWord(ks[1][0]))} and ${esc(catWord(ks[2][0]))} lead` : "What the independents serve",
    "", barTable(["Kind of food", "Independent places"], ks.map(([c, k]) => {
      const p = indie.find((q) => q.c === c);
      return [esc(c), k, p ? `closest: ${placeLink(p)}, ${dist(p.mi)}` : ""];
    })));
  const rest = [];
  const near = pick(x, (p) => !p.chain, 6, Infinity, -1, { strict: true });
  rest.push([1.5, section("The closest independents", `${kindsLead(near, "Places", 4)}, measured from ${esc(x.mapFrom)}:`, list(near))]);
  const each = oneOfEach(x, indie.filter((p) => !shownRows.includes(p)), 6);
  if (each.length >= 3) rest.push([1, section(`${cap(esc(andList(catsOf(each).slice(0, 3))))} and more, no chains`, `One place of each kind${clauses(groupFacts(x, each, { kind: true }), 1)}:`, list(each))]);
  const so = standouts(x, 2);
  if (so.length) {
    const ps = pick(x, (p) => p.c === so[0][0] && !p.chain, 3, G.r);
    rest.push([Math.min(so[0][2], 10) / 3, section(so.length > 1 ? "What this area has more of than most" : `More ${esc(catWord(so[0][0]))} than most of the US`,
      `${so.map((s) => standoutLine(x, s)).join(" ")}${ps.length ? ` The closest independent ${esc(catWord(so[0][0]))} places:` : ""}`, list(ps))]);
  }
  const cc = chainCounts(rows);
  const chains = pick(x, (p) => p.chain, 4, G.r);
  if (chains.length >= 2) rest.push([0.4, section(cc.length >= 2 ? `Familiar names: ${esc(cc[0][0])}, ${esc(cc[1][0])} and others` : "Familiar names",
    `The chains closest to ${esc(x.the)}${cc[0] && cc[0][1] > 1 ? `; ${esc(cc[0][0])} has the most locations among the closest ${fmt(rows.length)}, with ${fmt(cc[0][1])}` : ""}:`, list(chains))]);
  const out = [first, ...byWeight(rest.slice(0, -1)), ...rest.slice(-1).map(([, h]) => h), dietSection(x, `near ${x.the}`)];
  return {
    h1: `Independent Restaurants Near ${esc(v.n)}`,
    titles: [`Independent Restaurants Near ${v.n}`, `Independent Restaurants Near ${x.who}`, `Local Restaurants Near ${x.who}`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`${ip}% of the ${fmt(G.n)} places to eat near ${name} are independent. What they serve (${catList(ks.slice(0, 3))}), the closest and one of each kind.`,
      `${ip}% of the ${fmt(G.n)} places to eat near ${x.who} are independent: what they serve, the closest and one of each kind.`),
    lede: `${ip}% of the ${count(G.n, "place")} to eat within ${milesWord(G.r)} of ${esc(name)} are independent, against ${100 - US_CHAINS}% across the US.
        ${ks.length >= 2 ? `The independents lean toward ${esc(catWord(ks[0][0]))} and ${esc(catWord(ks[1][0]))}. ` : ""}The closest is ${near[0] && near[0].c
      ? `${/^[AEIOU]/i.test(catWord(near[0].c)) ? "an" : "a"} ${esc(catWord(near[0].c))} place` : "one"} ${dist(near[0].mi)} away; the chains come last.`,
    said: ["chains"], mapHead: "The independents on a map",
    sections: out.filter(Boolean), mapAt: 2,
  };
}

/* A short list of ways to eat near the venue, chosen by what its listings
   have the most of, so two pages of this format rarely share their list. */
function shortlistAngles(x) {
  const { rows, G, B, sc } = x;
  const walk = walkable(B);
  const hi = walk ? 1 : G.r;
  const ip = 100 - Math.round((100 * G.chains) / G.n);
  const within = (t) => rows.filter((p) => p.mi <= hi && t(p)).length;
  const st = (sc.st || []).map(([s, n]) => ({ s, n, ps: onStreet(rows, s) })).find((s) => s.ps.length >= 3);
  const so = standouts(x, 1)[0];
  const tl = towns(G);
  const A = [];
  if (st && sc.n) A.push(["street", 1 + (8 * st.n) / sc.n, st]);
  if (so) A.push(["standout", Math.min(so[2], 10) / 2, so]);
  if (rows.some(isSit)) A.push(["sit", 1.5]);
  if (B(0.25) >= 3) A.push(["quick", Math.min(2, B(0.25) / 20) + 0.5]);
  if (within(isShare) >= 3) A.push(["group", 1.2]);
  if (within(isCoffee) >= 2) A.push(["coffee", 1]);
  if (within(isSweet) >= 2) A.push(["sweet", 0.9]);
  if (within((p) => isSit(p) && !p.chain) >= 3) A.push(["indie", 1 + (ip - (100 - US_CHAINS)) / 20]);
  if (within((p) => DIET.has(p.c)) >= 2) A.push(["diet", 1.1 + new Set(rows.filter((p) => DIET.has(p.c)).map((p) => p.c)).size / 4]);
  if (within((p) => BREAKFAST.has(p.c)) >= 3) A.push(["breakfast", 1]);
  if (!walk && tl.length >= 2 && tl[1].k >= 10) A.push(["town", 1.3, tl[1]]);
  const keys = new Set(A.map(([k]) => k));
  return A.filter(([k]) => !(k === "sit" && keys.has("indie"))).sort((a, b) => b[1] - a[1]).slice(0, 7);
}
function shortlist(x) {
  const { v, rows, G, B, name, sc } = x;
  const walk = walkable(B);
  const hi = walk ? 1 : G.r;
  const span = walk ? "a 20-minute walk" : milesWord(hi);
  const angles = shortlistAngles(x);
  const made = [];
  for (const [key, , d] of angles) {
    const i = made.length + 1;
    if (key === "street") {
      const ps = pick(x, (p) => d.ps.includes(p), 4);
      made.push([`food on ${d.s}`, section(`${i}. On ${esc(d.s)}: ${count(d.n, "place")} to eat`, `${esc(d.s)} has ${fmt(d.n)} of the ${fmt(sc.n)} places within ${milesWord(sc.r)} of ${esc(x.the)}${
        (sc.st || [])[0] && sc.st[0][0] === d.s ? ", more than any other street" : ""}. ${kindsLead(ps)} among the closest on it:`, list(ps))]);
    } else if (key === "standout") {
      const ps = pick(x, (p) => p.c === d[0], 3, G.r);
      if (!ps.length) continue;
      made.push([`${catWord(d[0])} places`, section(`${i}. ${cap(esc(catWord(d[0])))}, ${timesWord(d[2])} as common as across the US`, standoutLine(x, d), list(ps))]);
    } else if (key === "sit") {
      const ps = pick(x, isSit, 3, Infinity, -1, { strict: true });
      made.push(["a sit-down meal", section(`${i}. A sit-down meal ${dist(ps[0].mi)} away`, `The closest places to sit down: ${esc(andList(catsOf(ps)))}.`, list(ps))]);
    } else if (key === "quick") {
      const ps = pick(x, (p) => isQuick(p) || isCoffee(p), 4, 0.25);
      if (ps.length < 2) continue;
      made.push(["a quick bite", section(`${i}. A quick bite within 5 minutes`, `${cap(count(B(0.25), "place"))} to eat ${isAre(B(0.25))} within 5 minutes on foot. Quick ones among them:`, list(ps))]);
    } else if (key === "group") {
      const ps = pick(x, isShare, 4, hi);
      if (ps.length < 2) continue;
      made.push(["food for a group", section(`${i}. Food for a group: ${esc(andList(catsOf(ps)))}`, `Food that splits easily, within ${span}:`, list(ps))]);
    } else if (key === "coffee") {
      const ps = pick(x, isCoffee, 3, hi);
      if (ps.length < 2) continue;
      made.push(["coffee", section(`${i}. Coffee first`, `${cap(esc(andList(catsOf(ps))))} within ${span}, closest first:`, list(ps))]);
    } else if (key === "sweet") {
      const ps = pick(x, isSweet, 3, hi);
      if (ps.length < 2) continue;
      made.push(["something sweet", section(`${i}. Something sweet: ${esc(andList(catsOf(ps)))}`, `Within ${span}:`, list(ps))]);
    } else if (key === "indie") {
      const ps = pick(x, (p) => isSit(p) && !p.chain, 4, hi);
      if (ps.length < 2) continue;
      made.push(["an independent sit-down place", section(`${i}. An independent sit-down place`, `${100 - Math.round((100 * G.chains) / G.n)}% of the places within ${milesWord(G.r)} are not chains. Sit-down ones, closest first:`, list(ps))]);
    } else if (key === "diet") {
      const ps = pick(x, (p) => DIET.has(p.c), 4, G.r, -1, { fresh: false });
      if (ps.length < 2) continue;
      made.push([`${andList(catsOf(ps).slice(0, 2))} food`, section(`${i}. ${cap(esc(andList(catsOf(ps))))} food`, "Places listed for a diet, with a link to Savor Scout's guide for each:", list(ps))]);
    } else if (key === "breakfast") {
      const ps = pick(x, (p) => BREAKFAST.has(p.c), 3, hi);
      if (ps.length < 2) continue;
      made.push(["breakfast", section(`${i}. Breakfast: ${esc(andList(catsOf(ps)))}`, `Closest first. Check opening times before you go.`, list(ps))]);
    } else if (key === "town") {
      const ps = pick(x, sameTown(d), 3);
      if (ps.length < 2) continue;
      made.push([`a meal in ${d.t}`, section(`${i}. A meal in ${esc(d.t)}, ${dist(d.d)} away`, `${esc(d.t)} has ${count(d.k, "place")} to eat within ${milesWord(G.r)}${d.cs.length ? `; ${commonest(d.cs)}` : ""}:`, list(ps))]);
    }
  }
  const out = made.map(([, h]) => h);
  out.push(dietSection(x, `near ${x.the}`).includes("<h2>") && !angles.some(([k]) => k === "diet") ? dietSection(x, `near ${x.the}`) : "");
  const N = made.length;
  const words = made.map(([w]) => w);
  return {
    h1: `Restaurants Near ${esc(v.n)}: ${N} Ways to Eat Nearby`,
    titles: [`Restaurants Near ${v.n}: ${N} Ways to Eat Nearby`, `Restaurants Near ${x.who}: ${N} Ways to Eat Nearby`, `${N} Ways to Eat Near ${x.who}`, `Restaurants Near ${x.who}`],
    desc: fitDesc(`${N} ways to eat near ${name}: ${andList(words)}. From ${fmt(G.n)} places within ${milesWord(G.r)}.`,
      `${N} ways to eat near ${x.who}: ${words.slice(0, 4).join(", ")} and more, from ${fmt(G.n)} places nearby.`,
      `${N} ways to eat near ${x.who}: ${words.slice(0, 3).join(", ")} and more, from ${fmt(G.n)} places nearby.`,
      `${N} ways to eat near ${x.who}: ${words.slice(0, 2).join(", ")} and more, from ${fmt(G.n)} places nearby.`,
      `${N} ways to eat near ${x.who}, from the ${fmt(G.n)} places within ${milesWord(G.r)}.`),
    lede: `${N} ways to eat near ${esc(name)} ${why(x)}, picked from the ${count(G.n, "place")} within ${milesWord(G.r)} by what this area has the most of:
        ${esc(andList(words))}.`,
    said: angles.some(([k]) => k === "indie") ? ["chains"] : [], mapHead: "The short list on a map",
    sections: out.filter(Boolean), mapAt: 3,
  };
}

/* A walk around the venue, side by side, or a drive around it, town by town,
   told as prose with the places named along the way. */
function walkaboutSides(x) {
  const { v, rows } = x;
  return SIDES.map((s) => ({ s, ps: rows.filter((p) => p.mi > 0.1 && p.mi <= 1 && sideOf(v, p) === s) }))
    .filter((g) => g.ps.length >= 3).sort((a, b) => b.ps.length - a.ps.length);
}
function walkabout(x) {
  const { v, rows, G, B, name, Name } = x;
  const walk = walkable(B);
  const out = [];
  let lede;
  if (walk) {
    const door = rows.filter((p) => p.mi <= 0.1 && p.c);
    out.push(section("Right outside", door.length
      ? `Within two minutes on foot of ${esc(x.mapFrom)} ${door.length === 1 ? "is" : "are"} ${andList(door.slice(0, 3).map((p) => inline(p, false)))}${
        door.length > 3 ? `, and ${count(door.length - 3, "more listing")} that close` : ""}.`
      : `Nothing is listed right outside; the closest place is ${inline(rows[0])}.`));
    const sides = walkaboutSides(x);
    for (const g of sides) {
      const a = oneOfEach(x, g.ps.filter((p) => p.mi <= 0.5), 3), b = oneOfEach(x, g.ps.filter((p) => p.mi > 0.5), 2);
      if (!a.length && !b.length) continue;
      const ks = kinds(g.ps, 2);
      const st = commonStreet(g.ps);
      out.push(section(`Heading ${g.s}`, [
        a.length ? `Head ${g.s} and within ten minutes you reach ${andList(a.map((p) => inline(p)))}.` : `Little is close on the ${g.s} side.`,
        b.length ? `Keep going and by twenty minutes there ${b.length === 1 ? "is" : "are"} ${andList(b.map((p) => inline(p)))}.` : "",
        `${st && st[1] >= 3 ? `Much of it is on ${esc(st[0])}. ` : ""}${ks.length ? `The ${g.s} side leans toward ${esc(andList(ks.map(([c]) => catWord(c))))}${
          G.sides && G.sides[g.s] ? `, with ${count(G.sides[g.s], "place")} within a mile in all` : ""}.` : ""}`,
      ].filter(Boolean).join(" ")));
    }
    const ten = pick(x, () => true, 5, 0.5);
    if (ten.length >= 3) out.push(section("If you only have ten minutes", `${kindsLead(ten, "Places", 4)}, all within ten minutes on foot and not met above:`, list(ten)));
    lede = `A walk around ${esc(name)}: what is right outside, then what you reach heading each way, ${sides.length ? `${sides[0].s} first, where most of it is` : "closest first"}.
        ${cap(count(B(0.5), "place"))} to eat ${isAre(B(0.5))} within ten minutes on foot and ${fmt(upto(x, 1))} within twenty.`;
  } else {
    const tl = towns(G).slice(0, 5);
    out.push(section("Close by", `${fewOnFoot(B)} of ${esc(x.mapFrom)}. The closest ${rows[0].mi <= 1 ? "are" : "is"} ${andList(rows.slice(0, rows[0].mi <= 1 ? 3 : 1).map((p) => inline(p)))}.`));
    for (const t of tl) {
      const ps = oneOfEach(x, rows.filter(sameTown(t)), 3);
      out.push(section(`${esc(t.t)}, ${dist(t.d)} away`, `${esc(t.t)} has ${count(t.k, "place")} to eat within ${milesWord(G.r)} of ${esc(x.the)}${t.cs.length ? `, ${commonest(t.cs)}` : ""}.${
        ps.length ? ` Among them: ${andList(ps.map((p) => inline(p)))}.` : ""}`));
    }
    const sit = pick(x, isSit, 5);
    if (sit.length >= 3) out.push(section("Somewhere to sit down on the way", `${cap(esc(andList(catsOf(sit))))}, closest first:`, list(sit)));
    lede = `Most of the food near ${esc(name)} is a drive away, so this page drives around it, town by town: ${esc(townsWord(towns(G)))}. ${cap(count(G.n, "place"))}
        to eat ${isAre(G.n)} within ${milesWord(G.r)}.`;
  }
  out.push(dietSection(x, `near ${x.the}`));
  return {
    h1: walk ? `Restaurants Near ${esc(v.n)}: A Walk Around the Area` : `Restaurants Near ${esc(v.n)}: A Drive Around the Area`,
    titles: walk
      ? [`Restaurants Near ${v.n}: A Walk Around the Area`, `Restaurants Near ${x.who}: A Walk Around the Area`, `Restaurants Near ${x.who} on Foot`, `Restaurants Near ${x.who}`]
      : [`Restaurants Near ${v.n}: A Drive Around the Area`, `Restaurants Near ${x.who}: A Drive Around the Area`, `Restaurants Near ${x.who} by Town`, `Restaurants Near ${x.who}`],
    desc: walk
      ? fitDesc(`A walk around ${name} for food: what is right outside and what you reach heading each way, ${fmt(B(0.5))} places within ten minutes on foot.`,
        `A walk around ${x.who} for food: what is right outside and what you reach heading each way.`)
      : fitDesc(`A drive around ${name} for food, town by town: ${townsWord(towns(G))}, ${fmt(G.n)} places within ${milesWord(G.r)}.`,
        `A drive around ${x.who} for food, town by town, ${fmt(G.n)} places within ${milesWord(G.r)}.`),
    said: [], mapHead: "The route on a map",
    lede, sections: out.filter(Boolean), mapAt: walk ? 3 : 2,
  };
}

/* Whether a venue's listings fill a format: the general formats need streets,
   sides, kinds or towns enough to make their page. */
function fits(format, ctx) {
  const x = xOf(ctx);
  const { rows, G, B, sc } = x;
  const walk = walkable(B);
  switch (format) {
    case "streets": return walk && (sc.st || []).filter(([st]) => onStreet(rows, st).length >= 3).length >= 2;
    case "walkabout": return walk ? walkaboutSides(x).length >= 2 : towns(G).filter((t) => t.k >= 5).length >= 2;
    case "compass": return compassSides(x).sides.filter((g) => g.ps.length >= 3).length >= 3;
    case "cuisines": { const by = new Map(); for (const p of rows) if (p.c && !DIET.has(p.c)) by.set(p.c, (by.get(p.c) || 0) + 1);
      return [...by.values()].filter((k) => k >= 2).length >= 5; }
    case "locals": return rows.filter((p) => !p.chain).length >= 12 && kinds(rows.filter((p) => !p.chain), 8).length >= 4;
    case "party": return partyGroups(x).length >= 4;
    case "nearest": return new Set(rows.filter((p) => p.c).map((p) => p.c)).size >= 10;
    case "census": return G.n >= 20 && (G.cats || []).length >= 3;
    case "shortlist": return shortlistAngles(x).length >= 5;
    default: return true;
  }
}

const GENERAL = ["census", "streets", "cuisines", "party", "compass", "nearest", "locals", "shortlist", "walkabout"];
const FORMATS = { gameday, visitor, dayout, inside, travel, gateway, show, timebox, questions, rings, longstay, family, parkday, tailgate,
  census, streets, cuisines, party, compass, nearest, locals, shortlist, walkabout };

/* The one thing about the food around a venue that sets it apart, from its
   listings, for the end of the lede: a kind of food far commoner than across
   the US, one street holding a big share of the places, an unusual share of
   chains, or else the commonest kind. Whatever is furthest from the usual
   wins, so pages of one format open on different facts. A fact the page
   already makes a section of is left to that section. */
const US_CHAINS = 32; // % of the US listings in data/venue-guides.json that are chains (299,710 of 925,905)
function notable(x, body, said = []) {
  const { G, sc } = x;
  const no = (k) => said.includes(k);
  const facts = [];
  const so = standouts(x, 1)[0];
  if (so && !no("standout") && !/as common within|Times as common/.test(body)) facts.push([Math.min(so[2], 10) / 2,
    `${cap(esc(catWord(so[0])))} places are ${timesWord(so[2])} as common within ${milesWord(sc.r)} of ${esc(x.the)} as across the US.`]);
  const st = (sc.st || [])[0];
  if (st && !no("street") && st[1] >= 10 && sc.n && !body.includes(`<h2>${esc(st[0])}`) && !body.includes(`: ${esc(st[0])}</h2>`) && !body.includes(`${esc(st[0])} has ${st[1]} of`))
    facts.push([(8 * st[1]) / sc.n, `${esc(st[0])} alone has ${fmt(st[1])} of the ${fmt(sc.n)} places to eat within ${milesWord(sc.r)}.`]);
  const ch = G.n >= 20 ? Math.round((100 * G.chains) / G.n) : null;
  if (ch !== null && !no("chains") && !/not part of a chain|Chains<\/th>|\d% across the US/.test(body)) {
    if (ch <= 15) facts.push([(US_CHAINS - ch) / 10, `Only ${ch}% of the ${fmt(G.n)} places within ${milesWord(G.r)} are chains, against ${US_CHAINS}% across the US.`]);
    else if (ch >= 50) facts.push([(ch - US_CHAINS) / 12, `${ch}% of the ${fmt(G.n)} places within ${milesWord(G.r)} are chains, against ${US_CHAINS}% across the US.`]);
  }
  const c0 = (G.cats || [])[0];
  if (c0 && !no("kind") && c0[1] >= 3) facts.push([0.4, `The commonest kind of food within ${milesWord(G.r)} is ${esc(catWord(c0[0]))}, with ${fmt(c0[1])} places.`]);
  facts.sort((a, b) => b[0] - a[0]);
  return facts.length ? facts[0][1] : "";
}

/* "The Huntington Library", "William J. Clinton Presidential Library": a
   name cut at its first comma or "and", for a title nothing else fits. */
const cutName = (n) => n.split(/, | and /)[0];

/* ctx: v, one, who, the, mapFrom, rows, G, sc, map (rows -> html), aka,
   around (link cards), appLink, month. */
function xOf(ctx) {
  shownRows.length = 0;
  elsewhere = ctx.elsewhere || new Set();
  const key = (mi) => (Number.isInteger(mi) ? mi.toFixed(1) : String(mi));
  const B = (mi) => {
    const n = ctx.G.bands[key(mi)];
    if (n === undefined) throw new Error(`venue-formats: no count within ${mi} mi for ${ctx.v.s}`);
    return n;
  };
  const name = nameIn(ctx.v.n, ctx.v.k);
  return { ...ctx, B, name, Name: cap(name) };
}
function build(format, ctx) {
  const x = xOf(ctx);
  const name = x.name;
  const f = FORMATS[format](x);
  const shown = shownRows.slice();
  const parts = [...f.sections];
  const map = ctx.map ? ctx.map(shown) : "";
  if (map) parts.splice(Math.min(f.mapAt, parts.length), 0, `
      <h2>${f.mapHead || "Where they are"}</h2>
${map}`);
  const desc = f.desc.length > 160
    ? f.desc.split(ctx.v.n).join(ctx.who).split(name).join(nameIn(ctx.who, ctx.v.k)).replace(/ \(([A-Z]{3})\) \(\1\)/, " ($1)") : f.desc;
  const fact = ctx.sc ? notable(x, `${f.lede}\n${f.sections.join("\n")}`, f.said || []) : "";
  const titles = f.titles.some((t) => t.length <= 65) || cutName(ctx.v.n) === ctx.v.n ? f.titles : [...f.titles, `Restaurants Near ${cutName(ctx.v.n)}`];
  return {
    h1: f.h1, titles, desc,
    body: `      <p class="lede">${f.lede}${fact ? ` ${fact}` : ""}</p>${ctx.aka && ctx.aka.length ? `
      <p>Also known as ${esc(andList(ctx.aka))}.</p>` : ""}
      <p><a class="cta" href="${ctx.appLink}">Pick one near ${esc(ctx.who)} &rarr;</a></p>
${parts.join("\n")}
      <p>Distances are straight lines from ${esc(ctx.mapFrom)}${/minutes? on foot|-minute walk|min \(|minutes away on foot/.test(parts.join(" ") + f.lede)
        ? "; walking times assume about 3 miles an hour" : "; by road they are a little longer"}.</p>
      ${sourceNote(ctx.month)}${ctx.compare || ""}
      <h2>Around ${esc(nameIn(ctx.who, ctx.v.k))}</h2>
      <ul class="cards">
        ${ctx.around.join("\n        ")}
      </ul>`,
    ld: spotsLd(shown, `Places to eat near ${ctx.v.n}`),
    shown: shown.length,
    links: shown.map(placeKey),
  };
}

module.exports = { build, FORMATS, nameIn, fits, GENERAL };
