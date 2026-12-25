/* Restaurant kits (outreach/kits.js, outreach/PIPELINE.md "Restaurant kits").
 *
 * One page, build/kit/index.html, serves every /kit/<campus>/<place>
 * (vercel.json). In the browser it draws that restaurant's free kit (a
 * website badge, an Instagram post and story, a printable window sign with a
 * QR code) from build/kit/d/<campus>.json, written here with every sentence
 * already made from the site's data, so the page itself says nothing the
 * data does not.
 *
 * Not in the sitemap, no canonical, noindex: these pages are for the
 * restaurants we email, not for search, and a thousand near-identical pages
 * are what the site is recovering from.
 *
 * WRITES
 *   build/kit/index.html        the page
 *   build/kit/kit.js            the drawing code (scripts/kit/kit.js)
 *   build/kit/qrcode.js         QR codes (scripts/vendor/qrcode-generator.js, MIT)
 *   build/kit/d/<campus>.json   the kits for one campus, with its dot art
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, render, shellOrDie, dataMonth, isParked, esc } = require("./lib/page");
const { CAMPUSES } = require("./lib/campuses");
const { campusNames, kitText } = require("../outreach/kits");

const WHO = "make-kits";
const DATA = path.join(__dirname, "data");
const KITS = JSON.parse(fs.readFileSync(path.join(DATA, "kits.json"), "utf8"));
const ART = JSON.parse(fs.readFileSync(path.join(DATA, "campus-art.json"), "utf8")).pages;
const BY = new Map(CAMPUSES.map((c) => [c.s, c]));
const MONTH = dataMonth(KITS.source);
const OUT = path.join(BUILD, "kit");

function main() {
  const shell = shellOrDie(WHO);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, "d"), { recursive: true });

  const byCampus = {};
  let gone = 0;
  const missing = [];
  for (const [id, k] of Object.entries(KITS.kits)) {
    const c = BY.get(k.c);
    /* A page parked since the kits were picked takes its kits with it. */
    if (!c || isParked(k.u)) { gone++; continue; }
    const place = id.split("/")[1];
    /* The page the kit links to must be built and must list the restaurant. */
    const f = path.join(BUILD, `${k.u}.html`);
    const page = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
    const h1 = (page.match(/<h1>([^<]+)<\/h1>/) || [])[1];
    if (!h1 || !page.includes(esc(k.n))) { missing.push(id); continue; }
    const w = kitText(k, c, BY, MONTH);
    w.ut = h1.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    (byCampus[k.c] = byCampus[k.c] || {})[place] = {
      n: k.n, addr: [k.st, k.town].filter(Boolean).join(", "), f: k.f, mi: k.mi, u: k.u, x: k.x, y: k.y,
      camp: `${k.c}.${place}`, ...w,
    };
  }
  let files = 0;
  for (const [s, kits] of Object.entries(byCampus)) {
    const c = BY.get(s);
    const { full, short } = campusNames(c);
    fs.writeFileSync(path.join(OUT, "d", `${s}.json`), JSON.stringify({
      campus: { s, full, short, city: `${c.c}, ${c.r}`, pts: ART[s] || [] }, kits,
    }));
    files++;
  }
  /* More than a few missing means the pages and kits.json have drifted apart:
     re-pick (node outreach/kits.js pick) rather than ship kits that say less. */
  if (missing.length > 25) {
    console.error(`${WHO}: ${missing.length} kits link to a page that is missing or no longer lists them, e.g. ${missing.slice(0, 5).join(", ")}`);
    process.exit(1);
  }
  fs.copyFileSync(path.join(__dirname, "kit", "kit.js"), path.join(OUT, "kit.js"));
  fs.copyFileSync(path.join(__dirname, "vendor", "qrcode-generator.js"), path.join(OUT, "qrcode.js"));

  const title = "Your Free Savor Scout Kit";
  const desc = "A free badge, Instagram post and story, and window sign for a restaurant on Savor Scout's campus food map.";
  const body = `      <h1 id="kit-h1">Your Savor Scout kit</h1>
      <p class="lede" id="kit-lede">Loading your kit&hellip;</p>
      <noscript><p>This page draws your badge and images in the browser, so it needs JavaScript.</p></noscript>
${STYLE}
      <section id="kit-badge" class="kit-sec" hidden>
        <h2>1. A badge for your website</h2>
        <div class="kit-preview" id="badge-preview"></div>
        <p>Paste this where your website lets you add HTML (Squarespace: a Code block; Wix: Embed HTML; WordPress: a Custom HTML block):</p>
        <textarea id="badge-code" class="kit-code" readonly rows="5" aria-label="Badge code"></textarea>
        <p class="kit-actions"><button type="button" class="kit-btn" id="badge-copy">Copy the code</button>
          <button type="button" class="kit-btn kit-btn--quiet" id="badge-png">Download it as an image</button></p>
        <p class="kit-small">Using the image instead? Link it to <a id="badge-link" href="/"></a></p>
      </section>
      <section id="kit-social" class="kit-sec" hidden>
        <h2>2. An Instagram post and story</h2>
        <div class="kit-shots">
          <figure><canvas id="post" width="1080" height="1350" aria-label="Instagram post"></canvas>
            <figcaption><button type="button" class="kit-btn" data-dl="post">Download the post</button></figcaption></figure>
          <figure><canvas id="story" width="1080" height="1920" aria-label="Instagram story"></canvas>
            <figcaption><button type="button" class="kit-btn" data-dl="story">Download the story</button></figcaption></figure>
        </div>
        <h3>Captions you can use</h3>
        <ul id="captions" class="kit-caps"></ul>
      </section>
      <section id="kit-sign" class="kit-sec" hidden>
        <h2>3. A sign for your window</h2>
        <p>Letter size, with a QR code that opens the page your restaurant is on. Print it, or choose &ldquo;Save as PDF&rdquo; in the print window.</p>
        <div class="kit-sign-wrap"><div id="sign" class="kit-sign"></div></div>
        <p class="kit-actions"><button type="button" class="kit-btn" id="sign-print">Print the sign</button></p>
      </section>
      <section id="kit-about" class="kit-sec" hidden>
        <h2>Where this comes from</h2>
        <p id="kit-source"></p>
      </section>
      <script src="/kit/qrcode.js" defer></script>
      <script src="/kit/kit.js" defer></script>`;
  const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: title, description: desc });
  let html = render(shell, { title: `${title} | Savor Scout`, desc, url: `${ORIGIN}/kit/`, body, ld, who: WHO });
  html = html
    .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, "")
    .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/i, "")
    .replace(/<meta name="robots" content="[^"]*"\s*\/?>/i, "")
    .replace("</head>", '<meta name="robots" content="noindex"></head>');
  if (/rel="canonical"/.test(html) || !/name="robots" content="noindex"/.test(html)) {
    console.error(`${WHO}: canonical still present or noindex missing`);
    process.exit(1);
  }
  fs.writeFileSync(path.join(OUT, "index.html"), html);
  console.log(`${WHO}: ${Object.keys(KITS.kits).length - gone - missing.length} kits for ${files} campuses -> build/kit/ (noindex, not in the sitemap)` +
    (gone ? `; ${gone} left out (page parked)` : "") + (missing.length ? `; ${missing.length} left out (not on their page)` : ""));
}

