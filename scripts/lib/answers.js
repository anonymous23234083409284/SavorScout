/* From one page's answer to the same answer next door.
 *
 * "Bars and pubs with food near Fenway Park" ends with "Nearby: bars near Boston University, 0.9 miles away". The words of the link are the
 * search the other page answers, and it opens at that section. Before this, two links in three between these pages were a bare name, which
 * tells neither a reader nor a search engine what is behind it.
 *
 * Who links to whom is settled once, over the whole site, by scripts/make-answer-links.js, and kept in data/answer-links.json: the nearest
 * pages whose list for the same thing has places this one's does not, spread so that every section gets a link before any gets many.
 */
const fs = require("fs");
const path = require("path");
const { esc, isParked, isNoindexed } = require("./page");

/* The anchor of each section, and what a link to it says before "near X" or "in X". */
const ANSWER = {
  mexican: ["mexican", "Mexican restaurants"], italian: ["italian", "Italian restaurants"], pizza: ["pizza", "pizza"], chinese: ["chinese", "Chinese food"], japanese: ["sushi", "sushi"],
  indian: ["indian", "Indian restaurants"], thai: ["thai", "Thai food"], korean: ["korean", "Korean food"], vietnamese: ["vietnamese", "Vietnamese food"], seafood: ["seafood", "seafood restaurants"],
  steak: ["steakhouses", "steakhouses"], bbq: ["barbecue", "barbecue"], burgers: ["burgers", "burgers"], wings: ["wings", "wings"], mediterranean: ["mediterranean", "Mediterranean food"],
  southern: ["soul-food", "soul food"], caribbean: ["caribbean", "Caribbean food"], vegan: ["vegan", "vegan food"], halal: ["halal", "halal food"], kosher: ["kosher", "kosher food"], french: ["french", "French restaurants"],
  bar: ["bars", "bars"], late: ["open-late", "food open late"], h24: ["open-24-hours", "food open 24 hours"], breakfast: ["breakfast", "breakfast"], early: ["open-early", "early breakfast"], brunch: ["brunch", "brunch"],
  fast: ["fast-food", "fast food"], dt: ["drive-thrus", "drive-thrus"], group: ["large-groups", "restaurants for large groups"], book: ["reservations", "restaurants that take reservations"], nice: ["nice-dinners", "nice dinner restaurants"],
  kids: ["with-kids", "kid-friendly restaurants"], coffee: ["coffee", "coffee shops"], cheap: ["cheap-eats", "cheap eats"], sit: ["sit-down", "sit-down restaurants"], local: ["local-restaurants", "local restaurants"],
  best: ["best-bets", "best bets for restaurants"], patio: ["outdoor-seating", "restaurants with outdoor seating"], sweet: ["dessert", "ice cream and dessert"], sunday: ["open-sunday", "restaurants open on Sunday"],
};
const idOf = (k) => (ANSWER[k] || [])[0] || "";

const FILE = path.join(__dirname, "..", "data", "answer-links.json");
const { pages: NAMES = {}, links: LINKS = {} } = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};
const linked = (key, k, inCity) => {
  const [page, food] = key.split("|"), href = food ? `/${page}/${food}` : `/${page}`;
  if (!NAMES[page] || isParked(href) || isNoindexed(href)) return "";
  return `<a href="${href}${food ? "" : `#${idOf(k)}`}">${esc(ANSWER[k][1])} ${inCity ? "in" : "near"} ${esc(NAMES[page])}</a>`;
};
const WITHIN = { "20w": "a 20-minute walk", "10d": "a 10-minute drive", "15d": "a 15-minute drive", "20d": "a 20-minute drive" };
const miles = (d) => (d < 0.15 ? "next door" : `${d < 10 ? String(d).replace(/\.0$/, "") : Math.round(d)} ${d === 1 ? "mile" : "miles"} away`);
const list = (a) => (a.length < 3 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

/* The line that closes a section: `[page, miles, how many, within]`; for a city `[page, 1 if it is not the page's own town, how many]`. */
function moreHtml(x, k) {
  const rows = (LINKS[x.slug] || {})[k];
  if (!rows || !ANSWER[k]) return "";
  if (x.city) {
    const as = rows.map(([key]) => linked(key, k)).filter(Boolean);
    return as.length ? `
      <p class="ss-more">Near one spot: ${list(as)}.</p>` : "";
  }
  const say = rows.map(([key, d, n, base]) => {
    const city = key.startsWith("eat/"), a = linked(key, k, city);
    return !a ? "" : city ? `${d ? "The nearest city" : "All over town"}: ${a}${n ? ` (${n})` : ""}.` : `${d <= 3 ? "Nearby" : "Farther out"}: ${a}, ${miles(d)}${n ? `, ${n} within ${WITHIN[base]}` : ""}.`;
  }).filter(Boolean);
  return say.length ? `
      <p class="ss-more">${say.join(" ")}</p>` : "";
}

module.exports = { ANSWER, idOf, moreHtml };
