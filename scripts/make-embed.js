/* /embed/ — the Savor Scout map that anyone can put on their own site.
 *
 * WHY IT EXISTS
 * A student paper, a campus club, a hotel near a stadium or a conference page
 * all want "where to eat nearby" on their own page. The map gives them that
 * in one paste, and the snippet carries a plain "Map by Savor Scout" line
 * outside the frame, linking to the place's page. A site owner may delete the
 * line; it is a credit, not a condition.
 *
 * WHAT IT WRITES
 *   build/embed/frame.html             the map itself (scripts/embed/frame.html); every
 *                                      /embed/<kind>/<slug> URL serves it (vercel.json)
 *   build/embed/d/<kind>/<slug>.json   one small file per campus, venue and city
 *   build/embed/index.json             the list the builder page searches
 *   build/embed/index.html             the builder: pick a place, preview, copy the code
 *
 * Everything is static: a map costs one HTML file and one JSON file from the
 * CDN, no API calls and nothing from anyone else's server, so it stays fast
 * and free however many sites use it.
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, isParked } = require("./lib/page");
const { CAMPUSES } = require("./lib/campuses");

const WHO = "make-embed";
const DATA = path.join(__dirname, "data");
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));
const CITY = read("city-stats.json").cities;
const { AROUND, aroundFor } = require("./lib/around");
const VENUES = read("near-points.json");
const CITIES = read("us-cities.json");

/* What a venue is called under its name: "Stadium", "Airport". */
const { KINDS } = require("./lib/kinds");
const KIND = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label]));

const shell = shellOrDie(WHO);
const OUT = path.join(BUILD, "embed");
for (const k of ["campus", "near", "eat"]) fs.mkdirSync(path.join(OUT, "d", k), { recursive: true });
fs.copyFileSync(path.join(__dirname, "embed", "frame.html"), path.join(OUT, "frame.html"));

/* The places the page itself lists, fewest minutes on foot first: [name, kind, street, lat, lng, miles, minutes on foot]. A mile around,
   or three where a mile holds next to nothing. The minutes follow streets and paths; -1 is no way through on foot. */
function around(key) {
  const A = aroundFor(key);
  if (!A) return null;
  const within = (r) => A.list.filter((p) => p.mi <= r).sort((a, b) => a.mi - b.mi), r = within(1).length >= 5 ? 1 : 3, first = within(99)[0];
  const foot = (p) => (p.w === null ? 999 : p.w), shown = within(r).slice(0, 60).sort((a, b) => foot(a) - foot(b) || a.mi - b.mi);
  return { w: A.w[1], r, c: A.m[r === 1 ? 1 : 2], near: first ? Math.round(first.mi * 100) / 100 : -1, p: shown.map((p) => [p.n, p.c || "", p.st, p.lat, p.lng, Math.round(p.mi * 100) / 100, p.w === null ? -1 : p.w]) };
}
const index = [];
/* Index row: [kind, slug, name, where, weight, other names]. Weight puts the
   place most people mean first: "texas a&m" is College Station. */
function put(kind, slug, rec, label, weight, aka) {
  /* A parked place (data/parked.json) has no page for the credit to link to,
     so it is not offered in the builder. */
  if (isParked(`/${kind}/${slug}`)) return;
  fs.writeFileSync(path.join(OUT, "d", kind, `${slug}.json`), JSON.stringify(rec));
  index.push([kind, slug, rec.n, label, weight, aka || ""]);
}

