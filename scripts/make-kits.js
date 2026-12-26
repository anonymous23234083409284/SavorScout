/* Restaurant kits (outreach/kits.js, outreach/PIPELINE.md "Restaurant kits").
 *
 * Marks each kit's restaurant on the page its email points to: a small label
 * beside its name in the page's list ("Closest to campus", "2nd-closest to
 * campus", "One of the 10 closest"). That is the fact the email states, and
 * the page's own list already shows it. Nothing else on the page changes. A kit that only states
 * a distance gets no label.
 *
 * There are no kit pages on the site (owner, Dec 26: mark the restaurant, don't
 * give it a whole page). The badge and social images go to the restaurant as
 * attachments to its email, made locally by outreach/kit-files.js.
 *
 * READS   scripts/data/kits.json, and the built pages
 * WRITES  the built pages that list a marked restaurant
 */
const fs = require("fs");
const path = require("path");
const { BUILD, isParked, esc } = require("./lib/page");
const { CAMPUSES } = require("./lib/campuses");
const { markText } = require("../outreach/kits");

const WHO = "make-kits";
const KITS = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "kits.json"), "utf8"));
const CAMPUS = new Set(CAMPUSES.map((c) => c.s));
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* The site's small pill, in the brand gradient, styled inline so it looks the
   same in every page format. */
const STYLE = "display:inline-block;padding:1px 9px;border-radius:999px;background:linear-gradient(90deg,#ffc857,#ff7a2f);" +
  "color:#1a0a00;font-size:12.5px;font-weight:700;line-height:1.5;vertical-align:2px;white-space:nowrap";
const label = (text) => ` <span class="ss-mark" style="${STYLE}">${esc(text)}</span>`;

/* The restaurant's own entry: the first list item whose map link is its name
   ("Don", or the listing's "Don | Japanese"), never another place's name that
   starts the same way ("Adriatico's New York Style"). */
const entry = (name) => new RegExp(
  `(<li>(?:(?!</li>)[\\s\\S])*?<a href="https://www\\.google\\.com/maps/search/[^"]*"[^>]*>(?:<strong>)?${rx(esc(name))}(?: [|\u2022] [^<]*)?(?:</strong>)?</a>)` +
  `((?:(?!</li>)[\\s\\S])*?</li>)`);

function main() {
  fs.rmSync(path.join(BUILD, "kit"), { recursive: true, force: true });   // kit pages are gone; clear older builds
  const byPage = new Map();
  let gone = 0;
  for (const [id, k] of Object.entries(KITS.kits)) {
    /* A page parked since the kits were picked takes its kits with it. */
    if (!CAMPUS.has(k.c) || isParked(k.u)) { gone++; continue; }
    if (!byPage.has(k.u)) byPage.set(k.u, []);
    byPage.get(k.u).push([id, k]);
  }
  const missing = [], unplaced = [];
  let marked = 0, plain = 0, pages = 0;
  for (const [u, kits] of byPage) {
    const f = path.join(BUILD, `${u}.html`);
    let page = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
    const titled = /<h1>[^<]+<\/h1>/.test(page);
    let changed = false;
    for (const [id, k] of kits) {
      /* the page must be built and list the restaurant by its own name */
      const named = new RegExp(`>${rx(esc(k.n))}(?: [|\u2022] [^<]*)?<`);
      if (!titled || !named.test(page)) { missing.push(id); continue; }
      const text = markText(k);
      if (!text) { plain++; continue; }
      const re = entry(k.n), m = page.match(re);
      if (!m) { unplaced.push(id); continue; }
      marked++;
      if (m[2].includes('class="ss-mark"')) continue;   // marked already (a second run on the same build)
      page = page.replace(re, (all, a, rest) => a + label(text) + rest);
      changed = true;
    }
    if (changed) { fs.writeFileSync(f, page); pages++; }
  }
  /* More than a few missing means the pages and kits.json have drifted apart:
     re-pick (node outreach/kits.js pick) rather than ship kits that say less. */
  if (missing.length > 25) {
    console.error(`${WHO}: ${missing.length} kits link to a page that is missing or no longer lists them, e.g. ${missing.slice(0, 5).join(", ")}`);
    process.exit(1);
  }
  /* A label that can't be placed is a page format the marking doesn't read yet;
     outreach/kits-audit.js stops those kits from being sent. */
  if (unplaced.length) console.warn(`${WHO}: ${unplaced.length} label(s) not placed (list markup not recognised), e.g. ${unplaced.slice(0, 3).join(", ")}`);
  console.log(`${WHO}: marked ${marked} restaurants on ${pages || "their"} pages` +
    (pages ? "" : " (already marked)") + `; ${plain} state only a distance and get no label` +
    (gone ? `; ${gone} left out (page parked)` : "") + (missing.length ? `; ${missing.length} left out (not on their page)` : ""));
}

main();
