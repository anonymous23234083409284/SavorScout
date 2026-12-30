/* Shared page rendering for every static generator under scripts/.
 *
 * WHY THE CONTENT IS NO LONGER INSIDE <noscript>
 *
 * The city and type generators both wrote their copy into the page's <noscript>
 * block. That put the entire indexable body of a thousand pages into the one
 * container a crawler that runs JavaScript does not display — and Google runs
 * JavaScript. What its renderer sees on /eat/hempstead-ny is whatever React
 * mounts into #root, which is the same application shell it sees on every other
 * page on the domain. A thousand pages that differ only in a <title> and a
 * <noscript> is a very good description of a thousand pages that will not rank.
 *
 * So `render` emits the copy into a real, visible <main>. The crawler sees it
 * because it is in the DOM; the reader sees it because it is the first thing
 * on the screen. Since October 2026 the page also carries the app's header,
 * its search bar and a footer, and no longer mounts the app beneath the copy:
 * see the note in render().
 *
 * SITEMAP MANIFESTS
 * Generators used to write sitemap.xml and then append to each other's output,
 * which only worked while they ran in a known order and silently lost URLs when
 * they did not. Each one now drops a manifest into build/.sitemap and
 * make-sitemap.js assembles the file once, last, from whatever it finds.
 */
const fs = require("fs");
const path = require("path");

/* SS_BUILD: another folder to write to, for looking at pages without touching the site's own build (scripts/preview-copy.js). */
const BUILD = process.env.SS_BUILD ? path.resolve(process.env.SS_BUILD) : path.join(__dirname, "..", "..", "build");
const ORIGIN = "https://www.savorscout.net";
const MANIFEST_DIR = path.join(BUILD, ".sitemap");

/* Pages kept out of Google: the ones Search Console listed as not indexed on
   Dec 19, 2026 (data/noindex.json says why). Each still builds and stays in
   the site's links; render() gives it a noindex, follow robots tag and
   make-sitemap.js leaves it out of the sitemaps. */
const NOINDEX = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "noindex.json"), "utf8")).pages);
const isNoindexed = (url) => NOINDEX.has(String(url).replace(ORIGIN, "").replace(/\/$/, "") || "/");

/* Pages taken off the site but kept (data/parked.json says why and how to
   bring one back). The generators may still build them; make-park.js runs
   last, deletes them from the build and takes every link to them out of the
   rest of the site. Code that lists pages should ask isParked() first, so a
   list never offers a page that is not there. Pages that are finished but not
   released yet (held.pages in the same file) are treated the same way. */
/* A merged page (data/merged.json) is treated the same way, with one difference: its address redirects to the page that
   took it in, rather than to the 404 page. */
