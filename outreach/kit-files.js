/* Kit files: what a restaurant's kit email carries as attachments
 * (outreach/PIPELINE.md, "Restaurant kits"). Local only: none of it is on the site.
 *
 *   node outreach/kit-files.js <campus>/<place> [...]      (after a local build)
 *
 * For each kit, in outreach/kit-files/<campus>/<place>/ (gitignored):
 *   <place>-savor-scout-badge.png   the website badge
 *   <place>-savor-scout-post.jpg    the social image for a post, 1080 x 1350
 *   <place>-savor-scout-story.jpg   the same for a story, 1080 x 1920
 * and prints each file's size and its Gmail attachment reference,
 * sha256:<hash>:<absolute path>, ready for the send.
 *
 * The images are drawn by scripts/kit/kit.js, the code that drew the old kit
 * pages, from the same sentences (kitText). This script builds that page in a
 * temporary folder, serves it on localhost with the local build (for the
 * site's shell, fonts and logo), and saves what headless Chromium draws. Every
 * request off this machine except the fonts is blocked, so a render never
 * counts as a visit in analytics.
 */
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http"), crypto = require("crypto");
const REPO = path.join(__dirname, "..");
const { BUILD, ORIGIN, render, shellOrDie, dataMonth, isParked } = require("../scripts/lib/page");
const { CAMPUSES } = require("../scripts/lib/campuses");
const { campusNames, kitText, kitFiles } = require("./kits");

const WHO = "kit-files";
const KITS = JSON.parse(fs.readFileSync(path.join(REPO, "scripts/data/kits.json"), "utf8"));
const ART = JSON.parse(fs.readFileSync(path.join(REPO, "scripts/data/campus-art.json"), "utf8")).pages;
const BY = new Map(CAMPUSES.map((c) => [c.s, c]));
const MONTH = dataMonth(KITS.source);
const OUT = path.join(__dirname, "kit-files");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css",
  ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
const die = (m) => { console.error(`${WHO}: ${m}`); process.exit(1); };

/* the kit page, as it was on the site, with this campus's kits */
function buildPage(tmp, ids) {
  const shell = shellOrDie(WHO);
  const byCampus = {};
  for (const id of ids) {
    const k = KITS.kits[id], c = k && BY.get(k.c);
    if (!c) die(`no kit ${id}`);
    if (isParked(k.u)) die(`${id}: its page ${k.u} is parked`);
    const f = path.join(BUILD, `${k.u}.html`);
    const page = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
    const h1 = (page.match(/<h1>([^<]+)<\/h1>/) || [])[1];
    if (!h1) die(`${id}: its page ${k.u} isn't built (run npm run build first)`);
    const w = kitText(k, c, BY, MONTH);
    w.ut = h1.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    (byCampus[k.c] = byCampus[k.c] || {})[id.split("/")[1]] = {
      n: k.n, addr: [k.st, k.town].filter(Boolean).join(", "), f: k.f, mi: k.mi, u: k.u, x: k.x, y: k.y,
      camp: `${k.c}.${id.split("/")[1]}`, ...w,
    };
  }
  fs.mkdirSync(path.join(tmp, "d"), { recursive: true });
  for (const [s, kits] of Object.entries(byCampus)) {
    const c = BY.get(s), { full, short } = campusNames(c);
    fs.writeFileSync(path.join(tmp, "d", `${s}.json`), JSON.stringify({ campus: { s, full, short, city: `${c.c}, ${c.r}`, pts: ART[s] || [] }, kits }));
  }
  const title = "Your Free Savor Scout Kit";
  const desc = "A free website badge and social media image for a restaurant on Savor Scout's food map.";
  const body = `      <h1 id="kit-h1">Your Savor Scout kit</h1>
      <p class="lede" id="kit-lede">Loading your kit&hellip;</p>
      <noscript><p>This page draws your badge and images in the browser, so it needs JavaScript.</p></noscript>
${STYLE}
      <section id="kit-badge" class="kit-sec" hidden>
        <h2>1. Something to share on your website: a badge</h2>
        <div class="kit-preview" id="badge-preview"></div>
        <p>Paste this code where your website lets you add HTML (WordPress: a Custom HTML block; Squarespace: a Code block):</p>
        <textarea id="badge-code" class="kit-code" readonly rows="5" aria-label="Badge code"></textarea>
        <p class="kit-actions"><button type="button" class="kit-btn" id="badge-copy">Copy the code</button>
          <button type="button" class="kit-btn kit-btn--quiet" id="badge-png">Download the badge image</button></p>
        <p class="kit-small">On Wix, Square or GoDaddy, or anywhere you can't paste code: download the badge image, add it to your page, and link it to <a id="badge-link" href="/"></a>. If it asks for a description (alt text), use &ldquo;<span id="badge-alt"></span>&rdquo;.</p>
      </section>
      <section id="kit-social" class="kit-sec" hidden>
        <h2>2. Something to share on social media</h2>
        <p>One image, in two sizes: a post for your feed, and a story.</p>
        <div class="kit-shots">
          <figure><canvas id="post" width="1080" height="1350" aria-label="Instagram post"></canvas>
            <figcaption><button type="button" class="kit-btn" data-dl="post">Download the post</button></figcaption></figure>
          <figure><canvas id="story" width="1080" height="1920" aria-label="Instagram story"></canvas>
            <figcaption><button type="button" class="kit-btn" data-dl="story">Download the story</button></figcaption></figure>
        </div>
        <h3>Captions you can use</h3>
        <ul id="captions" class="kit-caps"></ul>
      </section>
      <section id="kit-about" class="kit-sec" hidden>
        <h2>Where this comes from</h2>
        <p id="kit-source"></p>
      </section>
      <script src="/kit/kit.js" defer></script>`;
  const html = render(shell, { title: `${title} | Savor Scout`, desc, url: `${ORIGIN}/kit/`, body, ld: "", who: WHO });
  fs.writeFileSync(path.join(tmp, "index.html"), html);
}