const STYLE = `      <style>
        .kit-sec{margin:34px 0}
        .kit-preview{padding:28px;border-radius:18px;background:repeating-conic-gradient(#f4f1ec 0 25%,#fff 0 50%) 0 0/24px 24px;margin:0 0 16px}
        .kit-code{width:100%;box-sizing:border-box;font:13px/1.5 'IBM Plex Mono',ui-monospace,monospace;color:var(--text);background:var(--raised);
          border:1px solid var(--line);border-radius:12px;padding:12px;resize:vertical}
        .kit-actions{display:flex;gap:10px;flex-wrap:wrap}
        .kit-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 20px;border:0;border-radius:999px;background:var(--hot);color:#1a0a00;
          font:inherit;font-size:15px;font-weight:700;cursor:pointer}
        .kit-btn--quiet{background:transparent;color:var(--ink);border:1px solid var(--line-warm);font-weight:600}
        .kit-btn:hover{filter:brightness(1.08)}
        .kit-small{font-size:14px;color:var(--soft)}
        .kit-shots{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start}
        .kit-shots figure{margin:0}
        .kit-shots canvas{width:100%;height:auto;display:block;border-radius:14px;border:1px solid var(--line)}
        .kit-shots figcaption{margin-top:10px}
        .kit-caps{list-style:none;padding:0;margin:0;display:grid;gap:10px}
        .kit-caps li{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 14px;border-radius:14px;
          background:var(--raised);border:1px solid var(--line)}
        .kit-caps p{margin:0;font-size:15px}
        .kit-sign-wrap{max-width:430px;border-radius:10px;overflow:hidden;border:1px solid var(--line);margin:0 0 14px}
        .kit-sign svg{display:block;width:100%;height:auto}
        @media (max-width:640px){.kit-shots{grid-template-columns:1fr}}
        #kit-print{display:none}
        @media print{
          @page{size:letter;margin:.35in}
          html,body{background:#fff!important;margin:0!important;padding:0!important}
          body>*:not(#kit-print){display:none!important}
          html::before,html::after,body::before,body::after{display:none!important}
          #kit-print{display:block!important;width:7.8in;margin:0 auto}
          #kit-print svg{display:block;width:100%;height:auto}
        }
      </style>`;

main();
