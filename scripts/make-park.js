/* Takes the parked pages off the site, and every link to them with them.
 *
 * WHY
 * On Dec 20, 2026 the owner asked for the pages Search Console listed as not
 * indexed to come off the site, kept rather than deleted so any of them can
 * come back (data/parked.json lists them, says why, and says how). Their data
 * and their generators stay as they are; this step runs last and:
 *
 *   1. deletes each parked page from the build, so its URL gets the site's 404;
 *   2. takes every link to one out of the rest of the site. A card, a chip, a
 *      list row or a closing link that exists only to point at a parked page
 *      goes; a link inside a sentence or a table becomes plain text, so the
 *      sentence still reads ("dim sum, pancakes and vegan");
 *   3. drops parked URLs from structured data (list items are renumbered);
 *   4. removes a list or section left empty by that;
 *   5. stops the build if any link to a parked page survives anywhere.
 *
 * Lists that know about parking already leave parked pages out (breadcrumbs,
 * guide chips, campus food guides, sitemaps, dataset files, the embed
 * builder); this step is what guarantees the result for everything else.
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, PARKED, MERGED, isParked } = require("./lib/page");

const WHO = "make-park";
const stats = { deleted: 0, files: 0, removed: 0, unwrapped: 0, ld: 0, emptied: 0, sections: 0 };

/* 1. The pages themselves. /campus/x -> build/campus/x.html */
for (const p of PARKED) {
  const f = path.join(BUILD, `${p}.html`);
  if (fs.existsSync(f)) { fs.unlinkSync(f); stats.deleted++; }
  const dir = path.join(BUILD, p);   // a campus whose food pages are all parked leaves an empty folder
  if (fs.existsSync(dir) && fs.statSync(dir).isDirectory() && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
}

/* A merged page has to land somewhere: its redirect is in vercel.json, and the page it goes to was built. */
{
  const routes = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8")).routes;
  const bad = Object.entries(MERGED.pages).filter(([from, to]) =>
    !routes.some((r) => r.src === `^${from}$` && r.status === 308 && r.headers.Location === to) || !fs.existsSync(path.join(BUILD, `${to}.html`)));
  if (bad.length) {
    console.error(`${WHO}: ${bad.length} merged pages have no redirect in vercel.json, or no page to land on:`);
    bad.forEach(([from, to]) => console.error(`  ${from} -> ${to}`));
    process.exit(1);
  }
}

const internal = (href) => href.startsWith("/") || href.startsWith(ORIGIN);
const parkedHref = (href) => internal(href) && isParked(href);
const HREF = /\bhref="([^"]*)"/;

/* 3. Structured data: list items pointing at a parked page go, the rest are
   renumbered; any plain URL string to one goes too. */
function cleanLd(node) {
  let changed = false;
  const target = (it) => (typeof it === "string" ? it : it && (it.url || it["@id"] || (typeof it.item === "string" ? it.item : it.item && (it.item.url || it.item["@id"]))));
  const walk = (o) => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      if (k === "itemListElement" && Array.isArray(v)) {
        const keep = v.filter((it) => { const t = target(it); return !(typeof t === "string" && parkedHref(t)); });
        if (keep.length !== v.length) {
          changed = true;
          keep.forEach((it, i) => { if (it && typeof it === "object" && "position" in it) it.position = i + 1; });
          o[k] = keep;
          if ("numberOfItems" in o) o.numberOfItems = keep.length;
        }
        keep.forEach(walk);
      } else if (Array.isArray(v) && v.some((x) => typeof x === "string" && parkedHref(x))) {
        o[k] = v.filter((x) => !(typeof x === "string" && parkedHref(x))); changed = true;
      } else if (typeof v === "string" && k !== "@id" && parkedHref(v) && /^(url|item|sameAs|relatedLink|significantLink)$/.test(k)) {
        delete o[k]; changed = true;
      } else walk(v);
    }
  };
  walk(node);
  return changed;
}

/* 2. Links in the page. Works on the markup outside <script> blocks. */
function cleanHtml(html) {
  let n = 0, u = 0;
  // A card, or a list row that starts with the link, exists for that link.
  html = html.replace(/<li class="card">[\s\S]*?<\/li>/g, (li) => {
    const m = li.match(HREF);
    if (m && parkedHref(m[1])) { n++; return ""; }
    return li;
  });
  html = html.replace(/<li>(\s*)<a\b[^>]*>[\s\S]*?<\/li>/g, (li) => {
    const m = li.match(HREF);
    if (m && parkedHref(m[1]) && /^<li>\s*<a\b/.test(li)) { n++; return ""; }
    return li;
  });
  // A chip, or a closing link in the "More" row.
  html = html.replace(/\s*<a class="pill[^"]*"[^>]*>[\s\S]*?<\/a>/g, (a) => {
    const m = a.match(HREF);
    if (m && parkedHref(m[1])) { n++; return ""; }
    return a;
  });
  html = html.replace(/<nav class="ss-endnav"[\s\S]*?<\/nav>/g, (nav) =>
    nav.replace(/\s*<a\b[^>]*>[\s\S]*?<\/a>/g, (a) => {
      const m = a.match(HREF);
      if (m && parkedHref(m[1])) { n++; return ""; }
      return a;
    }));
  // A link in a "·"-separated row goes with one separator. The link text may
  // not run past its own </a>, or one match could swallow the next link.
  const A = String.raw`<a\b[^>]*\bhref="([^"]*)"[^>]*>(?:(?!<\/a>)[\s\S])*<\/a>`;
  html = html.replace(new RegExp(String.raw`${A}\s*&middot;\s*`, "g"), (all, href) => (parkedHref(href) ? (n++, "") : all));
  html = html.replace(new RegExp(String.raw`\s*&middot;\s*${A}`, "g"), (all, href) => (parkedHref(href) ? (n++, "") : all));
  // Anything else: the words stay, the link goes.
  html = html.replace(/<a\b[^>]*\bhref="([^"]*)"[^>]*>((?:(?!<\/a>)[\s\S])*)<\/a>/g, (all, href, inner) => (parkedHref(href) ? (u++, inner) : all));
  return { html, n, u };
}

