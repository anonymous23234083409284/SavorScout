/* The judging table, style comparison and ordering mistakes of each food and diet guide, from data/dish-cards/*.txt
   (format: data/dish-cards/README.md). The file a card sits in is the layout its page takes. */
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "..", "data", "dish-cards");
/* In diet.txt but served under /food/. */
const FOOD_IN_DIET = new Set(["salad", "grain-bowls", "halal-food"]);

const CARDS = new Map();
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith(".txt")).sort()) {
  const layout = f.replace(/\.txt$/, "");
  let cur = null;
  for (const raw of fs.readFileSync(path.join(DIR, f), "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const mark = line[0], parts = line.slice(1).split("|").map((s) => s.trim());
    if (mark === "@") {
      const [, slug, names] = /^@(\S+)(?:\s+~(.*))?$/.exec(line);
      cur = { slug, layout: layout === "diet" && FOOD_IN_DIET.has(slug) ? "bowl" : layout, names: (names || "").split(",").map((s) => s.trim()).filter((s) => s && s[0] !== "-"), checks: [], styles: [], wrong: [], sign: "" };
      const key = layout === "diet" && !FOOD_IN_DIET.has(slug) ? `diet:${slug}` : slug;
      if (CARDS.has(key)) throw new Error(`dish-cards: ${key} is in two files`);
      CARDS.set(key, cur);
    } else if (!cur) throw new Error(`dish-cards: ${f} starts without a guide`);
    else if (mark === "?") cur.checks.push(parts);
    else if (mark === "=") {
      const [, name, to] = /^(.*?)(?:\s*>([a-z0-9-]+))?$/.exec(parts[0]);
      cur.styles.push({ name, to: to || "", what: parts[1] || "", when: parts[2] || "" });
    } else if (mark === "!") cur.wrong.push(line.slice(1).trim());
    else if (mark === "&") cur.sign = line.slice(1).trim();
    else throw new Error(`dish-cards: ${f}: cannot read "${line}"`);
  }
}
module.exports = { CARDS };
