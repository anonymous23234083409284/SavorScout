/* What people ask about a food, answered on its page (data/food-answers.js), and the same answers sorted for the diet guides and the food hub.
 *
 * The section's heading carries the questions it has ("Is Thai food spicy, gluten-free or vegan?"), so no two pages need the same one. */
const A = require("../data/food-answers");
const { esc } = require("./page");
const { vary } = require("./dish");

const HOT = "hot", ADJ = { hot: "spicy", light: "healthy", gf: "gluten-free", halal: "halal", vegan: "vegan", veg: "vegetarian" };
const ORDER = [HOT, "light", "gf", "halal", "vegan", "veg"];
const GUIDE = { gf: "gluten-free", halal: "halal", vegan: "vegan", veg: "vegetarian" };
/* A food's name inside a question. */
const NAMED = { "al-pastor": "al pastor", "eggs-benedict": "eggs Benedict", "pad-thai": "pad Thai", salad: "salad", crepes: "crêpes" };
const MANY = (n) => (/[^s]s$/i.test(n) && !/hummus|asparagus|couscous|grits$|chips$|mariscos/i.test(n)) || /^pierogi$/i.test(n);
function ask(key, n) {
  const many = MANY(n), is = many ? "Are" : "Is";
  if (key === "made") return `What ${many ? "are" : "is"} ${n} made of?`;
  if (key === "like") return / food$/.test(n) ? `What is ${n} like?` : `What ${many ? "do" : "does"} ${n} taste like?`;
  return ADJ[key] ? `${is} ${n} ${ADJ[key]}?` : key;
}
const or = (v) => (v.length < 2 ? v[0] || "" : `${v.slice(0, -1).join(", ")} or ${v[v.length - 1]}`);
const name = (s, n) => NAMED[s] || n;
const adjs = (s, most = 3) => ORDER.filter((k) => (A[s] || []).some(([q]) => q === k)).slice(0, most).map((k) => ADJ[k]);

/* [question, answer] pairs for a food, those its heading names first; `not` are questions its page answers elsewhere. */
const place = (q) => { const i = ORDER.indexOf(q); return i < 0 ? ORDER.length : i; };
const items = (s, n, not = []) => (A[s] || []).slice().sort((a, b) => place(a[0]) - place(b[0])).map(([q, a]) => [ask(q, name(s, n)), a]).filter(([q]) => !not.some((x) => x.toLowerCase() === q.toLowerCase()));
function heading(s, n0) {
  const n = name(s, n0), v = adjs(s);
  return v.length > 1 ? `${MANY(n) ? "Are" : "Is"} ${n} ${or(v)}?` : `Questions people ask about ${n}`;
}
/* The diet guides a page's answers lead to. */
function toGuides(s) {
  const g = ["gf", "veg", "vegan", "halal"].filter((k) => (A[s] || []).some(([q]) => q === k));
  if (!g.length) return "";
  const links = g.map((k) => `<a href="/diet/${GUIDE[k]}">${ADJ[k]}</a>`), many = links.length > 1 ? `${links.slice(0, -1).join(", ")} or ${links[links.length - 1]}` : links[0];
  return `
      <p class="note">${vary({ slug: s }, "ans", ["That is the usual recipe. Kitchens differ, and they share fryers, boards and pans, so ask before you order.", "Recipes change from one kitchen to the next, and so does what shares the oil. If it matters to you, ask the place itself.",
    "This is how it is normally cooked, not a promise about any one restaurant. One question before you order settles it.", "Cooks swap ingredients, and pans and fryers are shared. Check with the kitchen."])} More on eating out ${many}.</p>`;
}
const html = (s, n) => (A[s] ? `
      <h2>${esc(heading(s, n))}</h2>
      <div class="faq">
${items(s, n).map(([q, a]) => `        <h3>${esc(q)}</h3>\n        <p>${esc(a)}</p>`).join("\n")}
      </div>${toGuides(s)}` : "");
/* A description with room left says what else the page answers. */
function desc(d, s) {
  for (const most of [3, 2]) { const v = adjs(s, most), t = v.length > 1 ? `${d} Also: is it ${or(v)}?` : ""; if (t && t.length <= 160) return t; }
  return d;
}