for (const c of CAMPUSES) {
  const a = around(`campus/${c.s}`);
  if (!a) continue;
  put("campus", c.s, {
    n: c.n, s: `${c.c}, ${c.r}`, u: `/campus/${c.s}`, lat: c.lat, lng: c.lng,
    w: a.w, r: a.r, c: a.c, near: a.near, p: a.p,
  }, `${c.c}, ${c.r}`, c.sz || 1, [c.a, c.ipeds, ...(c.al || [])].filter(Boolean).join(" "));
}
for (const v of VENUES) {
  const a = around(`near/${v.s}`);
  if (!a) continue;
  put("near", v.s, {
    n: v.n, s: `${KIND[v.k] || "Venue"} · ${v.c}, ${v.r}`, u: `/near/${v.s}`, lat: v.lat, lng: v.lng,
    w: a.w, r: a.r, c: a.c, near: a.near, p: a.p,
  }, `${KIND[v.k] || "Venue"} · ${v.c}, ${v.r}`, 3, [...(v.short || []), v.code, v.teams].filter(Boolean).join(" "));
}
for (const c of CITIES) {
  const a = around(`eat/${c.s}`), C = CITY[c.s];
  if (!a || !C) continue;
  put("eat", c.s, {
    n: `Downtown ${c.c}`, s: `City center · ${c.c}, ${c.r}`, u: `/eat/${c.s}`, lat: c.lat, lng: c.lng,
    w: a.w, r: a.r, c: C.n, all: 1, near: a.near, p: a.p,
  }, `City center · ${c.c}, ${c.r}`, c.p > 1e6 ? 6 : c.p > 3e5 ? 4 : 2, c.c);
}
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));

/* ---------- the builder page ---------- */

const url = `${ORIGIN}/embed/`;
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const trail = [HOME, { name: "Embed a map", url }];
const title = "Free Embeddable Map of Places to Eat Near Any Campus or Venue";
const desc = `Put a free map of places to eat on your website: any of ${index.length.toLocaleString("en-US")} US campuses, stadiums, airports, hospitals and city centers. One paste, light or dark, fits any page.`;
const SAMPLE = "campus/university-of-michigan-ann-arbor";