/* 4. A list or row of chips this step emptied goes, with the label or h3 over
   it; a section left with only its heading and an introduction goes too, and
   its "On this page" entry with it. Sections this step did not touch are left
   alone, however short. */
const gone = new Set();
function tidy(html) {
  let e = 0, s = 0;
  const empty = /<(ul|ol)(?: class="[^"]*")?>\s*<\/\1>|<p class="pills">\s*<\/p>|<nav class="ss-endnav"[^>]*>\s*<\/nav>/g;
  html = html.replace(empty, () => { e++; return "<!--emptied-->"; });
  html = html.replace(/<p class="pills-label">[\s\S]*?<\/p>\s*<!--emptied-->|<h3>(?:(?!<\/h3>)[\s\S])*<\/h3>\s*<!--emptied-->/g, "<!--emptied-->");
  html = html.replace(/\s*<section class="ss-sec" id="([^"]+)">([\s\S]*?)<\/section>/g, (all, id, inner) => {
    if (!inner.includes("<!--emptied-->")) return all;
    const rest = inner.replace(/<!--emptied-->/g, "").replace(/<h2[^>]*>[\s\S]*?<\/h2>/, "")
      .replace(/<p>(?:(?!<a\b)[\s\S])*?<\/p>/g, "").trim();
    if (rest) return all;
    gone.add(id); s++; return "";
  });
  return { html: html.replace(/<!--emptied-->/g, ""), e, s };
}

function walk(dir, out) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) { if (f !== "static" && f !== ".sitemap") walk(p, out); }
    else if (f.endsWith(".html")) out.push(p);
  }
  return out;
}

const files = walk(BUILD, []);
const leftover = [];
for (const f of files) {
  const src = fs.readFileSync(f, "utf8");
  // Split into script blocks (left alone, except JSON-LD) and markup.
  const parts = src.split(/(<script\b[\s\S]*?<\/script>)/);
  let changed = false;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith("<script")) {
      const m = part.match(/^(<script type="application\/ld\+json">)([\s\S]*)(<\/script>)$/);
      if (!m) continue;
      const doc = JSON.parse(m[2]);
      if (cleanLd(doc)) { parts[i] = m[1] + JSON.stringify(doc) + m[3]; stats.ld++; changed = true; }
      continue;
    }
    if (!/\bhref="/.test(part)) continue;
    const r = cleanHtml(part);
    if (r.n || r.u) {
      const t = tidy(r.html);
      parts[i] = t.html; changed = true;
      stats.removed += r.n; stats.unwrapped += r.u; stats.emptied += t.e; stats.sections += t.s;
    }
  }
  let out = parts.join("");
  if (gone.size) {
    for (const id of gone) out = out.replace(new RegExp(`<li><a href="#${id}">(?:(?!<\\/a>)[\\s\\S])*<\\/a><\\/li>`, "g"), "");
    gone.clear();
  }
  if (changed) { fs.writeFileSync(f, out); stats.files++; }

  // 5. Nothing may still point at a parked page.
  for (const m of out.replace(/<script\b(?![^>]*ld\+json)[\s\S]*?<\/script>/g, "").matchAll(/\bhref="([^"]*)"|"(?:url|item|@id)":"([^"]*)"/g)) {
    const href = m[1] || m[2];
    if (parkedHref(href)) leftover.push(`${path.relative(BUILD, f)} -> ${href}`);
  }
}

if (leftover.length) {
  console.error(`${WHO}: ${leftover.length} links to parked pages survived, e.g.:`);
  leftover.slice(0, 20).forEach((l) => console.error("  " + l));
  process.exit(1);
}
console.log(`${WHO}: ${stats.deleted} parked pages taken off; in ${stats.files} pages, ${stats.removed} links removed, ` +
  `${stats.unwrapped} turned into plain text, ${stats.ld} structured-data blocks cleaned, ${stats.emptied} emptied lists and ` +
  `${stats.sections} emptied sections removed; no link to a parked page remains`);
