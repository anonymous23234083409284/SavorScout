/* The order of the sections, and what each is called, for every layout of a food guide (what each layout is for is in
   lib/dish.js). `x` is the guide; `e` holds the sections make-guide-pages.js writes from the older hand-written copy:
   e.good(heading), e.order(heading), e.hub, e.deep. */
const D = require("./dish");
const { esc } = require("./page");
const { rubric, matrix, wrong, price, hours, cities, section, vary, num } = D;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/* "Mexican" from "Mexican food"; everything else as it is. */
const adj = (x) => x.name.replace(/ food$/, "");

/* "How noodles are priced", "How ramen is priced". */
const be = (name) => (/[^s]s$/i.test(name) && !/hummus|asparagus|couscous/i.test(name) ? "are" : "is");
const LAYOUTS = {
  broth: {
    pick: (x) => ({ ask: "Want a bowl, not a lesson?", btn: `Pick me one place for ${x.name}` }),
    body: (x, e) => [
      e.deep,
      matrix(x, { h: "Which bowl to order", cols: ["Bowl", "What is in it", "Order it when"], named: "A place named for it" }),
      rubric(x, { h: `How to judge ${x.name}`, cols: ["Look at", "Good sign", "Bad sign"] }),
      e.order("What to order"),
      wrong(x, { h: "Easy ways to spoil it" }),
      hours(x, { h: "When to go" }),
      cities(x, { h: `Where to find ${x.name}` }),
      price(x, { h: `How ${x.name} ${be(x.name)} priced` }),
      e.good("More signs of a serious kitchen"),
    ],
  },
  handheld: {
    pick: (x) => ({ ask: "Hungry now? Skip the reading.", btn: `Find ${x.name} near me` }),
    body: (x, e) => [
      rubric(x, { h: vary({ slug: x.s }, "r", ["Ten seconds at the counter", "What to look at before you order", "Judge it from the line"]), cols: ["Look at", "Good sign", "Keep walking if"] }),
      matrix(x, { h: vary({ slug: x.s }, "m", ["The kinds, side by side", "Which one to get", "Know what you are choosing between"]), cols: ["Kind", "What it is", "Get it when"], named: "A place named for it" }),
      wrong(x, { h: "Small mistakes that cost you the good part" }),
      e.deep,
      e.order("What to order"),
      price(x, { h: "Prices, in the places' own $ signs" }),
      cities(x, { h: `Cities for ${x.name}` }),
      hours(x, { h: "Opening hours worth knowing" }),
      e.good("What separates the good ones"),
    ],
  },
  styles: {
    pick: (x) => ({ ask: "Decided already?", btn: `Find ${x.name} near me` }),
    body: (x, e) => [
      matrix(x, { h: x.s === "pizza" ? "Four pizzas that share a name" : `${cap(x.name)} next to its relatives`, cols: ["Style", "What it is", "Get it when"], named: "A place named for it" }),
      rubric(x, { h: "Check the crust first", cols: ["Look at", "Good sign", "Bad sign"] }),
      cities(x, { h: `Where to find ${x.name}` }),
      e.order("How to order it"),
      wrong(x, { h: "What ruins a good pie" }),
      price(x, { h: "What pizza places charge" }),
      hours(x, { h: "When you can get it" }),
      e.good("What separates a good pie from a bad one"),
    ],
  },
  shared: {
    pick: (x) => ({ ask: "Got the group, need the place?", btn: `Pick one place for ${x.name}` }),
    body: (x, e) => [
      wrong(x, { h: "Before you sit down: what first-timers get wrong" }),
      matrix(x, { h: "How the table works", cols: ["Kind", "How it goes", "Good for"], named: "A place named for it" }),
      e.order("How to order for the table"),
      rubric(x, { h: "Signs you picked well", cols: ["Look at", "Good sign", "Bad sign"] }),
      hours(x, { h: "When to go" }),
      price(x, { h: "What it does to the bill" }),
      cities(x, { h: `Where people go for ${x.name}` }),
      e.good("What a good one does differently"),
    ],
  },
  morning: {
    pick: (x) => ({ ask: "Up already?", btn: `Find ${x.name} near me` }),
    body: (x, e) => [
      e.deep,
      hours(x, { h: "When to get there" }),
      rubric(x, { h: "What to look for when you walk in", cols: ["Look at", "Good sign", "Bad sign"] }),
      matrix(x, { h: "The kinds, and when each is the right one", cols: ["Kind", "What it is", "Get it when"], named: "A place named for it" }),
      e.order("What to get"),
      wrong(x, { h: "Morning mistakes" }),
      cities(x, { h: `Towns that take ${x.name} seriously`, first: "habit" }),
      price(x, { h: "What it costs" }),
      e.good("What a good one does differently"),
    ],
  },
  sweet: {
    pick: (x) => ({ ask: "Something sweet, soon?", btn: `Find ${x.name} near me` }),
    body: (x, e) => [
      rubric(x, { h: "Look before you order", cols: ["Look at", "Good sign", "Bad sign"] }),
      matrix(x, { h: "Which one you are after", cols: ["Kind", "What it is", "Get it when"], named: "A place named for it" }),
      e.order("What to get"),
      hours(x, { h: "Still open after dinner?" }),
      wrong(x, { h: "What spoils it" }),
      cities(x, { h: `Where to find ${x.name}` }),
      price(x, { h: "What it costs" }),
      e.good("What separates a good one"),
    ],
  },
  region: {
    pick: (x) => ({ ask: "Not near any of these places?", btn: `Find the closest good ${x.name}` }),
    body: (x, e) => [
      matrix(x, { h: vary({ slug: x.s }, "m", ["The versions you will meet", "Same name, different food", "One dish, several opinions"]), cols: ["Version", "What it is", "Choose it when"], named: "A place named for it" }),
      cities(x, { h: `Where ${x.name} ${be(x.name)} a habit`, hi: "Far more than their share", first: "habit" }),
      rubric(x, { h: `How to judge ${x.name} anywhere else`, cols: ["Look at", "Good sign", "Bad sign"] }),
      e.order("What to order"),
      wrong(x, { h: "How to give yourself away" }),
      price(x, { h: "Prices, as the places put them" }),
      hours(x, { h: "Hours that catch people out" }),
      e.good("What separates a good one from a bad one"),
    ],
  },
  counter: {
    pick: (x) => ({ ask: "No time to compare?", btn: `Find ${x.name} near me` }),
    body: (x, e) => [
      rubric(x, { h: "What you can tell from the line", cols: ["Look at", "Good sign", "Bad sign"] }),
      e.order("What to order"),
      matrix(x, { h: "What you will be choosing between", cols: ["Kind", "What it is", "Get it when"], named: "A place named for it" }),
      wrong(x, { h: "What regulars do not do" }),
      hours(x, { h: "When it is open" }),
      cities(x, { h: `Where to find ${x.name}` }),
      price(x, { h: "What it costs" }),
      e.good("What a good one does differently"),
    ],
  },
  plate: {
    pick: (x) => ({ ask: "Rather have one picked for you?", btn: `Pick one place for ${x.name}` }),
    body: (x, e) => [
      rubric(x, { h: "How to tell from the plate", cols: ["Look at", "Good sign", "Send it back if"].map((c, i) => (i === 2 ? "Bad sign" : c)) }),
      price(x, { h: "What it is likely to cost" }),
      matrix(x, { h: "The versions on a menu", cols: ["Version", "What it is", "Order it when"], named: "A place named for it" }),
      e.order("What to order"),
      wrong(x, { h: "What to avoid" }),
      cities(x, { h: `Where to find ${x.name}` }),
      hours(x, { h: "When to go" }),
      e.good("What a good kitchen does differently"),
    ],
  },
  bowl: {
    pick: (x) => ({ ask: "Just want one that is good?", btn: `Find ${x.name} near me` }),
    body: (x, e) => [
      rubric(x, { h: "Look down the counter first", cols: ["Look at", "Good sign", "Bad sign"] }),
      matrix(x, { h: "Four directions to take it", cols: ["Kind", "What is in it", "Good when"], named: "A place named for it" }),
      wrong(x, { h: "How a good one goes wrong" }),
      e.order("What to order"),
      cities(x, { h: `Where to find ${x.name}` }),
      price(x, { h: "What it costs" }),
      hours(x, { h: "When it is open" }),
      e.good("What separates a good one"),
    ],
  },
  kitchen: {
    pick: (x) => ({ ask: "Know what you want already?", btn: `Pick one ${adj(x)} place near me`.replace(/one Asian/, "one Asian") }),
    body: (x, e) => [
      e.deep,
      matrix(x, { h: `${cap(adj(x))} food is several kitchens`, cols: ["Kitchen", "How it cooks", "Start with"], named: "A place named for it" }),
      e.hub,
      e.order("What to order first"),
      rubric(x, { h: "How to tell a serious kitchen", cols: ["Look at", "Good sign", "Bad sign"] }),
      wrong(x, { h: "Habits worth dropping" }),
      cities(x, { h: `Cities for ${x.name}` }),
      hours(x, { h: "Hours to know about" }),
      price(x, { h: "How it is priced" }),
      e.good("What separates a good one from a bad one"),
    ],
  },
  rare: {
    pick: (x) => ({ ask: `Is there ${adj(x) === x.name ? x.name : `any ${x.name}`} near you?`, btn: "Check, and pick me one" }),
    body: (x, e) => [
      cities(x, { h: `Where to find ${x.name}` }),
      x.card.sign ? section("What the sign may say instead", "", `
      <p>These kitchens do not always advertise under one name. Look for: ${esc(x.card.sign)}.</p>`) : "",
      matrix(x, { h: `${cap(num(x.card.styles.length))} dishes to know`, cols: ["Dish", "What it is", "Start here"], named: "A place named for it" }),
      e.order("What to order on a first visit"),
      rubric(x, { h: "Signs of a good kitchen", cols: ["Look at", "Good sign", "Bad sign"] }),
      wrong(x, { h: "What newcomers get wrong" }),
      hours(x, { h: "Check the hours before you drive" }),
      price(x, { h: "How it is priced" }),
      e.good("What separates a good one from a bad one"),
    ],
  },
};

