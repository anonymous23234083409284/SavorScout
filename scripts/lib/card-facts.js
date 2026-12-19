/* The fun facts on each campus food card, worked out from campus-facts.json
 * (every place to eat within a mile of each campus, by food type). Each fact
 * compares one campus against all the others, so it says something that is
 * true of few campuses. Every number in a fact comes from the data.
 *
 * A fact is { t: text, hi: [words to highlight], score }. Higher score = rarer.
 */
const SKIP = new Set(["Meat", "Fish", "Wok", "Diy Foods", "Molecular Gastronomy", "Live and Raw Food",
  "International Fusion", "Cafeteria", "Buffet", "Bistro", "Brasserie", "Gluten Free", "American",
  "Asian", "Asian fusion", "European", "Fast food", "Restaurant", "Comfort food", "Bar & grill", "Gastropub",
  "Health food", "Pacific Rim", "South Asian", "Southeast Asian", "Eastern European", "South American",
  "Latin American", "African", "Arabian", "Beijing", "Fujian", "Iberian", "Diner", "Dessert"]);

/* "with ___ within a mile" */
const ONE = {
  "Poutinerie": "a poutine spot", "Pie Shop": "a pie shop", "Macaron Shop": "a macaron shop",
  "Japanese Confectionery Shop": "a Japanese sweets shop", "Waffle": "a waffle spot", "Empanada": "an empanada spot",
  "Dumpling": "a dumpling spot", "Fondue": "a fondue spot", "Cheesesteak": "a cheesesteak spot",
  "Fish & chips": "a fish & chips spot", "Kebabs": "a kebab spot", "Açaí bowls": "an açaí bowl spot",
  "Pretzels": "a pretzel shop", "Falafel": "a falafel spot", "Dim sum": "dim sum", "Soup": "a soup spot",
  "Gelato": "gelato", "Shaved ice": "a shaved ice stand", "Cupcakes": "a cupcake shop", "Pancakes": "a pancake house",
  "Halal": "a halal spot", "Vegan": "a vegan spot", "Chocolate": "a chocolate shop", "Ramen": "a ramen shop",
  "Tapas": "a tapas bar", "Frozen yogurt": "a froyo shop", "Poke": "a poke spot", "Vegetarian": "a vegetarian spot",
  "Salad": "a salad spot", "Hot dogs": "a hot dog stand", "Wings": "a wing spot", "Tacos": "a taco spot",
  "Kosher": "a kosher spot", "Soul food": "a soul food spot", "Cajun & Creole": "Cajun food",
  "Tex-Mex": "a Tex-Mex spot", "Bagels": "a bagel shop", "Donuts": "a donut shop", "Ice cream": "an ice cream shop",
  "Bakery": "a bakery", "Coffee": "a coffee shop", "Pizza": "a pizza place", "Burgers": "a burger spot",
  "Sushi": "a sushi spot", "Barbecue": "a barbecue spot", "Seafood": "a seafood spot", "Steakhouse": "a steakhouse",
  "Sandwiches": "a sandwich shop", "Deli": "a deli", "Chicken": "a chicken spot", "Breakfast & brunch": "a brunch spot",
  "Bubble tea": "a boba shop", "Tea": "a tea shop", "Juice": "a juice bar", "Smoothies": "a smoothie shop",
};
/* "___ within a mile" with a count */
const MANY = {
  "Coffee": "coffee shops", "Pizza": "pizza places", "Bakery": "bakeries", "Sushi": "sushi spots", "Tacos": "taco spots",
  "Ramen": "ramen shops", "Burgers": "burger spots", "Bagels": "bagel shops", "Donuts": "donut shops",
  "Ice cream": "ice cream shops", "Sandwiches": "sandwich shops", "Deli": "delis", "Wings": "wing spots",
  "Barbecue": "barbecue spots", "Seafood": "seafood spots", "Steakhouse": "steakhouses", "Breakfast & brunch": "brunch spots",
  "Bubble tea": "boba shops", "Tea": "tea shops", "Juice": "juice bars", "Poke": "poke spots", "Vegan": "vegan spots",
  "Vegetarian": "vegetarian spots", "Halal": "halal spots", "Hot dogs": "hot dog stands", "Chicken": "chicken spots",
  "Frozen yogurt": "froyo shops", "Salad": "salad spots", "Tapas": "tapas bars", "Dumpling": "dumpling spots",
  "Falafel": "falafel spots", "Kebabs": "kebab spots", "Soul food": "soul food spots", "Tex-Mex": "Tex-Mex spots",
  "Cajun & Creole": "Cajun spots", "Dim sum": "dim sum spots", "Pancakes": "pancake houses", "Cupcakes": "cupcake shops",
  "Chocolate": "chocolate shops", "Gelato": "gelato shops", "Shaved ice": "shaved ice stands", "Smoothies": "smoothie shops",
};
const one = (l) => ONE[l] || `${/^[AEIOU]/.test(l) ? "an" : "a"} ${l} restaurant`;
const many = (l) => MANY[l] || `${l} restaurants`;
const fmt = (n) => n.toLocaleString("en-US");
const words = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "all"];

