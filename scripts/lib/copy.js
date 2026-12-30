/* Words written by hand for single pages (data/page-copy.json).
 *
 * Most place pages say what their archetype says (lib/archetypes.js), with their own names and numbers in it. A page in that
 * file has an opening of its own, a section on which street to head for, one pick with the reason for it, and one question
 * with its answer. Its title, its main heading, its description and every list stay as they are.
 *
 * OFF UNLESS SWITCHED ON. "live" in the file is false: a build of the site does not change by this file being there. Set it to
 * true, or to a list of page addresses to release a few at a time. SS_COPY=1 turns every page on for one run, which is how
 * scripts/preview-copy.js shows them on this computer.
 *
 * The words hold no fact that can go stale by itself. A place is named in braces and looked up on the page's own list when the
 * page is built, nearest branch first:
 *
 *     {Perry's}     its name            {Perry's:m}  with how far, as the rest of the page says it
 *     {Perry's:w}   with the walk       {Perry's:h}  with how far, and the hours it posts
 *     {Perry's:t}   with when it shuts  {Perry's:o}  with when it opens
 *     {Degrees=Degrees Restaurant:m}    under a shorter name       {Skyline Chili@Ludlow:m}  the branch on that street
 *     {count}                           how many places are close, as the page counts them
 *
 * What the words say about a place beyond that ("open latest", "the nearest table") is listed under "holds" and checked against
 * the list, and "was" is how far the pick is and what hours it posted when the reason for it was written. If a name is gone or
 * something said has stopped being so, the page keeps its ordinary words, all of them, and the build says which page and why.
 */
const COPY = require("../data/page-copy.json");
const M = require("./modules");
const { hoursLine } = require("./around");
const { near } = require("./archetypes");
const { esc, fmt, vary, link, away, tillWords, fromWords } = M;

const on = (key) => process.env.SS_COPY === "1" || COPY.live === true || (Array.isArray(COPY.live) && COPY.live.includes(key));
class Stale extends Error {}
const stop = (why) => { throw new Stale(why); };

