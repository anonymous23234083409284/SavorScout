/* Shows the pages written by hand (data/page-copy.json) as they will look, on this computer only.
 *
 *     node scripts/preview-copy.js            serves them at http://localhost:4179 once they are written, in about a minute
 *     node scripts/preview-copy.js --serve    serves what the last run wrote
 *
 * The pages are written with the switch on (SS_COPY, see lib/copy.js) into a folder of their own that git ignores, so the site's
 * build in build/ and the site itself stay as they are. Everything else comes from build/, and /today/<page> is that page as
 * the last build of the site has it, for comparing. Needs a build of the site in build/ (npm run build).
 */
const fs = require("fs"), path = require("path"), http = require("http");
const { spawn } = require("child_process");
const ROOT = path.join(__dirname, ".."), SITE = path.join(ROOT, "build"), OUT = path.join(__dirname, "places", "wip", "copy-preview"), PORT = 4179;
const COPY = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "page-copy.json"), "utf8")), PAGES = Object.keys(COPY.pages);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".csv": "text/csv", ".woff2": "font/woff2" };

const run = (script) => new Promise((done, fail) => {
  const p = spawn(process.execPath, [path.join(__dirname, script)], { env: { ...process.env, SS_COPY: "1", SS_BUILD: OUT } });
  let said = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (said += d));
  p.on("close", (code) => { said.split("\n").filter((l) => l.startsWith("page-copy:")).forEach((l) => console.log(l)); if (code) fail(new Error(`${script} stopped:\n${said}`)); else done(); });
});
async function build() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(path.join(SITE, "index.html"), path.join(OUT, "index.html"));
  console.log(`Writing the pages with the ${PAGES.length} hand-written ones switched on...`);
  await Promise.all([run("make-near-pages.js"), run("make-campus-pages.js")]);
}

const read = (dir, p) => { const f = path.join(dir, p); return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
const heading = (dir, p) => { const f = read(dir, `${p}.html`), m = f && /<h1>([\s\S]*?)<\/h1>/.exec(fs.readFileSync(f, "utf8")); return m ? m[1].replace(/<[^>]+>/g, "") : p; };
const changed = (p) => { const a = read(OUT, `${p}.html`), b = read(SITE, `${p}.html`); return !a || !b || fs.readFileSync(a, "utf8") !== fs.readFileSync(b, "utf8"); };
/* The list of them all: each page as written, and as it is today. */
let ready = false;
const start = () => !ready ? `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="4"><body style="background:#0e0b16;color:#f4efe8;font:18px system-ui;padding:40px">Writing the ${PAGES.length} pages. This takes about a minute.` : `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${PAGES.length} page drafts</title>
<style>body{margin:0;background:#0e0b16;color:#f4efe8;font:16px/1.5 "Space Grotesk",system-ui,sans-serif}main{max-width:860px;margin:0 auto;padding:36px 20px 80px}h1{font-size:28px;margin:0 0 6px}h2{font-size:18px;margin:34px 0 4px}p{color:#bdb4c9;margin:0 0 6px}
ol{list-style:none;margin:0;padding:0}li{display:flex;gap:16px;align-items:baseline;justify-content:space-between;padding:12px 0;border-top:1px solid #2b2438}a{color:#ff9a52;text-decoration:none}a:hover{text-decoration:underline}li a:last-child{color:#bdb4c9;font-size:14px;white-space:nowrap}</style>
<main><h1>${PAGES.length} page drafts</h1><p>On this computer only. Nothing here is on the site.</p>
${[["Arenas, airports, malls, hospitals and zoos", "near/"], ["Colleges", "campus/"]].map(([h, k]) => `<h2>${h}</h2><ol>${PAGES.filter((p) => p.startsWith(k)).sort().map((p) => `<li><a href="/${p}">${heading(OUT, p)}${changed(p) ? "" : " (ordinary words kept)"}</a><a href="/today/${p}">as it is today</a></li>`).join("")}</ol>`).join("\n")}</main></html>`;

function serve() {
  http.createServer((req, res) => {
    const u = new URL(req.url, "http://localhost"), p = decodeURIComponent(u.pathname).replace(/^\/+|\/+$/g, "");
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    if (!p && !u.search) return send(200, TYPES[".html"], start());
    const today = p.startsWith("today/"), want = today ? p.slice(6) : p;
    const f = (!today && PAGES.includes(want) && read(OUT, `${want}.html`)) || read(SITE, want || "index.html") || read(SITE, `${want}.html`) || read(SITE, path.join(want, "index.html"));
    return f ? send(200, TYPES[path.extname(f)] || "application/octet-stream", fs.readFileSync(f)) : send(404, TYPES[".html"], fs.readFileSync(path.join(SITE, "404.html")));
  }).listen(PORT, "127.0.0.1", () => console.log(`Ready: http://localhost:${PORT}`));
}

module.exports = { OUT, SITE, PAGES };
if (require.main === module) {
  serve();
  (process.argv.includes("--serve") ? Promise.resolve() : build()).then(() => { ready = true; console.log("The pages are written."); }).catch((e) => { console.error(e.message); process.exit(1); });
}