/* ---- titles --------------------------------------------------------------------------- */
/* A title says what the page has: its own styles, not "Where to Find It" two hundred times. */
const SMALL = new Set(["and", "or", "of", "the", "a", "with", "in", "on", "vs", "from", "by", "de", "con"]);
const title = (t) => t.split(" ").map((w, i) => (i && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.replace(/(^|[-“])([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase()).replace(/-And-/g, "-and-"))).join(" ");
function names(x, n, w = "or") {
  const out = [];
  for (const s of x.card.styles) {
    const t = /,|\(|:| or /.test(s.name) || (w === "and" && / and /.test(s.name)) ? "" : s.name.replace(/^The /, "");
    if (t && t.length <= 18 && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(title(t));
  }
  return out.length >= n ? out.slice(0, n) : null;
}
const join = (xs, w) => (xs.length < 3 ? xs.join(` ${w} `) : `${xs.slice(0, -1).join(", ")} ${w} ${xs[xs.length - 1]}`);
function titles(x, near) {
  const L = x.card.layout, w0 = L === "kitchen" || L === "rare" ? "and" : "or", a3 = names(x, 3, w0), a2 = names(x, 2, w0);
  const N = title(near) + (/-food$/.test(x.s) && !/(pubs|bbq|food|restaurants)$/i.test(near) ? " Food" : "");
  const styles = (w, pre = "", end = "") => [...(a3 ? [`${pre}${N} Near You: ${join(a3, w)}${end}`] : []), ...(a2 ? [`${pre}${N} Near You: ${join(a2, w)}${end}`] : [])];
  const versus = () => [...(a3 ? [`${N} Near You: ${a3.join(" vs. ")}`] : []), ...(a2 ? [`${N} Near You: ${a2.join(" vs. ")}`] : [])];
  const T = {
    broth: [...styles("or", "", "?"), `${N} Near You: How to Judge the Bowl`],
    handheld: [...styles("or", "Good "), `Good ${N} Near You, and How to Spot Them`],
    styles: [...versus(), `${N} Near You: How to Tell the Real Thing`],
    shared: [...styles("or"), `${N} Near You: How It Works and What to Order`, `${N} Near You: How It Works`],
    morning: [...styles("or"), `${N} Near You: When to Go and What to Get`, `${N} Near You: What to Get`],
    sweet: [...styles("or", "", "?"), `${N} Near You: Which Kind to Get`],
    region: [...versus(), `${N} Near You: How to Judge It Anywhere`],
    counter: [...styles("or"), `${N} Near You: What to Look For and Order`, `${N} Near You: What to Look For`],
    plate: [...styles("or", "Good "), `Where to Get Good ${N}: Signs, Styles and Prices`, `Good ${N} Near You: Signs and Prices`],
    bowl: [...styles("or"), `${N} Near You: How to Pick a Good One`],
    kitchen: [...styles("and"), `${N} Near You: What to Order First`],
    rare: [...styles("and"), `${N} Near You: Where It Is, What to Order`, `${N} Near You: What to Order`],
  }[L];
  return T.flatMap((t) => [`${t} | Savor Scout`, t]);
}
module.exports = { LAYOUTS, titles };