/* ---- finding a place by its name ------------------------------------------------- */
const plain = (s) => s.toLowerCase().replace(/[’‘]/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/* Minutes to sort by: on foot where that is a walk, by car after that. */
const trip = (p) => (p.w !== null && p.w <= 20 ? p.w : 100 + (p.d === null ? 99 : p.d));
/* "Degrees=Degrees Restaurant" is shown as the first and looked up as the second; "@Ludlow" asks for the branch on that street. */
function place(x, name) {
  const [, as, want, street] = /^(?:([^=]+)=)?([^@]+)(?:@(.+))?$/.exec(name);
  const p = x.L.filter((q) => plain(q.n).startsWith(plain(want)) && (!street || plain(q.st).includes(plain(street)))).sort((a, b) => trip(a) - trip(b) || a.mi - b.mi)[0];
  return p ? { p, shown: as ? { ...p, n: as } : p } : stop(`"${want}"${street ? ` on ${street}` : ""} is not on its list`);
}

/* ---- what can be said about it --------------------------------------------------- */
const long = (t) => t.replace(/^(\d+)-min /, "$1-minute ");
/* The minutes in the words of the page's lists. Past twenty on foot it is a drive, as in the pick (pickHtml in lib/modules.js). */
const far = (x, p) => (p.w === 0 ? "less than a minute away" : long(!p.inside && !x.car && p.w > 20 && p.d !== null ? `${Math.max(1, p.d)}-min drive` : away(p, x.car)));
const hours = (p) => (p.h ? hoursLine(p.h).replace(/^(Daily|Open) /, (s) => s.toLowerCase()) : stop(`"${p.n}" posts no hours now`));
const PART = {
  m: far, w: (x, p) => (p.w === null ? stop(`"${p.n}" has no walk to it`) : p.w === 0 ? far(x, p) : `${p.w}-minute walk`), h: (x, p) => `${far(x, p)}, ${hours(p)}`,
  t: (x, p) => `${far(x, p)}, ${hours(p) && tillWords(p)}`, o: (x, p) => `${far(x, p)}, ${hours(p) && fromWords(p)}`,
};
function countLine(x) {
  const { a, b, s, l, w } = near(x), n = fmt(a), m = fmt(b);
  if (!a || b <= a) return stop("its count of places close by no longer makes a sentence");
  return vary(x, "copy", [`We can confirm ${n} open place${a === 1 ? "" : "s"} within a ${s}-minute ${w} and ${m} within ${l}.`, `In all, ${n} open place${a === 1 ? " is" : "s are"} within a ${s}-minute ${w}, and ${m} within ${l}.`,
    `Our count of open places: ${n} within a ${s}-minute ${w}, ${m} within ${l}.`, `Within a ${s}-minute ${w} we could confirm ${n} open place${a === 1 ? "" : "s"}, and ${m} within ${l}.`]);
}
/* As text, or as HTML with each name a link to its map, like the names in the lists. */
const fill = (x, text, html) => text.split(/(\{[^{}]+\})/).map((t) => {
  if (!/^\{/.test(t)) return html ? esc(t) : t;
  if (t === "{count}") return countLine(x);
  const [, name, how] = /^\{(.+?)(?::([mwhto]))?\}$/.exec(t), { p, shown } = place(x, name), more = how ? ` (${PART[how](x, p)})` : "";
  return html ? `${link(shown)}${esc(more)}` : `${shown.n}${more}`;
}).join("");

/* ---- what the words claim, asked of the list again ------------------------------- */
const food = (p) => !p.shy && !p.sweet && !p.coffee, handy = (x, p) => p.min !== null && p.min <= (x.car ? 8 : 15);
const shuts = (p) => (p.h24 ? 999 : Math.max(0, ...(p.till || []).filter((q) => q !== null)));
const opens = (p) => (p.h24 ? 0 : Math.min(999, ...(p.from || []).slice(0, 5).filter((q) => q !== null)));
/* Nobody of that kind who is not named is closer; or, within reach, shuts later or opens sooner. A tie is no lie. */
const closest = (of) => (x, ps) => !x.L.some((p) => food(p) && of(p) && !ps.includes(p) && trip(p) < Math.max(...ps.map(trip)));
const latest = (of) => (x, ps) => !x.L.some((p) => food(p) && of(p) && !ps.includes(p) && handy(x, p) && shuts(p) > Math.min(...ps.map(shuts)));
const each = (f) => (x, ps) => ps.every(f);
const HOLDS = {
  "nearest": closest(() => true), "nearest table": closest((p) => p.sit), "nearest counter": closest((p) => p.quick), "nearest local": closest((p) => !p.chain),
  "nearest local table": closest((p) => p.sit && !p.chain), "nearest local counter": closest((p) => p.quick && !p.chain),
  "nearest late": closest((p) => shuts(p) >= 92), "nearest pizza": closest((p) => /pizza/i.test(p.c)), "only table on foot": (x, ps) => x.L.filter((p) => food(p) && p.sit && p.w !== null && p.w <= 20).every((p) => ps.includes(p)),
  "nearest with hours": closest((p) => !!p.h), "nearest local with hours": closest((p) => !p.chain && !!p.h),
  "open latest": latest(() => true), "local open latest": latest((p) => !p.chain),
  "opens first": (x, ps) => !x.L.some((p) => !p.shy && !ps.includes(p) && handy(x, p) && opens(p) < Math.min(...ps.map(opens))),
  "never closes": each((p) => p.h24), "takes reservations": each((p) => p.books), "every day": each((p) => p.h24 || !!(p.h && p.h.every((d) => d && d.length))),
};

const was = (x, p) => `${away(p, x.car)}, ${p.h ? hoursLine(p.h) : "no hours posted"}`;
function write(x, w) {
  const got = place(x, w.pick);
  if (was(x, got.p) !== w.was) stop(`its pick, "${got.p.n}", is now "${was(x, got.p)}", and the reason was written for "${w.was}"`);
  for (const [say, names] of Object.entries(w.holds || {})) {
    if (!HOLDS[say]) throw new Error(`page-copy.json, ${x.slug}: nothing checks "${say}"`);
    if (!HOLDS[say](x, names.map((n) => place(x, n).p))) stop(`"${say}" is no longer so of ${names.join(" and ")}`);
  }
  const own = {
    lede: fill(x, w.open), pick: { ...got, why: w.why, ask: w.ask }, question: [w.q, fill(x, w.a)], instead: w.instead,
    where: `
      <h2 data-toc="Where to go">${esc(w.head)}</h2>
      <p>${fill(x, w.walk, true)}</p>`,
  };
  /* Names the page's automatic parts should not put forward either: a lounge that opens at ten is no dinner before a show. */
  for (const n of w.skip || []) place(x, n).p.shy = true;
  return own;
}

const kept = [];
function forPage(x) {
  const w = on(x.slug) && COPY.pages[x.slug];
  if (!w) return null;
  try { return write(x, w); } catch (e) {
    if (!(e instanceof Stale)) throw e;
    kept.push(x.slug);
    console.warn(`page-copy: ${x.slug} keeps its ordinary words, because ${e.message}`);
    return null;
  }
}
/* The page's questions with the written one first, in place of the one that asked the same. */
const questions = (x, own, qs) => (own ? [[own.question[0], () => own.question[1]], ...qs.filter(([q]) => !(own.instead && (typeof q === "function" ? q(x) : q).startsWith(own.instead)))] : qs);

module.exports = { forPage, questions, kept, was, place, HOLDS, PAGES: COPY.pages };