async function main() {
  const ids = process.argv.slice(2);
  if (!ids.length) die("usage: node outreach/kit-files.js <campus>/<place> [...]");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ss-kit-"));
  buildPage(tmp, ids);
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split("?")[0]);
    let f;
    if (/^\/kit\/[a-z0-9-]+\/[a-z0-9-]+\/?$/.test(u)) f = path.join(tmp, "index.html");
    else if (u === "/kit/kit.js") f = path.join(REPO, "scripts/kit/kit.js");
    else if (u.startsWith("/kit/d/")) f = path.join(tmp, "d", path.basename(u));
    else f = path.join(BUILD, path.normalize(u));
    if (!f.startsWith(BUILD) && !f.startsWith(tmp) && f !== path.join(REPO, "scripts/kit/kit.js")) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(buf);
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const port = server.address().port;
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.route((url) => !/^http:\/\/127\.0\.0\.1:/.test(url.href) && !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url.href), (r) => r.abort());
  const pg = await ctx.newPage();
  let bad = 0;
  for (const id of ids) {
    await pg.goto(`http://127.0.0.1:${port}/kit/${id}`, { waitUntil: "networkidle" });
    await pg.waitForFunction(() => { const b = document.getElementById("badge-png"); return b && b.onclick; }, null, { timeout: 30000 });
    const dir = path.join(OUT, id);
    fs.mkdirSync(dir, { recursive: true });
    const [badge, post, story] = kitFiles(id).map((n) => path.join(dir, n));
    const [dl] = await Promise.all([pg.waitForEvent("download"), pg.click("#badge-png")]);
    await dl.saveAs(badge);
    const drawn = {};
    for (const [cv, f] of [["post", post], ["story", story]]) {
      const r = await pg.evaluate((cid) => {
        const c = document.getElementById(cid), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let lit = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 120) lit++;
        return { w: c.width, h: c.height, lit, url: c.toDataURL("image/jpeg", 0.92) };
      }, cv);
      fs.writeFileSync(f, Buffer.from(r.url.split(",")[1], "base64"));
      drawn[cv] = r;
    }
    /* what goes out must be what we meant: the right sizes, actually drawn, not too big to send */
    const problems = [];
    if (drawn.post.w !== 1080 || drawn.post.h !== 1350) problems.push(`post is ${drawn.post.w}x${drawn.post.h}`);
    if (drawn.story.w !== 1080 || drawn.story.h !== 1920) problems.push(`story is ${drawn.story.w}x${drawn.story.h}`);
    for (const cv of ["post", "story"]) if (drawn[cv].lit < 50) problems.push(`${cv} looks blank`);
    const files = [badge, post, story].map((f) => ({ f, buf: fs.readFileSync(f) }));
    if (files[0].buf.slice(1, 4).toString() !== "PNG") problems.push("badge isn't a PNG");
    for (const x of files.slice(1)) if (x.buf[0] !== 0xff || x.buf[1] !== 0xd8) problems.push(`${path.basename(x.f)} isn't a JPEG`);
    const total = files.reduce((t, x) => t + x.buf.length, 0);
    if (total > 3 * 1024 * 1024) problems.push(`${Math.round(total / 1024)} KB in all, over 3 MB`);
    if (problems.length) bad++;
    console.log(`${id}: ${problems.length ? "PROBLEM " + problems.join("; ") : "ok"}, ${Math.round(total / 1024)} KB`);
    for (const x of files) console.log(`  ${path.basename(x.f)}  ${Math.round(x.buf.length / 1024)} KB  sha256:${crypto.createHash("sha256").update(x.buf).digest("hex")}:${x.f}`);
  }
  await browser.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  if (bad) die(`${bad} kit(s) with problems: don't send those`);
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
        @media (max-width:640px){.kit-shots{grid-template-columns:1fr}}
      </style>`;

main().catch((e) => die(e.stack || String(e)));
