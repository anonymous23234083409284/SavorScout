/* Every kit email against the built page it links to, before any is sent.
 *
 *   node outreach/kits-audit.js            (after a build: it reads build/)
 *
 * Checks, for every kit in scripts/data/kits.json: no award or scam words
 * ("congratulations", "selected", "won" ...) and no claim words ("best",
 * ratings, prices) outside the restaurant's and campus's own names; the count
 * the email gives is on the page, next to "within"; every number in the fact
 * is the page's; the page prints no place closer than the claim allows and,
 * where its list runs closest first, doesn't list the restaurant further down
 * than the claim; the distance matches the page; the page is indexable and is
 * its own canonical; the one link is that page, with the address as the link
 * text, and no kit page is linked; the page marks the restaurant beside its
 * name with the label the email promises ("We've marked it on our page"); the
 * email says what's attached; the HTML and plain text say the same. Exits 1
 * on any problem. (outreach/PIPELINE.md, "The kit email")
 */
const fs = require("fs"), path = require("path");
const R = process.argv[2] || path.join(__dirname, "..");
const B = path.join(R, "build"), ORIGIN = "https://www.savorscout.net";
const KT = require(path.join(R, "outreach", "kits"));
const { CAMPUSES } = require(path.join(R, "scripts/lib/campuses"));
const { dataMonth } = require(path.join(R, "scripts/lib/page"));
const D = JSON.parse(fs.readFileSync(process.env.KITS || path.join(R, "scripts/data/kits.json"), "utf8"));
const BY = new Map(CAMPUSES.map((c) => [c.s, c]));
const MONTH = dataMonth(D.source);
const CLAIM = /\b(best|cheapest|cheap|open now|open late|top-rated|rated|ratings?|stars?|must-try|delicious|favou?rite|popular|famous|reviews?|affordable|budget|prices?|priced|#1|number one|no\. 1)\b|\$\d/i;
const SCAM = /\b(congratulat\w*|awards?|awarded|winners?|won(?!['’]t)|selected|nominat\w*|honou?r\w*|prestigious|exclusive|limited|urgent|act now|today only|claim (?:your|it)|certificate|plaque|guarantee\w*|click here|verify|invoice|payment|deadline|expires?|offer|discount|promo\w*)\b/i;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (h) => h.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|&#x27;/g, "'")
  .replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&middot;/g, "·").replace(/\s+/g, " ");
const shown = (t) => { const m = t.match(/(under )?(\d+(?:\.\d+)?) miles?\b/); return m ? (m[1] ? 0.05 : Number(m[2])) : null; };
/* The places a page lists: every list item with a map link, the link's text
   as the name, and the distance it prints, in miles ("0.2 miles", "under 0.1
   miles") or, in some formats, walking minutes ("4 minutes"). In page order. */
function listItems(html) {
  const out = [], re = /<li>([\s\S]*?)<\/li>/g; let m;
  while ((m = re.exec(html))) {
    const li = m[1];
    const a = li.match(/<a href="https:\/\/www\.google\.com\/maps\/search\/[^"]*"[^>]*>(?:<strong>)?([^<]+)(?:<\/strong>)?<\/a>/);
    if (!a) continue;
    const t = plain(li);
    const mi = t.match(/(under )?(\d+(?:\.\d+)?) miles?\b/), mins = t.match(/\b(\d+) minutes?\b/);
    if (mi) out.push({ n: a[1], d: mi[1] ? 0.05 : Number(mi[2]), unit: "mi" });
    else if (mins) out.push({ n: a[1], d: Number(mins[1]), unit: "min" });
  }
  return out;
}
/* the kit's name is the listing's name up to " | " or " • " ("Don | Japanese" is "Don") */
const isName = (listed, n) => listed === esc(n) || listed.startsWith(esc(n) + " | ") || listed.startsWith(esc(n) + " • ");
/* the first list item whose map link is the restaurant's own name */
function entryOf(h, n) {
  const re = /<li>([\s\S]*?)<\/li>/g; let m;
  while ((m = re.exec(h))) {
    const a = m[1].match(/<a href="https:\/\/www\.google\.com\/maps\/search\/[^"]*"[^>]*>(?:<strong>)?([^<]+)(?:<\/strong>)?<\/a>/);
    if (a && isName(a[1], n)) return m[1];
  }
  return null;
}
const bad = {}; const note = (k, s) => (bad[k] = bad[k] || []).push(s);
let n = 0; const subjLen = []; const ran = { count: 0, rank: 0, closest0: 0, ranked: 0, also: 0, numbers: 0 };
const pageCache = new Map();
const page = (u) => { if (!pageCache.has(u)) { const f = path.join(B, `${u}.html`); pageCache.set(u, fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null); } return pageCache.get(u); };
for (const [id, k] of Object.entries(D.kits)) {
  n++;
  const c = BY.get(k.c);
  const w = KT.kitText(k, c, BY, MONTH);
  const e = KT.emailFor(id, k, w, "[mailing address]");
  subjLen.push(e.subject.length);
  const names = [k.n, w.full, w.short, c.n].filter(Boolean).sort((a, b) => b.length - a.length);
  const scrub = (s) => names.reduce((t, x) => t.split(x).join(" "), s).replace(/https:\/\/www\.savorscout\.net\/\S*/g, " ");
  const mk = KT.markText(k);
  for (const [what, s] of [["subject", e.subject], ["text", e.text], ["badge", w.head + " " + w.sub], ["page label", mk || ""], ["captions", w.caps.join(" ")]]) {
    const m1 = scrub(s).match(CLAIM), m2 = scrub(s).match(SCAM);
    if (m1) note(`claim word in ${what}`, `${id}: "${m1[0]}"`);
    if (m2) note(`award/scam word in ${what}`, `${id}: "${m2[0]}"`);
  }
  if (/@/.test(e.text + e.html + e.subject)) note("an @ in the email", id);
  /* one link, the page; its text is the address itself; no kit page anywhere */
  if (e.links.length !== 1 || e.links[0] !== ORIGIN + k.u) note("links", id);
  const anchors = [...e.html.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)];
  if (anchors.length !== 1 || anchors[0][1] !== anchors[0][2] || anchors[0][1] !== e.links[0]) note("html anchors", id);
  if (/\/kit\//.test(e.text + e.html)) note("links a kit page", id);
  /* what's attached is said, and named as the renderer names it */
  if (!/They're attached to this email:/.test(e.text) || e.files.length !== 3 || !e.files.every((f) => f.startsWith(id.split("/")[1] + "-savor-scout-"))) note("attachments", id);
  const htmlText = plain(e.html.replace(/<li>/g, " - ").replace(/<\/p>|<br>|<\/li>|<\/ul>/g, " ")).replace(/\s+/g, " ").trim();
  if (htmlText !== e.text.replace(/\s+/g, " ").trim()) note("html and text differ", id);
  /* the page the email links to */
  const h = page(k.u);
  if (!h) { note("linked page missing", id); continue; }
  const can = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  if (can !== ORIGIN + k.u) note("linked page canonical differs", `${id}: ${can}`);
  if (/<meta name="robots" content="[^"]*noindex/i.test(h)) note("linked page is noindex", id);
  /* the page marks it, beside its own name, with the label the email promises */
  const li = entryOf(h, k.n);
  if (mk) {
    ran.label = (ran.label || 0) + 1;
    if (!li || !li.includes(`<span class="ss-mark"`) || !li.includes(`>${esc(mk)}</span>`)) note("the page doesn't mark it", `${id}: "${mk}"`);
    if (!/We've marked it on our page:/.test(e.text)) note("email doesn't say it's marked", id);
  } else if (/marked/.test(e.text) || (li && li.includes("ss-mark"))) note("marked without a label to show", id);
  const t = plain(h);
  const of = k.of.toLocaleString("en-US");
  const within = k.r === 1 ? "(?:a|1) mile" : `${k.r} miles`;
  ran.count++;
  if (!new RegExp(`(?:^|[^0-9,])${of.replace(/,/g, ",")}(?![0-9,])[^.]{0,60}?within ${within}`).test(t)) note("count not on the page", `${id}: "${of} … within ${within.replace(/\(\?:a\|1\)/, "a")}"`);
  /* numbers in the email's fact: only the page's count, the distance, the walk, the rank */
  const W = KT.pageWords(k);
  const allowed = new Set([of, String(k.r), String(k.mi), "0.1", String(KT.walkMin ? KT.walkMin(k.mi) : ""), ...(W.rank ? (W.rank.match(/\d+/g) || []) : [])]);
  ran.numbers++;
  for (const num of (scrub(w.fact).match(/\d[\d,]*(?:\.\d+)?/g) || [])) if (!allowed.has(num)) note("a number in the email that isn't from the page", `${id}: ${num} in "${w.fact}"`);
  /* the rank against what the page shows: no more places printed closer than the claim allows */
  const L0 = listItems(h), me = L0.find((x) => isName(x.n, k.n));
  if (!me) { note("restaurant not found in the page's list (can't check rank)", id); continue; }
  const L = L0.filter((x) => x.unit === me.unit);   // a page may print miles in one list, minutes in another
  const wantD = me.unit === "mi" ? shown(KT.milesText(k.mi).toLowerCase()) : KT.walkMin(k.mi);
  if (me.d !== wantD) note("distance differs from the page", `${id}: kit ${KT.milesText(k.mi)}, page ${me.d} ${me.unit}`);
  const closer = L.filter((x) => x !== me && x.d < me.d).length;
  const maxCloser = k.f === "food" || k.f === "any" ? 0 : /indie/.test(k.f) ? null
    : W.rank ? (/one of the (\d+)/.test(W.rank) ? Number(W.rank.match(/one of the (\d+)/)[1]) - 1 : Number(W.rank.match(/(\d)/)[1]) - 1) : null;
  if (maxCloser != null) { ran.rank++; if (maxCloser === 0) ran.closest0++; else ran.ranked++; }
  /* where the list runs closest first, the restaurant's place in it can't be behind the claim */
  const sorted = L.length > 1 && L.every((x, i) => i === 0 || L[i - 1].d <= x.d);
  const at = L.indexOf(me);
  if (maxCloser != null && sorted) { ran.order = (ran.order || 0) + 1; if (at > maxCloser) note("the page lists it further down than the claim", `${id}: "${W.rank || "the closest"}", listed ${at + 1}${["st", "nd", "rd"][at] || "th"}`); }
  if (maxCloser != null && closer > maxCloser) note("page prints more places closer than the claim allows", `${id}: "${W.rank || "the closest"}", page shows ${closer} closer`);
  /* "also" facts: their own pages list it, at that distance, first when "closest of all" */
  for (const [f, g, c2, m2] of k.also || []) {
    ran.also++;
    const u2 = g ? `/campus/${c2}/${g}` : `/campus/${c2}`;
    const h2 = page(u2); if (!h2) { note("an also-fact's page is missing", `${id}: ${u2}`); continue; }
    const L2a = listItems(h2), me2 = L2a.find((x) => isName(x.n, k.n)), L2 = me2 ? L2a.filter((x) => x.unit === me2.unit) : [];
    if (!me2) { note("an also-fact's page doesn't list it", `${id}: ${u2}`); continue; }
    if ((f === "food" || f === "any") && L2.some((x) => x !== me2 && x.d < me2.d)) note("an also-fact page prints a closer place", `${id}: ${u2}`);
  }
}
subjLen.sort((a, b) => a - b);
console.log(`checks run: ${JSON.stringify(ran)}`);
console.log(`emails checked: ${n}; subject length median ${subjLen[n >> 1]}, longest ${subjLen[n - 1]}`);
const keys = Object.keys(bad);
if (!keys.length) console.log("no problems found");
else process.exitCode = 1;
for (const k of keys) { console.log(`${bad[k].length}  ${k}`); bad[k].slice(0, 4).forEach((x) => console.log("     " + x)); }