/* ---- sorted, for the guides ----------------------------------------------------------------------- */
const W = (t) => t.trim().split(/\s+/);
/* Every food with an answer under that key, in three groups. Those named here are read by eye; the rest fall in the middle one. */
const SORTED = {
  gf: {
    h: "Is it gluten-free? The foods we cover, sorted", p: "Sorted by how each is usually made. None of this is a promise about a kitchen; each link has what to ask.",
    groups: [["Usually made without wheat", W("al-pastor arepas argentinian-food bbq birria biryani brazilian-food bun-bo-hue butter-chicken cambodian-food caribbean-food carne-asada carnitas ceviche colombian-food crab cuban-food dominican-food dosa ecuadorian-food gelato hummus ice-cream indian-food jambalaya lobster mariscos menudo mexican-food nachos nigerian-food oaxacan-food oxtail oysters persian-food pho pozole prime-rib pulled-pork puerto-rican-food pupusas ribs salvadoran-food seafood shaved-ice steak tacos tamales tandoori venezuelan-food vietnamese-food west-african-food")],
      ["Depends on the dish, the sauce or the bread", null],
      ["Wheat is in the usual recipe", W("banh-mi beignets bibimbap biscuits-and-gravy breakfast-burritos burritos chaat cheesesteak chicken-and-waffles chinese-bbq chinese-food churros clam-chowder cuban-sandwich detroit-style-pizza donuts dumplings eggs-benedict fish-and-chips fried-chicken fried-rice gumbo hand-pulled-noodles hot-chicken katsu khao-soi korean-food korean-fried-chicken lobster-rolls neapolitan-pizza okonomiyaki pasta peking-duck pierogi pizza po-boys poke ramen roti soba soup-dumplings sichuan-food taiwanese-food tempura teriyaki tortas tteokbokki udon waffles wraps")]],
  },
  veg: {
    h: "Which foods are easy without meat, and which only look it", p: "The ones in the last group have stock, fish sauce or lard in the usual recipe, even with vegetables on top.",
    groups: [["Easy", W("burmese-food chaat egyptian-food ethiopian-food georgian-food lebanese-food mezze nachos nepali-food quesadillas shakshuka sri-lankan-food tapas thali trinidadian-food")],
      ["Possible, with a question", null], ["Not as it usually comes", W("pho sundubu tamales tibetan-food tteokbokki udon pad-thai vietnamese-food")]],
  },
  vegan: {
    h: "Is it vegan? A few that people ask about", p: "Honey, egg in the dough, butter on the bread and fish sauce are what usually decide it.",
    groups: [["Usually", W("acai-bowls bagels falafel hummus shaved-ice")], ["Some are, so ask", null], ["Not as it usually comes", W("donuts thai-food tempura")]],
    also: W("ethiopian-food egyptian-food lebanese-food mezze trinidadian-food"),
  },
  halal: {
    h: "Which cuisines are usually halal", p: "By how restaurants in the US usually cook it. A certificate, or a straight answer from the owner, settles it.",
    groups: [["Usually", W("afghan-food bangladeshi-food egyptian-food iraqi-food pakistani-food somali-food syrian-food turkish-food uzbek-food yemeni-food")], ["Depends on the owner, so ask", null],
      ["Shellfish, where the schools differ", W("crab lobster seafood seafood-boil")], ["Seldom", W("korean-food")]],
  },
  hot: {
    h: "Which cuisines are spicy, and which are not", p: "For a table where somebody cannot take heat, start from the first list. Each link says which dishes are the hot ones.", only: / food$/,
    groups: [["Hardly any chili", W("argentinian-food armenian-food brazilian-food cantonese-food colombian-food cuban-food dominican-food french-food german-food honduran-food hungarian-food italian-food japanese-food lebanese-food moroccan-food polish-food puerto-rican-food russian-food salvadoran-food southern-food spanish-food uzbek-food venezuelan-food")],
      ["Mostly mild: the heat is in a few dishes, or in a sauce you add", null],
      ["Often hot, so say how much", W("bangladeshi-food jamaican-food korean-food laotian-food malaysian-food new-mexican-food nigerian-food pakistani-food sichuan-food sri-lankan-food thai-food west-african-food indian-food")]],
  },
};
/* `nameOf(slug)` gives a food's name, `has(slug)` whether it has a page. */
function sorted(key, { nameOf, has }) {
  const S = SORTED[key], said = new RegExp(`^(is|are) .*\\b${ADJ[key]}\\?$`, "i"), all = Object.keys(A).filter((s) => has(s) && A[s].some(([q]) => q === key || said.test(q)) && (!S.only || S.only.test(nameOf(s)))), named = new Set(S.groups.flatMap(([, v]) => v || []));
  const put = (v) => v.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((s) => `<a class="pill" href="/food/${s}">${esc(nameOf(s).replace(/^./, (c) => c.toUpperCase()).replace(S.only && /^(?!Soul).* food$/.test(nameOf(s).replace(/^./, (c) => c.toUpperCase())) ? / food$/ : /$^/, ""))}</a>`).join("\n        ");
  return `
      <h2 id="sorted">${esc(S.h)}</h2>
      <p>${esc(S.p)}</p>${S.groups.map(([h, v]) => [h, v ? v.filter((s) => all.includes(s)) : all.filter((s) => !named.has(s))]).filter(([, v]) => v.length).map(([h, v]) => `
      <h3>${esc(h)}</h3>
      <p class="pills">
        ${put(v)}
      </p>`).join("")}${S.also ? `
      <p>Whole kitchens with a lot that is vegan by habit: ${S.also.filter(has).map((s) => `<a href="/food/${s}">${esc(nameOf(s))}</a>`).join(", ")}.</p>` : ""}`;
}

module.exports = { A, items, heading, html, desc, sorted, SORTED };