const body = `      ${crumbHtml(trail)}
      <h1>Put a map of places to eat on your site</h1>
      <p class="lede">A free map of the restaurants, cafés and quick bites around any of ${index.length.toLocaleString("en-US")} US campuses, stadiums, arenas, airports, hospitals and city centers. Paste one snippet into your page, newsletter or blog. It fits any width, follows light and dark mode, and needs no sign-up.</p>

      <div class="emb">
        <label class="emb__lab" for="emb-q">Which place?</label>
        <div class="emb__find">
          <input id="emb-q" class="ss-find__q" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="A college, stadium, airport, hospital or city" aria-controls="emb-res" aria-expanded="false">
          <ul id="emb-res" class="emb__res" role="listbox" hidden></ul>
        </div>
        <div class="emb__opts">
          <div class="seg" id="emb-theme" role="radiogroup" aria-label="Theme"><span class="seg__l">Theme</span><button type="button" role="radio" data-v="" aria-checked="true">Auto</button><button type="button" role="radio" data-v="dark" aria-checked="false">Dark</button><button type="button" role="radio" data-v="light" aria-checked="false">Light</button></div>
          <div class="seg" id="emb-h" role="radiogroup" aria-label="Height"><span class="seg__l">Height</span><button type="button" role="radio" data-v="440" aria-checked="false">Short</button><button type="button" role="radio" data-v="560" aria-checked="true">Medium</button><button type="button" role="radio" data-v="680" aria-checked="false">Tall</button></div>
          <div class="seg" id="emb-w" role="radiogroup" aria-label="Preview width"><span class="seg__l">Preview</span><button type="button" role="radio" data-v="390" aria-checked="false">Phone</button><button type="button" role="radio" data-v="640" aria-checked="false">Column</button><button type="button" role="radio" data-v="" aria-checked="true">Full</button></div>
        </div>
        <div class="emb__prev" id="emb-prev"><iframe id="emb-frame" src="/embed/${SAMPLE}" title="Map preview" loading="lazy" style="width:100%;height:560px;border:0;border-radius:16px"></iframe></div>
        <label class="emb__lab" for="emb-code">Copy this into your page</label>
        <textarea id="emb-code" class="emb__code" rows="5" readonly spellcheck="false"></textarea>
        <p class="emb__row"><button id="emb-copy" class="ss-btn emb__copy" type="button">Copy code</button><span id="emb-ok" class="emb__ok" role="status"></span></p>
      </div>
      <style>
        .emb{margin:4px 0 26px;padding:18px;border-radius:22px;border:1px solid var(--line-warm);
          background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.02))}
        .emb__lab{display:block;margin:0 0 8px;font-size:14px;font-weight:600;color:var(--ink)}
        .emb__find{position:relative;margin:0 0 12px}
        .emb__find .ss-find__q{width:100%}
        .emb__res{position:absolute;left:0;right:0;top:calc(100% + 8px);z-index:5;list-style:none;margin:0;padding:6px;overflow:hidden;
          border-radius:16px;border:1px solid var(--line);background:#14101d;box-shadow:0 18px 50px rgba(0,0,0,.5)}
        .emb__res li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 12px;align-items:center;margin:0;padding:10px 12px;border-radius:12px;cursor:pointer;
          font-size:15px;line-height:1.3;color:var(--ink)}
        .emb__res li .k{grid-row:span 2;align-self:center;min-width:64px;text-align:center;padding:3px 9px;border-radius:999px;font:600 11px/1.4 'IBM Plex Mono',ui-monospace,monospace;
          color:#ffd9a8;background:rgba(255,158,31,.12);border:1px solid rgba(255,158,31,.25)}
        .emb__res li .n{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .emb__res li small{display:block;color:var(--mid);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .emb__res li.none{display:block;color:var(--soft);cursor:default}
        .emb__res li[aria-selected=true],.emb__res li:hover{background:rgba(255,158,31,.12)}
        .emb__opts{display:flex;flex-wrap:wrap;gap:10px 14px;margin:0 0 16px}
        .seg{display:inline-flex;align-items:center;gap:2px;padding:4px;border-radius:999px;border:1px solid var(--line);background:rgba(7,5,11,.55)}
        .seg__l{padding:0 8px 0 10px;font:500 12.5px 'IBM Plex Mono',ui-monospace,monospace;color:var(--mid)}
        .seg button{min-height:36px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--soft);font:500 14px inherit;font-family:inherit;cursor:pointer}
        .seg button:hover{color:var(--ink)}
        .seg button[aria-checked=true]{background:var(--hot);color:var(--void);font-weight:700;box-shadow:0 4px 16px rgba(255,95,31,.3)}
        .seg button:focus-visible{outline:2px solid var(--saffron);outline-offset:2px}
        .emb__prev{margin:0 auto 16px;max-width:100%;transition:width .3s ease}
        .emb__code{width:100%;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(7,5,11,.7);color:#ffd9a8;
          font:12.5px/1.5 'IBM Plex Mono',ui-monospace,monospace;resize:vertical}
        .ss-static .emb__row{display:flex;align-items:center;gap:12px;margin:10px 0 0}
        .emb__copy{padding:11px 22px;font-size:15px}
        .emb__ok{font-size:14px;color:var(--soft)}
      </style>
      <script>
      (function () {
        var ORIGIN = ${JSON.stringify(ORIGIN)};
        var q = document.getElementById("emb-q"), res = document.getElementById("emb-res"), frame = document.getElementById("emb-frame");
        /* Segmented controls: one pressed button per group, its data-v the value. */
        function seg(id) {
          var g = document.getElementById(id), o = { value: "" };
          var bs = [].slice.call(g.querySelectorAll("button"));
          bs.forEach(function (b) {
            if (b.getAttribute("aria-checked") === "true") o.value = b.dataset.v;
            b.addEventListener("click", function () {
              bs.forEach(function (x) { x.setAttribute("aria-checked", x === b ? "true" : "false"); });
              o.value = b.dataset.v; update();
            });
          });
          return o;
        }
        var code = document.getElementById("emb-code"), th = seg("emb-theme"), hh = seg("emb-h"), pw = seg("emb-w");
        var prev = document.getElementById("emb-prev"), KIND = { campus: "Campus", near: "Venue", eat: "City" };
        var idx = null, cur = { key: ${JSON.stringify(SAMPLE)}, name: "University of Michigan-Ann Arbor", page: "/campus/university-of-michigan-ann-arbor" }, sel = -1, shown = [];
        var PAGE = { campus: "/campus/", near: "/near/", eat: "/eat/" };
        var from = new URLSearchParams(location.search).get("p");
        function load() { if (idx) return Promise.resolve(idx); return fetch("/embed/index.json").then(function (r) { return r.json(); }).then(function (j) { idx = j; return j; }); }
        function norm(s) { return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
        function pick(r) {
          cur = { key: r[0] + "/" + r[1], name: r[2], page: PAGE[r[0]] + r[1] };
          q.value = r[2]; close(); update();
        }
        function close() { res.hidden = true; q.setAttribute("aria-expanded", "false"); sel = -1; }
        function search() {
          var t = norm(q.value); if (t.length < 2) return close();
          load().then(function (ix) {
            var words = t.split(" ");
            shown = ix.filter(function (r) { var h = norm(r[2] + " " + r[3] + " " + r[5]); return words.every(function (w) { return h.indexOf(w) >= 0; }); })
              .sort(function (a, b) { return (norm(a[2]).indexOf(t) === 0 ? 0 : 1) - (norm(b[2]).indexOf(t) === 0 ? 0 : 1) || b[4] - a[4] || a[2].length - b[2].length; }).slice(0, 7);
            res.innerHTML = "";
            shown.forEach(function (r, i) {
              var li = document.createElement("li"); li.setAttribute("role", "option"); li.id = "emb-o" + i;
              var k = document.createElement("span"); k.className = "k"; k.textContent = KIND[r[0]];
              var n = document.createElement("span"); n.className = "n"; n.textContent = r[2];
              var s = document.createElement("small"); s.textContent = r[3];
              li.appendChild(k); li.appendChild(n); li.appendChild(s);
              li.addEventListener("mousedown", function (e) { e.preventDefault(); pick(r); });
              res.appendChild(li);
            });
            if (!shown.length) { var li = document.createElement("li"); li.className = "none"; li.textContent = "No match. Try a shorter name."; res.appendChild(li); }
            res.hidden = false; q.setAttribute("aria-expanded", "true");
          });
        }
        q.addEventListener("input", search);
        q.addEventListener("focus", load);
        q.addEventListener("blur", function () { setTimeout(close, 120); });
        q.addEventListener("keydown", function (e) {
          if (res.hidden || !shown.length) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
            [].forEach.call(res.children, function (li, i) { li.setAttribute("aria-selected", i === sel ? "true" : "false"); });
            q.setAttribute("aria-activedescendant", "emb-o" + sel);
          } else if (e.key === "Enter") { e.preventDefault(); pick(shown[Math.max(sel, 0)]); }
          else if (e.key === "Escape") close();
        });
        function esc(s) { return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
        function update() {
          var src = ORIGIN + "/embed/" + cur.key + (th.value ? "?theme=" + th.value : "");
          frame.src = src.replace(ORIGIN, "");
          frame.style.height = hh.value + "px";
          prev.style.width = pw.value ? pw.value + "px" : "100%";
          code.value = '<iframe src="' + src + '" title="Places to eat near ' + esc(cur.name) + '" width="100%" height="' + hh.value +
            '" style="border:0;border-radius:16px;max-width:900px" loading="lazy"></iframe>\\n' +
            '<p style="margin:6px 0 0;font-size:13px">Map by <a href="' + ORIGIN + cur.page + '" rel="nofollow">Savor Scout</a></p>';
        }
        document.getElementById("emb-copy").addEventListener("click", function () {
          var ok = document.getElementById("emb-ok");
          (navigator.clipboard ? navigator.clipboard.writeText(code.value) : Promise.reject()).then(function () { ok.textContent = "Copied. Paste it into your page."; },
            function () { code.select(); ok.textContent = "Press Ctrl+C (or Cmd+C) to copy."; });
        });
        if (from && /^(campus|near|eat)\\/[a-z0-9-]+$/.test(from)) {
          load().then(function (ix) { var r = ix.find(function (x) { return x[0] + "/" + x[1] === from; }); if (r) pick(r); });
        }
        update();
      })();
      </script>

      <h2>Where it works</h2>
      <p>Anywhere that accepts an embed or HTML: WordPress (Custom HTML block), Squarespace (Code block), Wix (Embed code), Webflow (Embed), Ghost (HTML card), Notion (paste the map link, then choose Embed), Google Sites (Embed, By URL) and plain HTML. On a site that only takes a link, the map link opens on its own.</p>
      <ul>
        <li><strong>Student papers and campus groups</strong>: where to eat near campus, for orientation guides and visit-day pages.</li>
        <li><strong>Hotels, venues and event pages</strong>: food within walking distance of a stadium, a convention center or a hospital.</li>
        <li><strong>Newsletters and local blogs</strong>: a city-center map beside your own picks.</li>
      </ul>

      <h2>What's on the map</h2>
      <p>Up to 60 of the closest places to eat, with the minutes on foot to each along real streets, grouped into coffee and sweets, quick bites, world food, and American and grill spots, which readers can filter. Tap a place to open it in Google Maps. The rings are miles in a straight line. Only places <a href="/about/data">something shows to be open</a> are on it, the same ones our pages list, and the map updates when we refresh the data. Places are from <a href="https://overturemaps.org/" rel="noopener">Overture Maps</a>, streets &copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>.</p>
      <p>The map loads only from savorscout.net: no ads, no cookies, no tracking scripts, nothing from other companies. The code includes a short credit line under the map, linking to the place's page on Savor Scout. It's appreciated, not required.</p>

      <h2>Questions</h2>
      <div class="faq">
        <h3>Is it free?</h3>
        <p>Yes, for any site, personal or commercial. There's no key and no limit.</p>
        <h3>My place isn't listed. Can I add it?</h3>
        <p>The map covers every US college campus on Savor Scout, ${index.filter((r) => r[0] === "near").length.toLocaleString("en-US")} venues and ${index.filter((r) => r[0] === "eat").length.toLocaleString("en-US")} cities. A place we could not confirm is open is left off. Where the numbers come from: <a href="/about/data">our sources</a>.</p>
        <h3>Can I change the colors?</h3>
        <p>Add <code>&amp;accent=</code> and a hex color to the map link (for example <code>?accent=00539b</code> for your school blue), <code>?theme=light</code> or <code>?theme=dark</code> to fix the theme, or <code>?bg=transparent</code> to let your page show through.</p>
      </div>
      <hr>
      <p><a href="/data/">Open data</a> &middot; <a href="/campus/">Restaurants near every campus</a> &middot; <a href="/near/">Stadiums, airports &amp; more</a></p>
`;

const ld = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "Savor Scout embeddable food map",
      url,
      description: desc,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    },
    breadcrumb(trail),
  ],
});
fs.writeFileSync(path.join(OUT, "index.html"), render(shell, { title, desc, url, body, ld, who: WHO }));
emit("embed", [{ loc: url, pri: "0.7", freq: "monthly" }]);
console.log(`${WHO}: ${index.length} maps (${index.filter((r) => r[0] === "campus").length} campuses, ${index.filter((r) => r[0] === "near").length} venues, ${index.filter((r) => r[0] === "eat").length} cities)`);
