/* Writes build/404.html, the page Vercel serves, with a real 404 status, for
 * any address that has no page.
 *
 * Until Nov 29 there was no such page: the Create React App preset answered
 * every unknown address with the homepage and a 200, so a mistyped or made-up
 * link ("/campus/not-a-school") looked to Google like a copy of the homepage
 * (a "soft 404"). vercel.json now sets the framework to none, which drops that
 * fallback, and this is what an address with no page gets instead: a plain
 * "not found", the search bar, and the ways into the site.
 *
 * Not in the sitemap and not indexed (noindex, no canonical). Every link is a
 * root-relative path, because the page is served at whatever address was asked.
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, render, shellOrDie } = require("./lib/page");

const WHO = "make-404";
const shell = shellOrDie(WHO);
const url = `${ORIGIN}/404`;
const title = "Page Not Found | Savor Scout";
const desc = "There is no page at this address. Find somewhere to eat, or start from the campus, city and venue guides.";

const body = `      <h1>Page not found</h1>
      <p class="lede">
        There's no page at this address. It may have been mistyped, or the link that brought you here is out of date.
      </p>
      <p><a class="cta" href="/">Find somewhere to eat &rarr;</a></p>

      <h2>Where to start</h2>
      <ul>
        <li><a href="/campus/">Restaurants near a college campus</a> — every place to eat around more than a thousand US campuses.</li>
        <li><a href="/eat/">Where to eat in a city</a> — a thousand US cities.</li>
        <li><a href="/near/">Restaurants near stadiums, theme parks, airports and more</a> — the places to eat around ${require("./data/near-points.json").length} venues, from landmarks and malls to zoos and casinos.</li>
        <li><a href="/food/">Food guides</a> — what to order and how to spot a good one.</li>
        <li><a href="/what-to-eat/">What to eat when&hellip;</a> — for a date, a group, a budget or a late night.</li>
      </ul>
      <hr>
      <p><a href="/">Savor Scout home</a> &middot; <a href="/rankings/">College food rankings</a> &middot;
         <a href="/diet/">Dietary guides</a></p>`;

const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: title, description: desc });

let html = render(shell, { title, desc, url, body, ld, who: WHO });
/* A not-found page names no address as its own and asks not to be indexed. */
html = html
  .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, "")
  .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/i, "")
  .replace("</head>", '<meta name="robots" content="noindex"></head>');
if (/rel="canonical"/.test(html) || !/name="robots" content="noindex"/.test(html)) {
  console.error(`${WHO}: canonical still present or noindex missing`);
  process.exit(1);
}
fs.writeFileSync(path.join(BUILD, "404.html"), html);
console.log(`${WHO}: wrote build/404.html (${html.length} bytes)`);