const MERGED = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "merged.json"), "utf8"));
const OFF = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "parked.json"), "utf8"));
const PARKED = new Set([...OFF.pages, ...((OFF.held && OFF.held.pages) || []), ...Object.keys(MERGED.pages)]);
const pathOf = (href) => {
  const p = String(href).replace(ORIGIN, "").split(/[?#]/)[0];
  return p === "/" ? p : p.replace(/\/$/, "");
};
const isParked = (href) => PARKED.has(pathOf(href));
/* Where a state's campuses are listed: its own page, or its part of the campus
   index while that page is off the site. */
const campusList = (r) => (isParked(`/campus/${r.toLowerCase()}`) ? `/campus/#${r.toLowerCase()}` : `/campus/${r.toLowerCase()}`);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const slugify = (s) => String(s).toLowerCase().replace(/&/g, " and ")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* Styles for generated pages. Kept here rather than in App.css because these
   pages no longer load the app's stylesheet or bundle (see render), and a
   generator that carries its own presentation cannot be broken by a change to
   the application. The tokens are the app's own (src/App.css :root), so a
   guide page and the app read as one product. */
const STYLE = `
<style>
  :root{--void:#07050b;--raised:#13101c;--card:#1a1626;--ember:#ff5f1f;--saffron:#ffc857;--magenta:#ff2e88;
    --ink:#fdf8f2;--text:#e8e3dc;--soft:#b9aec4;--mid:#8d84a0;--line:rgba(253,248,242,.08);
    --line-warm:rgba(255,200,87,.22);--link:#ff9e1f;--hot:linear-gradient(110deg,#ffc857,#ff5f1f 60%,#ff2e88)}
  *{box-sizing:border-box}
  html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
  body{margin:0;background:var(--void);color:var(--text);font-family:'Space Grotesk',system-ui,-apple-system,sans-serif;
    -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
  /* The app's three heat blooms, still rather than drifting: atmosphere, not an element. */
  body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;
    background:radial-gradient(44vw 44vw at 4% -8%,rgba(255,95,31,.14),transparent 70%),
      radial-gradient(40vw 40vw at 102% 6%,rgba(255,46,136,.08),transparent 70%),
      radial-gradient(56vw 44vw at 40% 112%,rgba(124,45,107,.14),transparent 70%)}
  .ss-skip{position:absolute;left:-9999px;top:8px}
  .ss-skip:focus{left:16px;z-index:100;background:var(--card);color:var(--ink);padding:8px 14px;border-radius:8px}

  /* ---- header: the app's top bar ---- */
  .ss-top{position:sticky;top:0;z-index:50;background:rgba(7,5,11,.8);border-bottom:1px solid var(--line);
    backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4)}
  .ss-top__in{max-width:1120px;margin:0 auto;padding:12px 24px;display:flex;align-items:center;gap:20px}
  .ss-logo{display:flex;align-items:center;gap:10px;flex-shrink:0;color:var(--ink);text-decoration:none;
    font-weight:700;font-size:18px;letter-spacing:-.02em}
  .ss-logo__mark{display:grid;place-items:center;width:38px;height:38px;border-radius:10px;overflow:hidden;
    background:linear-gradient(140deg,#e04a16,#990d2b);box-shadow:0 0 22px rgba(255,95,31,.38)}
  /* A fixed height, not a percentage: in a grid cell a percentage resolves
     against the image's own 128px and the flame overflows the tile (the same
     trap App.css documents for .logo-flame). */
  .ss-logo__mark img{display:block;height:31px;width:auto;max-width:100%;transform:translateY(1px);
    filter:drop-shadow(0 1px 3px rgba(48,3,14,.55))}
  .ss-nav{display:flex;gap:2px;padding:3px;margin:0 auto;border-radius:999px;background:rgba(255,255,255,.04);border:1px solid var(--line)}
  .ss-nav a{padding:7px 15px;border-radius:999px;color:var(--soft);font-size:13.5px;font-weight:500;text-decoration:none;white-space:nowrap}
  .ss-nav a:hover{color:var(--ink)}
  .ss-nav a[aria-current]{color:var(--void);font-weight:600;background:linear-gradient(120deg,var(--saffron),var(--ember));
    box-shadow:0 2px 14px rgba(255,95,31,.35)}
  .ss-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;flex-shrink:0;border:0;border-radius:999px;
    cursor:pointer;font:inherit;font-weight:700;color:var(--void);text-decoration:none;background:var(--hot);
    box-shadow:0 6px 24px rgba(255,95,31,.32)}
  .ss-btn:hover{filter:brightness(1.06)}
  .ss-top .ss-btn{padding:9px 18px;font-size:14px}

  /* ---- page: article column, and a side column on wide screens ---- */
  .ss-layout{max-width:1120px;margin:0 auto;padding:40px 24px 64px;display:grid;
    grid-template-columns:minmax(0,1fr) 268px;gap:48px;align-items:start}
  .ss-layout--single{grid-template-columns:minmax(0,780px);justify-content:center}
  .ss-static{min-width:0;font-size:17px;line-height:1.65}
  .ss-aside{position:sticky;top:92px;display:flex;flex-direction:column;gap:14px}

  .ss-static p{margin:0 0 16px}
  .ss-static a{color:var(--link);text-decoration:none;border-bottom:1px solid rgba(255,158,31,.32)}
  .ss-static a:hover{border-bottom-color:var(--link)}
  .ss-static strong{color:var(--ink);font-weight:600}
  .ss-static h1{font-size:clamp(30px,4.8vw,46px);line-height:1.06;letter-spacing:-.035em;color:var(--ink);margin:0 0 14px;font-weight:700}
  .ss-static h2{font-size:clamp(21px,2.8vw,25px);line-height:1.25;letter-spacing:-.02em;color:var(--ink);margin:0 0 14px;font-weight:700}
  .ss-static h3{font-size:17px;margin:22px 0 8px;color:var(--ink)}
  .ss-static h3 .band{font-size:14px;font-weight:400;color:var(--mid)}
  .ss-static ul,.ss-static ol{margin:0 0 18px;padding-left:20px}
  .ss-static li{margin:0 0 9px}
  .ss-static li::marker{color:var(--ember)}

  /* ---- hero ---- */
  .ss-hero{margin:0 0 26px}
  .ss-static .crumb{font-size:13.5px;line-height:1.5;color:var(--mid);margin:0 0 20px}
  .ss-static .crumb a{color:var(--mid);border:0}
  .ss-static .crumb a:hover{color:var(--ink)}
  .ss-kicker{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11.5px;letter-spacing:.18em;text-transform:uppercase;
    color:var(--saffron);margin:0 0 12px}
  .ss-kicker .nw{white-space:nowrap}
  .ss-static .ss-sub{font-size:clamp(17px,2.2vw,19px);line-height:1.55;color:var(--soft);margin:0 0 22px;max-width:62ch}
  .ss-static .lede{font-size:clamp(18px,2.4vw,20px);line-height:1.55;color:var(--ink);margin-bottom:22px}

  /* ---- the search box: the app's search bar, on the page ---- */
  .ss-find{margin:6px 0 22px;padding:14px;border-radius:22px;border:1px solid var(--line-warm);
    background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.025));box-shadow:0 18px 50px rgba(0,0,0,.35)}
  .ss-find__row{display:flex;gap:10px}
  .ss-find__q{flex:1;min-width:0;padding:15px 20px;border-radius:999px;border:1px solid var(--line);
    background:rgba(7,5,11,.6);color:var(--ink);font:inherit;font-size:16px;outline:none;-webkit-appearance:none;appearance:none}
  .ss-find__q::placeholder{color:#6d6480}
  .ss-find__q:focus{border-color:var(--saffron);box-shadow:0 0 0 4px rgba(255,200,87,.12)}
  .ss-find .ss-btn{padding:0 26px;font-size:15px}
  .ss-static .ss-find__meta{margin:10px 8px 2px;font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:12px;line-height:1.5;color:var(--mid)}
  .ss-find__meta b{color:var(--text);font-weight:500}
  .ss-after{margin:0 0 26px}
  .ss-static .ss-after__h{margin:0 0 10px;font-size:16px;color:var(--text)}

  /* ---- sections ---- */
  .ss-sec{margin:0 0 18px;padding:26px 28px 10px;border-radius:22px;background:rgba(19,16,28,.72);
    border:1px solid var(--line);scroll-margin-top:96px}

  /* ---- on this page ---- */
  .ss-toc__h{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11px;letter-spacing:.16em;text-transform:uppercase;
    color:var(--mid);margin:0 0 10px}
  .ss-toc ol{list-style:none;margin:0;padding:0}
  .ss-toc li{margin:0}
  .ss-toc a{text-decoration:none;border:0}
  .ss-toc--side{padding:18px 18px 12px;border-radius:16px;background:rgba(255,255,255,.025);border:1px solid var(--line);
    max-height:calc(100vh - 260px);overflow:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.2) transparent}
  .ss-toc--side a{display:block;padding:6px 10px;margin:0 -10px;border-radius:8px;color:var(--soft);font-size:14px;line-height:1.35}
  .ss-toc--side a:hover{background:rgba(255,255,255,.05);color:var(--ink)}
  .ss-toc--inline{display:none}
  .ss-card{padding:20px;border-radius:16px;border:1px solid var(--line-warm);
    background:linear-gradient(160deg,rgba(255,95,31,.14),rgba(255,46,136,.05))}
  .ss-card p{margin:0 0 14px;font-size:15px;line-height:1.5;color:var(--text)}
  .ss-card .ss-btn{width:100%;padding:11px 16px;font-size:14px}

  /* ---- content pieces ---- */
  .ss-static .cta{display:inline-flex;align-items:center;gap:8px;margin:6px 0;padding:13px 24px;border-radius:999px;border:0;
    background:var(--hot);color:var(--void);font-weight:700;box-shadow:0 6px 24px rgba(255,95,31,.3)}
  .ss-static .cta:hover{filter:brightness(1.06)}
  .ss-static .embed-cta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:14.5px;color:var(--soft);margin:4px 0 16px}
  .ss-static .embed-cta a{display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:999px;border:1px solid var(--line-warm);
    background:rgba(255,158,31,.08);color:#ffd9a8;font-weight:600}
  .ss-static .embed-cta a::before{content:"</>";font:600 12px 'IBM Plex Mono',ui-monospace,monospace;color:var(--saffron)}
  .ss-static .embed-cta a:hover{background:rgba(255,158,31,.16);border-color:var(--link)}
  .ss-static .note{font-size:14.5px;line-height:1.55;color:var(--soft);background:rgba(255,255,255,.03);border:1px solid var(--line);
    border-radius:12px;padding:12px 16px;margin:16px 0}
  .ss-static .qa{font-size:18px;line-height:1.55;color:var(--ink);background:rgba(255,158,31,.07);
    border-left:3px solid var(--link);padding:14px 18px;border-radius:0 12px 12px 0;margin:0 0 18px}
  .ss-static .pills{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px}
  .ss-static .pills-label{font-size:14.5px;color:var(--soft);margin:6px 0 10px}
  .ss-static a.pill,.ss-static .pill{display:inline-flex;align-items:center;gap:6px;padding:6px 13px;border-radius:999px;
    border:1px solid rgba(255,158,31,.3);background:rgba(255,158,31,.08);color:#ffd9a8;font-size:14.5px;line-height:1.3}
  .ss-static a.pill:hover{background:rgba(255,158,31,.18);border-color:var(--link)}
  .ss-static .pill--plain{border-color:rgba(232,227,220,.16);background:transparent;color:var(--soft)}
  .ss-static .pill.pill--sm,.ss-static a.pill.pill--sm{padding:1px 9px;font-size:12.5px;vertical-align:2px}
  .ss-static .pill .ct{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11.5px;opacity:.7}
  .ss-static .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:4px 0 18px}
  .ss-static .stat{border:1px solid var(--line);border-radius:14px;padding:14px 14px 12px;background:rgba(255,255,255,.03)}
  .ss-static .stat b{display:block;font-size:clamp(24px,4.4vw,32px);line-height:1.05;color:var(--ink);letter-spacing:-.02em;
    font-variant-numeric:tabular-nums}
  .ss-static .stat span{display:block;font-size:13px;line-height:1.35;color:var(--mid);margin-top:5px}
  .ss-static .map{margin:4px 0 18px}
  .ss-static .map svg{display:block;width:100%;max-width:420px;height:auto;margin:0 auto;border-radius:18px;
    border:1px solid var(--line);background:radial-gradient(circle at 50% 50%,rgba(255,95,31,.07),rgba(255,255,255,.015) 72%)}
  .map .rg{fill:none;stroke:rgba(253,248,242,.14);stroke-dasharray:2 3}
  .map .rl{fill:var(--mid);font:500 7.5px 'IBM Plex Mono',ui-monospace,monospace;text-anchor:middle}
  .map .d1,.map .d2,.map .d3{fill:none;stroke-linecap:round;stroke-width:5.2}
  .map .d1{stroke:#ffc857}.map .d2{stroke:#ff5f1f}.map .d3{stroke:#ff2e88;opacity:.75}
  .map .ctr{fill:var(--ink)}
  .map .cl{fill:var(--ink);font:600 8.5px 'Space Grotesk',system-ui,sans-serif;text-anchor:middle;paint-order:stroke;stroke:#07050b;stroke-width:3px}
  .map .st{fill:var(--ink);font:600 9px 'Space Grotesk',system-ui,sans-serif;text-anchor:middle;paint-order:stroke;stroke:#07050b;stroke-width:3.2px}
  .map .nn{fill:var(--soft);font:600 8px 'IBM Plex Mono',ui-monospace,monospace}
  .ss-static .map figcaption{text-align:center;font-size:13.5px;line-height:1.7;color:var(--soft);margin-top:8px}
  .ss-static .map .k{display:inline-block;width:9px;height:9px;border-radius:50%;margin:0 5px 0 10px;vertical-align:baseline}
  .ss-static .map .k1{background:#ffc857}.ss-static .map .k2{background:#ff5f1f}.ss-static .map .k3{background:#ff2e88}
  /* The city map: one square per block, brighter where there are more places. One hue, dark to light, each step
     checked against the section surface (#13101c). */
  .ss-static .gm svg{max-width:440px;background:rgba(255,255,255,.012)}
  .gm .g1,.gm .q1{fill:#84441a;background:#84441a}.gm .g2,.gm .q2{fill:#b65c1c;background:#b65c1c}
  .gm .g3,.gm .q3{fill:#ea8530;background:#ea8530}.gm .g4,.gm .q4{fill:#ffc587;background:#ffc587}
  .gm .gn{fill:#07050b;stroke:var(--ink);stroke-width:2}
  .gm .gt{fill:var(--ink);font:700 16px 'Space Grotesk',system-ui,sans-serif;text-anchor:middle}
  .gm .gc{fill:var(--ink);stroke:#07050b;stroke-width:1.5}
  .gm .gb{stroke:var(--soft);stroke-width:2;fill:none}
  .gm .gl{fill:var(--soft);font:500 13px 'IBM Plex Mono',ui-monospace,monospace;text-anchor:end}
  .gm .gl--n{text-anchor:start}
  .ss-static .gm .q{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 5px 0 12px;vertical-align:-1px}
  .ss-static .spots{list-style:none;padding:0;margin:0 0 14px}
  .ss-static .spots li{margin:0;padding:12px 0;border-bottom:1px solid var(--line)}
  .ss-static .spots li:first-child{padding-top:2px}
  .ss-static .spots li:last-child{border-bottom:0}
  .ss-static .spots a{border:0}
  .ss-static .spots strong{color:var(--link)}
  .ss-static .spots .addr{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:13px;color:var(--mid)}
  .ss-static .vf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:0 0 20px}
  .ss-static .vf-box{border:1px solid var(--line);border-radius:12px;padding:14px 16px 4px;background:rgba(255,255,255,.02)}
  .ss-static .vf-box h3{margin-top:0}
  .ss-static .vf-time{list-style:none;padding:0;margin:0 0 20px 6px;border-left:2px solid var(--line-warm)}
  .ss-static .vf-time>li{position:relative;padding:0 0 6px 20px}
  .ss-static .vf-time>li::before{content:"";position:absolute;left:-7px;top:10px;width:12px;height:12px;border-radius:50%;background:var(--saffron)}
  .ss-static .faq{margin:0 0 16px}
  .ss-static .faq dt{font-weight:600;color:var(--ink);margin:0;padding:14px 0 4px;border-top:1px solid var(--line)}
  .ss-static .faq dt:first-child{border-top:0;padding-top:0}
  .ss-static .faq dd{margin:0 0 12px;color:var(--text)}
  .ss-static .faq h3{margin:0;padding:14px 0 6px;border-top:1px solid var(--line);font-size:17px;line-height:1.4}
  .ss-static .faq h3:first-child{border-top:0;padding-top:0}
  .ss-static .faq h3+p{margin:0 0 12px}
  .ss-static .tbl{width:100%;border-collapse:collapse;margin:0 0 18px;font-size:15.5px;line-height:1.5}
  .ss-static .tbl th,.ss-static .tbl td{text-align:left;vertical-align:top;padding:10px 14px 10px 0;border-bottom:1px solid var(--line)}
  .ss-static .tbl thead th{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11.5px;letter-spacing:.12em;
    text-transform:uppercase;color:var(--mid);font-weight:500;padding-top:0}
  .ss-static .tbl tbody th{color:var(--ink);font-weight:600;white-space:nowrap}
  .ss-static .tbl td:last-child{color:var(--soft);padding-right:0}
  .ss-static .tbl tbody tr:last-child>*{border-bottom:0}
  /* A ranking: one bar per school, from a single baseline, the count at its tip
     in text colour. #e0701a is checked against the section surface (#13101c):
     inside the dark lightness band, contrast above 3:1. */
  .ss-static .rank-tbl{width:100%;border-collapse:collapse;margin:4px 0 16px;font-size:15.5px;line-height:1.35}
  .ss-static .rank-tbl th,.ss-static .rank-tbl td{text-align:left;vertical-align:middle;padding:9px 10px 9px 0;border-bottom:1px solid var(--line)}
  .ss-static .rank-tbl thead th{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11px;letter-spacing:.12em;
    text-transform:uppercase;color:var(--mid);font-weight:500;padding-top:0;vertical-align:bottom}
  .ss-static .rank-tbl .rk{width:2.8em;color:var(--mid);font-variant-numeric:tabular-nums;white-space:nowrap}
  .ss-static .rank-tbl .sch a{color:var(--ink);font-weight:600;border:0}
  .ss-static .rank-tbl .sch a:hover{color:var(--link)}
  .ss-static .rank-tbl .sch small{display:block;font-size:13px;font-weight:400;color:var(--mid);margin-top:2px}
  .ss-static .rank-tbl .ct{width:48%;padding-right:0}
  .ss-static .rank-tbl .bar{display:flex;align-items:center;gap:8px}
  .ss-static .rank-tbl .bar i{display:block;flex:none;height:10px;min-width:2px;background:#e0701a;border-radius:0 4px 4px 0}
  .ss-static .rank-tbl .bar b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
  .ss-static .rank-tbl tbody tr:last-child>*{border-bottom:0}
  /* A few blocks drawn from the street map (lib/rank-city.js). One accent and one gray: the dots the page is about, and
     the rest. Each dot has a ring in the surface color, so two next door to each other still read as two. */
  .bm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:26px 22px;margin:14px 0 18px}
  .ss-static .bm{margin:0;min-width:0}
  .ss-static .bm h3{margin:0 0 8px;font-size:17px;line-height:1.35}
  .bm svg{display:block;width:100%;height:auto;border-radius:14px;border:1px solid var(--line);background:#0d0a14}
  .bm .r1,.bm .r2{fill:none;stroke-linecap:round;stroke-linejoin:round}
  .bm .r1{stroke:#3b3350;stroke-width:4}.bm .r2{stroke:#262036;stroke-width:2}
  .bm .ring{fill:none;stroke:rgba(253,248,242,.2);stroke-dasharray:3 5}
  .bm .c,.bm .u,.bm .o,.bm .k{fill:none;stroke-linecap:round}
  .bm .u,.bm .k{stroke:#0d0a14;stroke-width:10.5}.bm .c{stroke:#7d7590;stroke-width:7}.bm .o{stroke:#e0701a;stroke-width:8}
  .bm .n{fill:var(--ink);font:600 13px 'Space Grotesk',system-ui,sans-serif;text-anchor:middle;paint-order:stroke;stroke:#0d0a14;stroke-width:4px;stroke-linejoin:round}
  .ss-static .bm figcaption{font-size:14.5px;line-height:1.55;color:var(--soft);margin:9px 0 2px}
  .ss-static .bm .spots li{padding:8px 0;font-size:14.5px}
  .ss-static .bm-key{font-size:14px;color:var(--soft);margin:0}
  .bk{display:inline-block;width:10px;height:10px;border-radius:50%;margin:0 7px 0 0;vertical-align:-.5px}
  .bk+.bk,.bm-key .bk:not(:first-child){margin-left:14px}
  .bk--o{background:#e0701a}.bk--c{background:#7d7590}.bk--r{background:none;border:1px dashed rgba(253,248,242,.5)}
  .ss-static .ranks{list-style:none;padding-left:0}
  .ss-static .ranks li{margin:0 0 8px;display:grid;grid-template-columns:58px 1fr;column-gap:8px}
  .ss-static .ranks b{color:var(--link);font-variant-numeric:tabular-nums}
  .ss-static .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;list-style:none;padding:0;margin:0 0 20px}
  .ss-static .card{margin:0;border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:rgba(255,255,255,.03)}
  .ss-static .card a{border:0;font-weight:600;color:var(--ink)}
  .ss-static .card a:hover{color:var(--link)}
  .ss-static .card .ss-pre{display:block;font-size:12.5px;font-weight:500;line-height:1.35;color:var(--mid)}
  .ss-static .card .meta{display:block;font-size:13.5px;color:var(--mid);margin-top:2px}
  .ss-static .cols{columns:2;column-gap:26px}
  .ss-static .cols li{break-inside:avoid}
  .ss-share{position:relative;margin:6px 0 22px;padding:18px 18px 16px;border-radius:20px;background:
    radial-gradient(120% 140% at 0% 0%,rgba(255,200,87,.16),transparent 55%),radial-gradient(120% 140% at 100% 100%,rgba(255,46,136,.16),transparent 55%),var(--card);
    box-shadow:0 0 0 1px rgba(255,158,31,.35),0 10px 40px -12px rgba(255,95,31,.45);isolation:isolate}
  .ss-share::before{content:"";position:absolute;inset:-1px;border-radius:21px;padding:1.5px;background:var(--hot);z-index:-1;
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;opacity:.9}
  .ss-share__top{display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-content:space-between}
  .ss-share__h{margin:0;font-size:18px;font-weight:700;color:var(--ink);line-height:1.25}
  .ss-share__s{margin:3px 0 0;font-size:14px;color:var(--soft)}
  .ss-share__go{display:inline-flex;align-items:center;gap:8px;padding:11px 20px;border:0;border-radius:999px;background:var(--hot);color:#1a0a00;
    font:inherit;font-size:15.5px;font-weight:700;cursor:pointer;box-shadow:0 6px 22px -6px rgba(255,95,31,.8);animation:ssPulse 2.6s ease-in-out 1.2s 3}
  .ss-share__go:hover{filter:brightness(1.08);transform:translateY(-1px)}
  .ss-share__go svg{width:18px;height:18px}
  @keyframes ssPulse{0%,100%{box-shadow:0 6px 22px -6px rgba(255,95,31,.8)}50%{box-shadow:0 0 0 8px rgba(255,95,31,.18),0 6px 26px -4px rgba(255,46,136,.9)}}
  .ss-share__row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
  .ss-static .ss-share__row a,.ss-share__row button{width:42px;height:42px;display:grid;place-items:center;border-radius:50%;border:1px solid var(--line);
    background:rgba(255,255,255,.04);color:var(--ink);cursor:pointer;padding:0;transition:transform .15s,background .15s,border-color .15s}
  .ss-static .ss-share__row a:hover,.ss-share__row button:hover{transform:translateY(-2px);background:rgba(255,158,31,.14);border-color:var(--link)}
  .ss-share__row svg{width:19px;height:19px}
  .ss-share__ok{font-size:13.5px;color:var(--saffron);align-self:center;opacity:0;transition:opacity .2s}
  .ss-share__ok.on{opacity:1}
  .ss-share__card{margin:14px 0 0;border-radius:14px;overflow:hidden;line-height:0;background:#0d0816;aspect-ratio:1200/630;opacity:.001;transition:opacity .4s}
  .ss-share__card.on{opacity:1}
  .ss-share__card canvas{width:100%;height:auto;display:block}
  .ss-static .ss-share__row .ss-share__save{width:auto;height:42px;padding:0 16px;border-radius:999px;font:inherit;font-size:14px;font-weight:600}
  .ss-share__emb{margin-top:12px;font-size:14px;color:var(--soft)}
  .ss-share__emb summary{cursor:pointer;width:max-content;max-width:100%}
  .ss-share__emb textarea{width:100%;margin-top:8px;padding:10px;border-radius:10px;border:1px solid var(--line);background:rgba(0,0,0,.3);color:var(--ink);font:12.5px 'IBM Plex Mono',ui-monospace,monospace;resize:vertical}
  .ss-fab{position:fixed;right:16px;bottom:18px;z-index:50;display:inline-flex;align-items:center;gap:8px;padding:12px 18px;border:0;border-radius:999px;
    background:var(--hot);color:#1a0a00;font:inherit;font-weight:700;font-size:15px;cursor:pointer;box-shadow:0 10px 30px -8px rgba(255,46,136,.7);
    transform:translateY(120px);opacity:0;transition:transform .35s cubic-bezier(.2,.9,.3,1.2),opacity .25s}
  .ss-fab.on{transform:none;opacity:1}
  .ss-fab svg{width:18px;height:18px}
  @media (prefers-reduced-motion:reduce){.ss-share__go{animation:none}.ss-fab{transition:none}}
  /* ---- the pick: the visitor's question, one answer, one button ---- */
  .ss-pick{margin:4px 0 22px;padding:18px 20px 16px;border-radius:22px;border:1px solid var(--line-warm);
    background:linear-gradient(160deg,rgba(255,95,31,.13),rgba(255,46,136,.05));box-shadow:0 18px 50px rgba(0,0,0,.35)}
  .ss-static .ss-pick p{margin:0}
  .ss-static .ss-pick .ss-pick__q{font-size:19px;line-height:1.3;font-weight:700;letter-spacing:-.01em;color:var(--ink);margin:0 0 6px}
  .ss-static .ss-pick .ss-pick__a{font-size:16.5px;line-height:1.45}
  .ss-static .ss-pick .ss-pick__a a{border:0}
  .ss-static .ss-pick .ss-pick__a a strong{color:var(--link)}
  .ss-static .ss-pick .ss-pick__a b{color:var(--saffron);font-weight:600;white-space:nowrap}
  .ss-pick__s{color:var(--soft)}
  .ss-static .ss-pick .ss-pick__w{font-size:14px;line-height:1.45;color:var(--soft);margin-top:3px}
  .ss-static .ss-pick .ss-pick__go{margin:13px 0 0}
  .ss-static .ss-pick__go .ss-btn{padding:13px 24px;font-size:16px;line-height:1.25;color:var(--void);border:0;text-align:center;flex-shrink:1}
  .ss-static .ss-pick .ss-pick__or{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-top:12px;font-size:14px;color:var(--soft)}
  .ss-static .ss-pick__or a.pill{padding:5px 12px;font-size:14px}
  /* ---- three moments of the visit, side by side ---- */
  .ss-when{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:2px 0 18px}
  .ss-when__c{border:1px solid var(--line);border-top:2px solid var(--ember);border-radius:14px;padding:13px 15px 6px;background:rgba(255,255,255,.025)}
  .ss-static .ss-when .ss-when__t{margin:0 0 2px;font-weight:700;color:var(--ink);font-size:16px;line-height:1.3}
  .ss-static .ss-when .ss-when__s{margin:0 0 9px;font-size:13.5px;line-height:1.4;color:var(--mid)}
  .ss-static .ss-when ul{list-style:none;padding:0;margin:0}
  .ss-static .ss-when li{margin:0 0 10px;font-size:15px;line-height:1.4}
  .ss-static .ss-when a,.ss-static .ss-short a{border:0}
  .ss-static .ss-when a strong,.ss-static .ss-short a strong{color:var(--link)}
  .ss-static .go{color:var(--saffron);font-size:14px;white-space:nowrap}
  .ss-static .ss-if{margin:0 0 18px}
  .ss-static .ss-if dt{color:var(--ink);font-weight:600;margin:0;padding-top:12px}
  .ss-static .ss-if dd{margin:2px 0 0;padding:0 0 12px;border-bottom:1px solid var(--line)}
  .ss-static .ss-if dd:last-child{border-bottom:0}
  .ss-static .ss-if .go{display:block;white-space:normal;margin-top:3px}
  .ss-static .hrs{font-size:14px;line-height:1.45;color:var(--text)}
  .ss-static .tg{font-size:13.5px;line-height:1.45;color:var(--mid)}
  .ss-static .ss-short{list-style:none;padding:0;margin:0 0 16px}
  .ss-static .ss-short li{margin:0;padding:8px 0;border-bottom:1px solid var(--line);line-height:1.45;font-size:16px}
  .ss-static .ss-short li:last-child{border-bottom:0}
  .ss-static .ss-short .tg{display:block}
  .ss-static .ss-in{color:var(--ink)}
  .ss-static .ss-more{font-size:15px;line-height:1.5;color:var(--soft)}
  .ss-static .ss-fine{font-size:14px;line-height:1.5;color:var(--mid)}
  .vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .ss-static .ss-hrs{width:100%;border-collapse:collapse;margin:0 0 10px;font-size:15px;line-height:1.4;font-variant-numeric:tabular-nums}
  .ss-static .ss-hrs th,.ss-static .ss-hrs td{padding:9px 4px;border-bottom:1px solid var(--line);text-align:right;font-weight:400}
  .ss-static .ss-hrs th[scope=row]{text-align:left;color:var(--ink);font-weight:600;padding-left:0}
  .ss-static .ss-hrs thead th{font-size:12.5px;color:var(--mid);white-space:nowrap}
  .ss-static .ss-hrs tr>:last-child{padding-right:0}

  .ss-endnav{display:flex;flex-wrap:wrap;gap:8px;margin:26px 0 0}
  .ss-static .ss-endnav a{padding:8px 15px;border-radius:999px;border:1px solid var(--line);color:var(--soft);font-size:14px}
  .ss-static .ss-endnav a:hover{color:var(--ink);border-color:rgba(253,248,242,.2)}

  /* ---- footer ---- */
  .ss-foot{border-top:1px solid var(--line);background:rgba(7,5,11,.6)}
  .ss-foot__in{max-width:1120px;margin:0 auto;padding:44px 24px 28px;display:grid;grid-template-columns:1.1fr 2fr;gap:40px}
  .ss-foot__brand p{color:var(--mid);font-size:14.5px;line-height:1.55;margin:14px 0 0;max-width:34ch}
  .ss-foot__nav{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
  .ss-foot__nav p{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11px;letter-spacing:.16em;text-transform:uppercase;
    color:var(--mid);margin:0 0 12px}
  .ss-foot__nav a{display:block;color:var(--text);text-decoration:none;font-size:14.5px;margin:0 0 9px}
  .ss-foot__nav a:hover{color:var(--saffron)}
  .ss-foot__base{max-width:1120px;margin:0 auto;padding:18px 24px 36px;display:flex;justify-content:space-between;align-items:center;
    gap:16px;border-top:1px solid var(--line);color:var(--mid);font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:12px}
  .ss-foot__base a{line-height:0;opacity:.62}

  @media(max-width:1000px){
    .ss-layout{grid-template-columns:minmax(0,1fr);max-width:820px;padding:26px 16px 56px}
    .ss-aside{display:none}
    .ss-toc--inline{display:block;margin:0 -16px 20px;padding:0 16px;overflow-x:auto;scrollbar-width:none}
    .ss-toc--inline::-webkit-scrollbar{display:none}
    .ss-toc--inline .ss-toc__h{display:none}
    .ss-toc--inline ol{display:flex;gap:8px;width:max-content}
    .ss-toc--inline a{display:block;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:7px 14px;
      border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--soft);font-size:13.5px}
  }
  @media(max-width:860px){
    .ss-top{position:relative}
    .ss-top__in{flex-wrap:wrap;padding:10px 16px 12px;gap:10px}
    .ss-top .ss-btn{margin-left:auto}
    .ss-nav{order:3;width:100%;margin:0;overflow-x:auto;scrollbar-width:none}
    .ss-nav::-webkit-scrollbar{display:none}
    .ss-nav a{flex:1 0 auto;text-align:center}
  }
  @media(max-width:620px){
    /* the suggestion and its button on the first screen, right under the headline; the explanation after them */
    .ss-hero:has(.ss-pick__a){display:flex;flex-direction:column}
    .ss-hero:has(.ss-pick__a)>*{order:3}
    .ss-hero:has(.ss-pick__a)>:is(.crumb,.ss-kicker,h1){order:0}
    .ss-kicker{letter-spacing:.1em}
    .ss-static .ss-hrs th,.ss-static .ss-hrs td{padding-left:2px;padding-right:2px}
    .ss-hero:has(.ss-pick__a)>.ss-pick{order:1;margin:14px 0 0}
    .ss-hero:has(.ss-pick__a)>.lede{order:2;margin:20px 0 0}
    .ss-static{font-size:16.5px}
    .ss-sec{padding:20px 18px 6px;border-radius:18px}
    .ss-find__row{flex-direction:column}
    .ss-static .lede{font-size:16.5px;line-height:1.5;margin-bottom:16px}
    .ss-static .crumb{margin:0 0 12px}
    .ss-pick{padding:15px 16px 14px}
    .ss-pick__s{display:none}
    .ss-static .ss-pick__go .ss-btn{width:100%}
    .ss-when{grid-template-columns:minmax(0,1fr)}
    .ss-find .ss-btn{padding:14px}
    .ss-static .stats{gap:8px}
    .ss-static .stat{padding:12px 10px 10px}
    .ss-static .cols{column-gap:16px;font-size:15px}
    .ss-static .tbl thead{display:none}
    .ss-static .tbl,.ss-static .tbl tbody,.ss-static .tbl tr,.ss-static .tbl th,.ss-static .tbl td{display:block}
    .ss-static .tbl tr{padding:11px 0;border-bottom:1px solid var(--line)}
    .ss-static .tbl tbody tr:last-child{border-bottom:0}
    .ss-static .tbl th,.ss-static .tbl td{border:0;padding:0}
    .ss-static .tbl tbody th{white-space:normal;margin:0 0 2px}
    .ss-static .tbl td+td{margin-top:3px;font-size:14.5px}
    .ss-static .tbl td+td::before{content:attr(data-label) ": ";color:var(--mid)}
    .ss-static .vf-tbl td{margin-top:3px;font-size:14.5px}
    .ss-static .vf-tbl td::before{content:attr(data-label) ": ";color:var(--mid)}
    .ss-static .rank-tbl .ct{width:40%}
    .ss-static .rank-tbl .lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
    .ss-static .rank-tbl thead .sch-h[data-sub]::after{content:" · " attr(data-sub)}
    .bm-grid{grid-template-columns:1fr}
    .ss-foot__in{grid-template-columns:1fr;gap:28px;padding:34px 16px 18px}
    .ss-foot__nav{grid-template-columns:1fr 1fr}
    .ss-foot__base{padding:16px 16px 30px}
  }
</style>`;

/* The head tags every page must carry. A generator that cannot find one of
   these in index.html is looking at a shell that changed underneath it, and
   should stop rather than silently ship a page with the homepage's canonical. */
/* Google cuts a description at about 160 characters. One that runs over is
   ended at its last full sentence that fits, or failing that its last whole
   word, so no snippet stops mid-word. */
function fitDesc(d) {
  if (!d || d.length <= 160) return d;
  const cut = d.slice(0, 160);
  /* "U.S. cities" is not the end of a sentence. */
  const ends = [...cut.matchAll(/(?<!\b[A-Z])[.?!] /g)], end = ends.length ? ends[ends.length - 1].index : -1;
  if (end >= 70) return cut.slice(0, end + 1);
  return `${cut.slice(0, cut.lastIndexOf(" ", 158)).replace(/[,;:—–-]+$/, "")}…`;
}

function headSwaps({ title, desc: raw, url }) {
  const desc = fitDesc(raw);
  /* Functions, not strings: in a replacement string "$$" means "$", which turned every "$$" on a page into "$". */
  return [
    [/<title>[^<]*<\/title>/i, () => `<title>${esc(title)}</title>`],
    [/(<meta name="description" content=")[^"]*(")/i, (a, b) => a + esc(desc) + b],
    [/(<meta property="og:title" content=")[^"]*(")/i, (a, b) => a + esc(title) + b],
    [/(<meta property="og:description" content=")[^"]*(")/i, (a, b) => a + esc(desc) + b],
    [/(<meta property="og:url" content=")[^"]*(")/i, (a, b) => a + url + b],
    [/(<meta name="twitter:title" content=")[^"]*(")/i, (a, b) => a + esc(title) + b],
    [/(<meta name="twitter:description" content=")[^"]*(")/i, (a, b) => a + esc(desc) + b],
    [/(<link rel="canonical" href=")[^"]*(")/i, (a, b) => a + url + b],
  ];
}

/* ---- layout ---------------------------------------------------------------
 *
 * Every generator writes its body the same way: a breadcrumb, an <h1>, a
 * button into the app, then <h2> sections, then a row of links after an <hr>.
 * The layout is applied here, once, from that shape, so 3,500 pages change
 * together and no generator has to know about it:
 *
 *   the app's header on top, and its search bar right under the h1 in place
 *   of the button (it opens the app with the craving and the place filled in);
 *   each <h2> and what follows it as one card, with an id;
 *   "On this page": a side column on wide screens, a row of chips on phones;
 *   the closing links as chips, and the site footer.
 */
const KICKERS = [
  [/^\/campus\/[^/]+\/[^/]+$/, "Campus food guide"],
  [/^\/campus\/[a-z]{2}$/, "Campuses by state"],
  [/^\/campus\/$/, "Near campus"],
  [/^\/campus\//, "Restaurants near campus"],
  [/^\/near\/$/, "Near a venue"],
  [new RegExp(`^/near/(${Object.values(require("./kinds").KINDS).map((k) => k.hub).join("|")})$`), "Near a venue"],
  [/^\/near\//, "Restaurants nearby"],
  [/^\/eat\/[a-z]{2}$/, "Cities by state"],
  [/^\/eat\/$/, "Where to eat"],
  [/^\/eat\//, "City guide"],
  [/^\/data\//, "Open data"],
  [/^\/rankings\/$/, "Food rankings"],
  [/^\/rankings\//, "Food ranking"],
  [/^\/food\/$/, "Food guides"],
  [/^\/food\//, "Food guide"],
  [/^\/what-to-eat\/$/, "What to eat when…"],
  [/^\/what-to-eat\//, "What to eat"],
  [/^\/diet\/$/, "Dietary guides"],
  [/^\/diet\//, "Dietary guide"],
  [/^\/type\/$/, "Food personalities"],
  [/^\/type\//, "Food personality"],
  [/^\/about\/$/, "About"],
  [/^\/about\//, "About the data"],
];
const NAV = [["/campus/", "Campuses"], ["/near/", "Venues"], ["/rankings/", "Rankings"], ["/eat/", "Cities"], ["/food/", "Food"], ["/what-to-eat/", "What to eat"], ["/diet/", "Diets"]];

const textOf = (h) => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'")
  .replace(/&hellip;/g, "…").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

const logo = () => `<a class="ss-logo" href="/" aria-label="Savor Scout home"><span class="ss-logo__mark">` +
  `<img src="/logo-flame-128.webp" alt="" width="27" height="38"></span><span>SavorScout</span></a>`;

function header(pathname) {
  return `<a class="ss-skip" href="#content">Skip to content</a>
<header class="ss-top">
  <div class="ss-top__in">
    ${logo()}
    <nav class="ss-nav" aria-label="Guides">
      ${NAV.map(([href, label]) => `<a href="${href}"${pathname.startsWith(href) ? ' aria-current="page"' : ""}>${label}</a>`).join("\n      ")}
    </nav>
    <a class="ss-btn" href="/">Find my one</a>
  </div>
</header>`;
}

function footer() {
  return `<footer class="ss-foot">
  <div class="ss-foot__in">
    <div class="ss-foot__brand">
      ${logo()}
      <p>One pick, not a list. Say what you're craving and Savor Scout finds one place nearby and shows you why.</p>
    </div>
    <nav class="ss-foot__nav" aria-label="Site">
      <div><p>Explore</p><a href="/campus/">Near campus</a><a href="/rankings/">Food rankings</a><a href="/eat/">Cities</a><a href="/near/">Stadiums, theme parks &amp; more</a><a href="/food/">Food guides</a></div>
      <div><p>Decide</p><a href="/what-to-eat/">What to eat when&hellip;</a><a href="/diet/">Dietary guides</a><a href="/type/">Food personalities</a></div>
      <div><p>Savor Scout</p><a href="/">Find a place to eat</a><a href="/about/">About Savor Scout</a><a href="/about/data">Where our data comes from</a><a href="/data/">Open dataset</a></div>
    </nav>
  </div>
  <div class="ss-foot__base">
    <span>&copy; ${new Date().getFullYear()} SavorScout</span>
    <a href="https://maidensail.com/startup/savor-scout" rel="nofollow noopener"><img src="https://maidensail.com/badge/savor-scout.svg?theme=dark" alt="Featured on Maidensail" width="152" height="35" loading="lazy"></a>
  </div>
</footer>`;
}

/* The app's search bar, as a plain form: it opens the app with the craving and
   the place already filled in, and go=1 runs the search on arrival. No script
   on this page is needed for it to work. */
function searchForm(href) {
  const q = new URLSearchParams(href.split(/[?#]/)[1] || "");
  const near = q.get("near") || "";
  const ll = q.get("ll") || "";
  const craving = q.get("craving") || "";
  return `
      <form class="ss-find" action="/" method="get" role="search" aria-label="Find somewhere to eat">
        <div class="ss-find__row">
          <input class="ss-find__q" type="search" name="craving" value="${esc(craving)}" maxlength="300" autocomplete="off"
            enterkeyhint="search" placeholder="What are you craving? Cheap sushi, spicy ramen&hellip;" aria-label="What are you craving?">
${near ? `          <input type="hidden" name="near" value="${esc(near)}">\n` : ""}${near && ll ? `          <input type="hidden" name="ll" value="${esc(ll)}">\n` : ""}          <input type="hidden" name="go" value="1">
          <button class="ss-btn" type="submit">Find my one</button>
        </div>
        <p class="ss-find__meta">${near ? `Searching near <b>${esc(near)}</b>` : "Set your location on the next screen"} &middot; one pick, with the reasons</p>
      </form>`;
}

const SHARE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/></svg>';
function shareHtml(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title);
  const cm = url.match(/\/campus\/([a-z0-9-]+)$/);
  const slug = cm && cm[1];
  const snippet = slug ? esc(`<iframe src="${ORIGIN}/embed/card/${slug}" title="Campus food card" loading="lazy" style="width:100%;max-width:600px;aspect-ratio:1200/630;border:0;border-radius:14px"></iframe>\n<p style="margin:6px 0 0;font-size:13px">Card by <a href="${url}">SavorScout</a></p>`) : "";
  const card = slug ? `
        <div class="ss-share__card" data-card="${slug}"><canvas width="1200" height="630" aria-label="Campus food card preview"></canvas></div>` : "";
  const extra = slug ? `
          <button type="button" class="ss-share__save" data-act="save">Save image</button>` : "";
  const emb = slug ? `
        <details class="ss-share__emb"><summary>Put this card on your site</summary>
          <textarea readonly rows="4" aria-label="Embed code for this card" onclick="this.select()">${snippet}</textarea></details>` : "";
  const head = slug
    ? `<div><p class="ss-share__h">Your campus food card</p>
          <p class="ss-share__s">Post it to your story or send it to the group chat. The link comes with it.</p></div>
          <button type="button" class="ss-share__go" data-act="card">${SHARE_ICON}<span>Share the card</span></button>`
    : `<div><p class="ss-share__h">Figuring out where to eat with friends?</p>
          <p class="ss-share__s">Send them this page so everyone sees the same list.</p></div>
          <button type="button" class="ss-share__go" data-act="share">${SHARE_ICON}<span>Share with friends</span></button>`;
  return `
      <div class="ss-share" id="share" data-url="${esc(url)}" data-title="${esc(title)}">
        <div class="ss-share__top">
          ${head}
        </div>${card}
        <div class="ss-share__row">
          <a href="sms:?&body=${t}%20${u}" aria-label="Text message" title="Text"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/></svg></a>
          <a href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener" aria-label="WhatsApp" title="WhatsApp"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1a4 4 0 0 1-2-2l1-1-1-2z"/></svg></a>
          <a href="mailto:?subject=${t}&body=${u}" aria-label="Email" title="Email"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg></a>
          <a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" aria-label="Facebook" title="Facebook"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 8h-2a2 2 0 0 0-2 2v11"/><path d="M8 13h6"/></svg></a>
          <a href="https://www.reddit.com/submit?url=${u}&title=${t}" target="_blank" rel="noopener" aria-label="Reddit" title="Reddit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="7"/><circle cx="9.5" cy="13" r=".8" fill="currentColor"/><circle cx="14.5" cy="13" r=".8" fill="currentColor"/><path d="M9.5 15.5c1.4 1 3.6 1 5 0"/><path d="M12 6l1-3 4 1"/></svg></a>
          <button type="button" data-act="copy" aria-label="Copy link" title="Copy link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg></button>
${extra}
          <span class="ss-share__ok" role="status"></span>
        </div>${emb}
      </div>
      <button type="button" class="ss-fab" aria-label="Share this page">${SHARE_ICON}<span>Share</span></button>
      <script>(function(){var f=document.currentScript.previousElementSibling,b=f.previousElementSibling,u=b.dataset.url,t=b.dataset.title,ok=b.querySelector('.ss-share__ok');
function note(m){ok.textContent=m;ok.classList.add('on');setTimeout(function(){ok.classList.remove('on')},2000)}
function copy(){if(navigator.clipboard)navigator.clipboard.writeText(u).then(function(){note('Link copied')},function(){prompt('Copy this link',u)});else prompt('Copy this link',u)}
function share(){if(navigator.share)navigator.share({title:t,url:u}).catch(function(){});else copy()}
if(!navigator.share&&b.querySelector('[data-act=share]'))b.querySelector('.ss-share__go span').textContent='Copy link to share';
var sb=b.querySelector('[data-act=share]');if(sb)sb.onclick=share;b.querySelector('[data-act=copy]').onclick=copy;
f.onclick=function(){var cb=b.querySelector('[data-act=card]');if(cb){b.scrollIntoView({behavior:'smooth',block:'center'});return}if(navigator.share)share();else{b.scrollIntoView({behavior:'smooth',block:'center'});copy()}};
if('IntersectionObserver'in window){var seen=false;new IntersectionObserver(function(e){var v=e[0].isIntersecting;if(v)seen=true;f.classList.toggle('on',!v&&seen&&e[0].boundingClientRect.top<0)}).observe(b)}})();</script>${slug ? '\n      <script src="/card/card.js" defer></script>' : ""}`;
}

/* `profile`: a card for the side column in place of the menu (lib/profile.js);
   the menu then stays a row of chips under the hero at every width. */
function layout(body, { url, desc, title, profile }) {
  const pathname = url.replace(ORIGIN, "") || "/";
  const at = body.search(/<h2[\s>]/);
  let pre = at >= 0 ? body.slice(0, at) : body;
  let rest = at >= 0 ? body.slice(at) : "";
  let tail = "";
  const hr = rest.lastIndexOf("<hr>");
  if (hr >= 0) { tail = rest.slice(hr + 4); rest = rest.slice(0, hr); }

  /* The first button into the app becomes the search bar. A quiz button
     stays a button: that page's next step is the quiz, not a search.

     On a page that lists places (a campus, a campus x food, a city), the list
     comes first and the search bar follows it. Someone who searched
     "restaurants near <campus>" came for the list; with the bar on top, the
     first restaurant sat below the first screen of a phone (measured: 926px
     down on an 844px screen), and a page that shows no answer on arrival is
     the one people leave straight back to the results. */
  const listFirst = /^\/campus\/[^/]{3,}(\/[^/]+)?$/.test(pathname) || /^\/(eat|near)\/[^/]{3,}$/.test(pathname);
  let near = "";
  let laterForm = "";
  pre = pre.replace(/<p>\s*<a class="cta"[^>]*?href="([^"]*)"[^>]*>[\s\S]*?<\/a>\s*<\/p>/, (m, href) => {
    /* "/#near=…" since Nov 26 (links into the app carry the search after "#");
       "/?near=…" before. Matching only the old form dropped the search bar,
       and the list-first order with it, from every generated page. */
    if (!(href === "/" || /^\/[?#](?:[^"]*&)?(?:near|craving)=/.test(href))) return m;
    near = new URLSearchParams(href.split(/[?#]/)[1] || "").get("near") || "";
    if (listFirst) {
      laterForm = `
      <div class="ss-after">
        <p class="ss-after__h">Can't decide between them? Say what you're craving and Savor Scout picks one${near ? ` near ${esc(near)}` : ""}.</p>${searchForm(href)}
      </div>`;
      return "";
    }
    return searchForm(href);
  });
  /* A page that opens on its own pick (lib/compose.js) keeps it in the hero, and
     the search bar follows the first two sections, for anyone it did not suit.
     The share box goes to the end: nothing should sit between the question and
     the button. */
  const picked = /class="ss-pick"/.test(pre);
  let point = "";
  if (picked) {
    const href = (pre.match(/<a class="ss-btn" href="([^"]*)"/) || [])[1] || "";
    const q = new URLSearchParams((href.split("#")[1] || "").replace(/&amp;/g, "&"));
    near = q.get("near") || ""; point = q.get("ll") || "";
    laterForm = `
      <div class="ss-after">
        <p class="ss-after__h">None of these? Say what you want and Savor Scout picks one${near ? ` near ${esc(near)}` : ""}.</p>${searchForm(`/#near=${encodeURIComponent(near)}${point ? `&ll=${point}` : ""}`)}
      </div>`;
  }
  const kicker = /class="ss-kicker"/.test(pre) ? "" : (KICKERS.find(([re]) => re.test(pathname)) || [])[1];
  if (kicker) pre = pre.replace("<h1>", `<p class="ss-kicker">${esc(kicker)}</p>\n      <h1>`);
  /* A campus or city page opens with no paragraph, straight into its list,
     so its description goes under the h1: the one sentence built from its
     own numbers that says what is on it. Written guides already open with
     their own. */
  if (/^\/(campus|eat|near)\/[^/]{3,}$/.test(pathname) && !/class="lede"/.test(pre) && desc) {
    pre = pre.replace("</h1>", () => `</h1>\n      <p class="ss-sub">${esc(desc)}</p>`);
  }

  /* A list that is nothing but links ("Guides worth reading", "Common
     searches near X") reads better as a row of chips than as bullets. Lists
     with words beside each link, and the classed ones (cards, columns), stay. */
  rest = rest.replace(/<ul>([\s\S]*?)<\/ul>/g, (m, inner) => {
    const items = inner.match(/<li>[\s\S]*?<\/li>/g) || [];
    const links = items.map((li) => li.match(/^<li>\s*(<a\b[^>]*>[^<]*<\/a>)\s*<\/li>$/)).filter(Boolean);
    if (items.length < 2 || links.length !== items.length) return m;
    return `<p class="pills">\n        ${links.map((l) => l[1].replace(/^<a\b/, '<a class="pill"')).join("\n        ")}\n      </p>`;
  });

  const ids = new Set();
  const toc = [];
  const sections = rest.split(/(?=<h2[\s>])/).filter((s) => s.trim()).map((chunk) => {
    const m = chunk.match(/<h2([^>]*)>([\s\S]*?)<\/h2>/);
    const title = m ? textOf(m[2]) : "";
    /* <h2 data-id="bars">: a section other pages link to has an address that does not move with its heading. */
    const fixed = m && (m[1].match(/\sdata-id="([^"]*)"/) || [])[1];
    const base = fixed || slugify(title).slice(0, 60) || "section";
    let id = base;
    for (let k = 2; ids.has(id); k++) id = `${base}-${k}`;
    ids.add(id);
    /* <h2 data-toc="Hicksville">: the menu's name for a section with a long heading. */
    const own = m && (m[1].match(/\sdata-toc="([^"]*)"/) || [])[1];
    toc.push([id, own ? textOf(own) : title]);
    return `      <section class="ss-sec" id="${id}">\n      ${chunk.trim().replace(/<h2[^>]*>/, (h) => h.replace(/\sdata-(?:id|toc)="[^"]*"/g, ""))}\n      </section>`;
  });
  /* The menu names each section in a few words. The headings spell out the
     page's subject ("The food scene around Appalachian State University"), and
     the menu is printed twice (side column and phone chips), so copying the
     headings put the name on the page three times per section: a page that
     says its subject thirty times reads as stuffed, to people and to Google. */
  const h1m = pre.match(/<h1>([\s\S]*?)<\/h1>/);
  const subject = h1m ? textOf(h1m[1]).replace(/^.*?\b(?:near|in|around|at)\s+/i, "") : "";
  const subjects = [...new Set([subject, subject.split(/\s+in\s+|\s*\(/)[0], subject.replace(/,\s*[A-Z]{2}$/, ""),
    (subject.match(/\(([^)]+)\)/) || [])[1] || ""]
    .map((s) => s.trim()).filter((s) => s.length > 2))].sort((a, b) => b.length - a.length);
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tocLabel = (t) => {
    let s = t
      .replace(/^The (\d[\d,]*) (places to eat|[a-z -]+?) closest to .+$/i, "The $1 closest")
      .replace(/^Every place to eat within (.+?) of .+$/i, "Every place within $1")
      .replace(/^The food scene (?:around|in|near) .+$/i, "The food scene")
      .replace(/^How .+ compares$/i, "How it compares")
      .replace(/^Questions about .+$/i, "Questions")
      .replace(/^Food guides for .+$/i, "Food guides")
      .replace(/^More near .+$/i, "More nearby");
    for (const sub of subjects) {
      s = s.replace(new RegExp(`\\s+(?:closest to|close to|near|around|for|at|in|of|to|from)\\s+(?:central |downtown )?${reEsc(sub)}\\b`, "i"), "");
    }
    return s;
  };
  const tocHtml = (cls) => (toc.length >= 3 ? `
      <nav class="ss-toc ${cls}" aria-label="On this page">
        <p class="ss-toc__h">On this page</p>
        <ol>${toc.map(([id, t]) => `<li><a href="#${id}">${esc(tocLabel(t))}</a></li>`).join("")}</ol>
      </nav>` : "");
  const links = [...tail.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
  const endnav = links.length ? `\n      <nav class="ss-endnav" aria-label="More">\n        ${links.join("\n        ")}\n      </nav>` : "";

  /* "Send them this page so everyone sees the same list" is for a page with a
     list on it, not for the pages about the site itself. */
  const share = url && !/\/about\//.test(url) ? shareHtml(url, title || "") : "";
  const main = picked
    ? `      <div class="ss-hero">\n${pre.trim().replace(/^/, "      ")}\n      </div>${tocHtml("ss-toc--inline")}\n${sections.slice(0, 2).join("\n")}${sections.length > 3 ? laterForm : ""}\n${sections.slice(2).join("\n")}${share}${endnav}`
    : laterForm && sections.length
    ? `      <div class="ss-hero">\n${pre.trim().replace(/^/, "      ")}${share}\n      </div>\n${sections[0]}${laterForm}${tocHtml("ss-toc--inline")}\n${sections.slice(1).join("\n")}${endnav}`
    : `      <div class="ss-hero">\n${pre.trim().replace(/^/, "      ")}${share}\n      </div>${tocHtml("ss-toc--inline")}\n${sections.join("\n")}${endnav}`;
  const side = tocHtml("ss-toc--side");
  const aside = profile ? `
  <aside class="ss-aside ss-aside--pro">${profile}
  </aside>` : side ? `
  <aside class="ss-aside">${side}
    <div class="ss-card">
      <p>Can't decide? Say what you're craving and Savor Scout picks one place${near ? ` near ${esc(near)}` : ""}, with the reasons.</p>
      <a class="ss-btn" href="${near ? `/#near=${encodeURIComponent(near)}${point ? `&amp;ll=${point}` : ""}` : "/"}">Find my one</a>
    </div>
  </aside>` : "";
  return { main, aside, pathname };
}

/* A name that ends in a full stop ("Bubba Gump Shrimp Co.") at the end of a sentence brings one too many. */
const oneStop = (s) => (typeof s === "string" ? s.replace(/([A-Za-z])\.\.(?=[\s<"&\\]|$)/g, "$1.") : s);
function render(shell, { title, desc: said, url, body: written, ld: data, who, profile, css }) {
  const desc = oneStop(said), body = oneStop(written), ld = oneStop(data);
  /* A line of code, or a value that was never filled in, printed as if it were a sentence stops the build. */
  const seen = `${title}\n${desc}\n${String(body).replace(/<(script|style|textarea|pre|code)\b[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ")}`;
  const code = /.{0,60}(?:=(?:&gt;|>)|\$\{|\bundefined\b|\bNaN\b|\[object ).{0,60}/.exec(seen);
  if (code) {
    console.error(`${who}: ${url} shows code or an empty value: ${code[0].trim()}`);
    process.exit(1);
  }
  let html = shell;
  const missed = [];
  for (const [re, to] of headSwaps({ title, desc, url })) {
    if (!re.test(html)) { missed.push(String(re)); continue; }
    html = html.replace(re, (m, a, b) => to(a || "", b || ""));
  }
  if (missed.length) {
    console.error(`${who}: tags missing from index.html:`);
    missed.forEach((m) => console.error("  " + m));
    process.exit(1);
  }

  /* The homepage's FAQ schema answers questions that are on the homepage and
     nowhere else. Inherited by a generated page it describes content that page
     does not show (Google's structured-data rules call that misleading), and on
     campus and city pages it made a second FAQPage beside the page's own. */
  html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "");
  /* Likewise the homepage's WebApplication and WebSite blocks: they describe
     the app and the site, which is the homepage's subject, not a guide's or a
     campus page's. Every block the shell carried goes; the page adds its own. */
  if (/"FAQPage"/.test(html) && !/"FAQPage"/.test(ld || "")) {
    console.error(`${who}: the homepage FAQ schema survived into a generated page`);
    process.exit(1);
  }

  /* A generated page is a page, not a host for the app.

     The article used to sit above the whole app, which mounted beneath it: a
     reader scrolled past the guide to reach the app's own header, its signed-
     out banner and its hero, then the footer. Two products stacked on one URL.
     Now the page carries the app's header and its search bar (a plain form
     into the app, which opens with the craving and the place filled in) and
     the app's bundle and stylesheet are not loaded at all: about 230 kB of
     script a reader of a guide never used, gone from 3,500 pages. Analytics
     is untouched: gtag lives in the <head> and sends the page view itself. */
  if (!/<div id="root"><\/div>/.test(html)) {
    console.error(`${who}: could not find <div id="root"></div> in index.html`);
    process.exit(1);
  }
  const { main, aside, pathname } = layout(body, { url, desc, title, profile });
  html = html
    .replace(/<noscript>[\s\S]*?<\/noscript>/i, "")
    .replace(/<script defer="defer" src="\/static\/js\/main\.[^"]+\.js"><\/script>/, "")
    .replace(/<link href="\/static\/css\/main\.[^"]+\.css" rel="stylesheet">/, "")
    .replace(/<footer class="static-badge"[\s\S]*?<\/footer>/, "")
    .replace('<div id="root"></div>', () => `${header(pathname)}
<div class="ss-layout${aside ? "" : " ss-layout--single"}${profile ? " ss-layout--pro" : ""}">
  <main class="ss-static" id="content">
${main}
  </main>${aside}
</div>
${footer()}`);

  /* Every link into the app is the homepage with a query string — /?near=…,
     /?craving=…, /?quiz=1 — so each one correctly declares the homepage as its
     canonical and can never be indexed in its own right.

     Google still has to crawl one to learn that. Search Console showed 1,070 of
     them sitting under "Alternate page with proper canonical tag", which is not
     an error — it is Google correctly respecting the canonical — but every one
     of those crawls was spent on a URL that resolves to the homepage instead of
     on a page that could actually rank. There were 21,469 such links in the
     build, so the supply was effectively unlimited.

     rel="nofollow" is applied here rather than at each call site so a link added
     later cannot miss it. It changes nothing for a reader: the link still works,
     still opens the app, still pre-fills the search.

     Nov 26: nofollow is only a hint, and Google kept crawling them (Search
     Console flagged the reason again). So links into the app now carry the
     search in the fragment instead — /#near=…, /#craving=…, /#quiz=1. Google
     ignores everything after "#", so to a crawler each one is just a link to the
     homepage and no new URL exists to crawl; App.js reads the fragment the same
     way it reads the query string. (robots.txt blocked /?… URLs from Nov 26 to
     29; that came out so Google can crawl the ones it knows and see their
     canonical.) This replace stays as a safety net for any /?… link. */
  html = html.replace(
    /<a((?:\s+[a-zA-Z-]+="[^"]*")*)\s+href="(\/\?[^"]*)"/g,
    (match, attrs, href) =>
      /\brel=/.test(attrs) ? match : `<a${attrs} rel="nofollow" href="${href}"`
  );

  /* The marker meta stays: App.js reads it to leave a generated page's title
     alone, should the app ever be mounted on one again. */
  /* The shell's robots tag allows large image previews; a noindexed page
     gets its own value instead of a second, conflicting tag. */
  if (isNoindexed(url)) html = html.replace(/<meta name="robots" content="[^"]*"\s*\/?>/, "");
  return html
    .replace("</head>", () =>
      (isNoindexed(url) ? '<meta name="robots" content="noindex, follow">' : "") +
      `<meta name="ss-static-page" content="1">${STYLE}${css ? `<style>${css}</style>` : ""}` +
      `<script type="application/ld+json">${withModified(ld, url)}</script></head>`);
}

/* The date this page's content last changed, from data/lastmod.json, which
   only moves when the title, description or body actually changes (see
   make-lastmod.js). The same date the sitemap gives, now also in the page's
   own schema, where Google reads freshness for a result. A page not in the
   file yet (new this build) gets nothing rather than a guess. */
const LASTMOD_FILE = path.join(__dirname, "..", "data", "lastmod.json");
const LASTMOD = fs.existsSync(LASTMOD_FILE) ? JSON.parse(fs.readFileSync(LASTMOD_FILE, "utf8")) : {};
const DATED = new Set(["WebPage", "Article", "CollectionPage"]);
function withModified(ld, url) {
  const d = LASTMOD[url] && LASTMOD[url].d;
  if (!ld || !d) return ld;
  const doc = JSON.parse(ld);
  const node = Array.isArray(doc["@graph"]) ? doc["@graph"][0] : doc;
  if (!node || !DATED.has(node["@type"]) || node.dateModified) return ld;
  node.dateModified = d;
  return JSON.stringify(doc);
}

/* Picks the fullest title that still fits.
 *
 * Google truncates a result title at a pixel width that works out around 60-70
 * characters, and a title it considers unusable it simply rewrites — at which
 * point the wording is no longer ours. Rather than writing one short title for
 * every page and losing the detail where there is room for it, each generator
 * passes variants from fullest to barest and takes the first that fits.
 *
 * Some institution names genuinely exceed the budget on their own ("Louisiana
 * State University and Agricultural & Mechanical College"). Those fall through
 * to the shortest variant and are still too long; the alternative is truncating
 * an organisation's actual name, which is worse than a title Google trims. */
const TITLE_MAX = 65;
function fitTitle(variants) {
  return variants.find((t) => t.length <= TITLE_MAX) || variants[variants.length - 1];
}

/* Crumbs start with a capital: "Soup", not "soup". Google can show the trail
   in place of the URL in a result. */
const crumbName = (n) => n.charAt(0).toUpperCase() + n.slice(1);

/* A step whose page is parked is left out of the trail: every crumb but the
   last must be a page that exists. */
const liveTrail = (trail) => trail.filter((t, i) => i === trail.length - 1 || !isParked(t.url));

function breadcrumb(trail) {
  trail = liveTrail(trail);
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({
      "@type": "ListItem", position: i + 1, name: crumbName(t.name), item: t.url,
    })),
  };
}

/* Rendered above the h1 on every generated page. Gives each one a visible path
   back up its own hierarchy, which is both the crawl route to the hub pages and
   the thing a reader needs when they land three levels deep from a search. */
function crumbHtml(trail) {
  trail = liveTrail(trail);
  return `<p class="crumb">` + trail.map((t, i) =>
    i === trail.length - 1 ? esc(crumbName(t.name))
      : `<a href="${t.url.replace(ORIGIN, "") || "/"}">${esc(crumbName(t.name))}</a>`
  ).join(" &rsaquo; ") + `</p>`;
}

function emit(name, urls) {
  fs.mkdirSync(MANIFEST_DIR, { recursive: true });
  fs.writeFileSync(path.join(MANIFEST_DIR, `${name}.json`), JSON.stringify(urls));
}

function shellOrDie(who) {
  const src = path.join(BUILD, "index.html");
  if (!fs.existsSync(src)) {
    console.error(`${who}: build/index.html missing — did the build run?`);
    process.exit(1);
  }
  return fs.readFileSync(src, "utf8");
}

/* A card that leads to a place's own page. The link says what the page is, small, and then where: a bare "Fenway Park" told
   nobody that a list of restaurants is behind it, and two links in three between these pages were that (Dec 29, 2026). */
const placeCard = (href, name, meta, what = "Restaurants near") => `<li class="card"><a href="${href}"><span class="ss-pre">${what} </span>${esc(name)}</a>${meta ? `<span class="meta">${esc(meta)}</span>` : ""}</li>`;
/* When every listing was last gone through: open or not, and its hours. Said at the top of each page and again under "How we know". */
const CHECKED = ["Dec 2026", "December 2026"];

/* "Overture Maps Foundation, places release 2026-11-18.0" -> "November 2026":
   the month a data file's listings come from, for the note under a list. Each
   file says its own release, so a page never quotes another file's month. */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
  "October", "November", "December"];
function dataMonth(source) {
  const m = /release (\d{4})-(\d{2})/.exec(source || "");
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "2026";
}

/* A town and state, spelled one way, to look its city page up by. New York's boroughs are New York: by distance alone LaGuardia's
   city page was West New York, New Jersey (Dec 29, 2026). */
const IN_NEW_YORK = /^(?:queens|brooklyn|(?:the )?bronx|staten island|manhattan|jamaica|flushing|long island city|astoria|bayside|riverdale|forest hills|elmhurst|corona|rockaway park|far rockaway)$/i;
const townKey = (name, st) => (st === "NY" && IN_NEW_YORK.test(name) ? "new york|NY" : `${name.toLowerCase().replace(/\./g, "").replace(/^saint /, "st ").replace(/^sainte /, "ste ")}|${st}`);

module.exports = {
  townKey,
  placeCard, CHECKED, BUILD, ORIGIN, MANIFEST_DIR, NOINDEX, isNoindexed, PARKED, MERGED, isParked, campusList,
  esc, slugify, render, breadcrumb, crumbHtml, emit, shellOrDie, fitTitle, dataMonth,
};