function build(F) {
  const slugs = Object.keys(F);
  const N = slugs.length;
  const have = {}, counts = {};
  for (const s of slugs) for (const [l, n] of Object.entries(F[s].k)) {
    have[l] = (have[l] || 0) + 1;
    (counts[l] = counts[l] || []).push(n);
  }
  const share = (arr, v) => arr.filter((x) => x < v).length / N; /* campuses without any count as 0 */
  const kinds = slugs.map((s) => Object.keys(F[s].k).length);
  const indShare = slugs.map((s) => (F[s].n >= 15 ? F[s].ind / F[s].n : 0));

  return function factsFor(slug, x = {}) {
    const f = F[slug];
    if (!f) return [];
    const out = [];
    for (const [l, n] of Object.entries(f.k)) {
      if (SKIP.has(l)) continue;
      const h = have[l];
      if (h === 1) out.push({ t: `The only US campus in our data with ${one(l)} within a mile.`, hi: ["only"], score: 100, l });
      else if (h <= 40) out.push({ t: `One of just ${h} US campuses with ${one(l)} within a mile.`, hi: [`${h}`], score: 90 - h, l });
      else if (h / N <= 0.12) { const pc = Math.max(1, Math.round((100 * h) / N)); out.push({ t: `Only ${pc}% of US campuses have ${one(l)} within a mile. This one does.`, hi: [`${pc}%`], score: 45 - pc * 2, l }); }
      if (n >= 3) {
        const p = Math.floor(100 * share(counts[l], n));
        if (p >= 75) out.push({ t: `${fmt(n)} ${many(l)} within a mile. More than ${p}% of US campuses.`, hi: [`${fmt(n)}`, `${p}%`], score: 20 + (p - 75) * 2 + Math.min(n, 20) / 4, l });
      }
    }
    if (f.n >= 15) {
      const r = f.ind / f.n, p = Math.floor(100 * indShare.filter((x) => x < r).length / N), tens = Math.round(r * 10);
      if (p >= 85 && tens >= 6 && tens <= 9) out.push({ t: `${words[tens][0].toUpperCase() + words[tens].slice(1)} in 10 places to eat near campus are local, not chains.`, hi: [`${words[tens][0].toUpperCase() + words[tens].slice(1)}`], score: 25 + (p - 85) });
    }
    const k = Object.keys(f.k).length, pk = Math.floor(100 * kinds.filter((x) => x < k).length / N);
    if (pk >= 90 && k >= 15) out.push({ t: `${k} different kinds of food within a mile. More variety than ${pk}% of US campuses.`, hi: [`${k}`, `${pk}%`], score: 28 + (pk - 90) * 2 });
    if (f.close && f.close[1] <= 0.12) {
      const ft = Math.max(100, Math.round((f.close[1] * 5280) / 50) * 50);
      out.push({ t: `${f.close[0]} is about ${fmt(ft)} feet from the center of campus.`, hi: [f.close[0]], score: 12 });
    }
    const top = Object.entries(f.k).filter(([l]) => !SKIP.has(l) && MANY[l]).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 3) out.push({ t: `The most common food near campus: ${many(top[0])}. ${fmt(top[1])} within a mile.`, hi: [many(top[0])], score: 8, l: top[0] });
    if (x.stateN >= 5 && x.stateRank <= Math.max(3, Math.ceil(x.stateN / 10)))
      out.push({ t: `#${x.stateRank} of ${x.stateN} campuses in ${x.stateName} for places to eat within a 10-minute walk.`, hi: [`#${x.stateRank}`], score: 22 + (x.stateRank === 1 ? 10 : 0) });
    if (x.street && x.street[1] >= 8) out.push({ t: `${x.street[0]} is the food street: ${x.street[1]} places to eat within a mile of campus.`, hi: [x.street[0]], score: 10 });
    if (f.close && f.close[1] > 0.12 && f.close[1] <= 0.3) out.push({ t: `The closest local spot to the center of campus: ${f.close[0]}, ${f.close[1]} miles away.`, hi: [f.close[0]], score: 6 });
    if (!f.n) out.push({ t: `Not one place to eat within a mile of campus. Pack a lunch.`, hi: ["Not one"], score: 15 });
    /* One fact per food type, best first, at most 4. */
    const seen = new Set(), picked = [];
    for (const x of out.sort((a, b) => b.score - a.score)) {
      if (x.l && seen.has(x.l)) continue;
      if (x.l) seen.add(x.l);
      picked.push(x.l ? { t: x.t, hi: x.hi, l: x.l } : { t: x.t, hi: x.hi });
      if (picked.length === 4) break;
    }
    return picked;
  };
}
module.exports = { build };
