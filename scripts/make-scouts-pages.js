/* The Scouts program: students share their campus's food facts with a link
 * of their own, and unlock perks as real people open it.
 *
 * WRITES
 *   build/scouts/index.html    /scouts: sign up, then the scout's dashboard
 *   build/scouts/profile.html  /scouts/<handle>: a verified Campus Food Lead
 *   build/scouts/ref.js        on every page: counts visits from scout links,
 *                              shows a campus's Food Lead, tags a scout's shares
 *   build/scouts/scouts.js, build/scouts/profile.js
 *
 * The database side is backend/migrations/004_scouts.sql (Supabase). Runs
 * after make-cards (the dashboard draws the campus card).
 */
const fs = require("fs");
const path = require("path");
const { BUILD, ORIGIN, render, shellOrDie, emit, esc } = require("./lib/page");

const WHO = "make-scouts-pages";
const shell = shellOrDie(WHO);
const OUT = path.join(BUILD, "scouts");
fs.mkdirSync(OUT, { recursive: true });

/* The public Supabase address and key, from the app's own client. */
const client = fs.readFileSync(path.join(__dirname, "..", "src", "supabaseClient.js"), "utf8");
const SB = (client.match(/supabaseUrl\s*=\s*"([^"]+)"/) || [])[1];
const KEY = (client.match(/supabaseKey\s*=\s*"([^"]+)"/) || [])[1];
if (!SB || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(SB) || !KEY || !/^sb_publishable_/.test(KEY)) {
  console.error(`${WHO}: could not read the public Supabase URL and key from src/supabaseClient.js`);
  process.exit(1);
}
const SRC = path.join(__dirname, "scouts");
fs.writeFileSync(path.join(OUT, "ref.js"),
  fs.readFileSync(path.join(SRC, "ref.js"), "utf8").replace("__SUPABASE_URL__", SB).replace("__SUPABASE_KEY__", KEY));
for (const f of ["scouts.js", "profile.js"]) fs.copyFileSync(path.join(SRC, f), path.join(OUT, f));

const sites = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "deal-sources.json"), "utf8"));
const nSites = sites.sites.length;
const nCampusCards = fs.readdirSync(path.join(BUILD, "card", "d")).length;
const round = (n, to) => Math.floor(n / to) * to;

const CSS = `<style>
  .sc-app{position:relative;margin:22px 0 6px;padding:22px;border-radius:22px;background:linear-gradient(180deg,rgba(26,22,38,.92),rgba(19,16,28,.92));
    border:1px solid var(--line-warm);box-shadow:0 30px 80px -40px rgba(255,46,136,.45)}
  .sc-app:before{content:"";position:absolute;inset:-1px;border-radius:22px;padding:1px;background:var(--hot);opacity:.55;pointer-events:none;
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
  .sc-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}
  .sc-form label{display:flex;flex-direction:column;gap:6px;font-size:13.5px;font-weight:600;color:var(--soft)}
  .sc-form input{height:48px;padding:0 14px;border-radius:12px;border:1px solid rgba(253,248,242,.14);background:rgba(7,5,11,.6);color:var(--ink);font:inherit;font-size:16px}
  .sc-form input:focus{outline:2px solid var(--saffron);outline-offset:1px;border-color:transparent}
  .sc-wide{grid-column:1/-1}
  .sc-form details{grid-column:1/-1;font-size:14px;color:var(--soft)}
  .sc-form details summary{cursor:pointer;width:max-content;max-width:100%}
  .sc-form details[open]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px}
  .sc-form details[open] summary{grid-column:1/-1}
  .sc-preview{grid-column:1/-1;margin:0;padding:12px 14px;border-radius:12px;background:rgba(255,200,87,.07);border:1px dashed var(--line-warm);
    font:13.5px 'IBM Plex Mono',ui-monospace,monospace;color:var(--soft);overflow-wrap:anywhere}
  .sc-preview b{color:var(--saffron);font-weight:600}
  .sc-submit{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:14px}
  .sc-submit .ss-btn{padding:15px 30px;font-size:16.5px}
  .sc-err{grid-column:1/-1;margin:0;padding:10px 14px;border-radius:10px;background:rgba(255,46,136,.12);color:#ffd1e6;font-size:14.5px}
  .sc-fine{font-size:13.5px;color:var(--mid);line-height:1.5;margin:8px 0 0}
  .sc-dash{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
  .sc-app [hidden]{display:none!important}
  .sc-dash__head{display:flex;flex-direction:column;gap:6px}
  .sc-dash__h{margin:0;font-size:clamp(24px,4vw,32px);font-weight:700;color:var(--ink);line-height:1.15}
  .sc-dash__s{margin:0;color:var(--soft)}
  .sc-badge{align-self:flex-start;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;
    background:rgba(255,255,255,.08);color:var(--ink);border:1px solid rgba(255,255,255,.16)}
  .sc-badge--t2{background:rgba(255,200,87,.14);color:var(--saffron);border-color:var(--line-warm)}
  .sc-badge--t3{background:var(--hot);color:#1a0a00;border:0}
  .sc-box{margin:0;padding:16px;border-radius:16px;background:rgba(7,5,11,.45);border:1px solid var(--line)}
  .sc-box__h{margin:0 0 10px;font-weight:700;color:var(--ink);font-size:15.5px;display:flex;flex-wrap:wrap;align-items:baseline;gap:8px}
  .sc-big{font-size:26px;color:var(--saffron)}
  .sc-link{display:flex;gap:8px}
  .sc-link input{flex:1;min-width:0;height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(253,248,242,.14);background:rgba(7,5,11,.6);
    color:var(--ink);font:13.5px 'IBM Plex Mono',ui-monospace,monospace}
  .sc-btn{display:inline-flex;align-items:center;justify-content:center;height:42px;padding:0 16px;border-radius:999px;border:1px solid rgba(253,248,242,.16);
    background:rgba(255,255,255,.05);color:var(--ink);font:inherit;font-size:14.5px;font-weight:600;cursor:pointer;text-decoration:none}
  .ss-static a.sc-btn{color:var(--ink);text-decoration:none}
  .sc-btn:hover{border-color:var(--link)}
  .sc-btn--hot,.ss-static a.sc-btn--hot{background:var(--hot);border:0;color:#1a0a00}
  .sc-btn:disabled{opacity:.6;cursor:default}
  .sc-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .sc-msgs{display:grid;gap:8px}
  .sc-msg{text-align:left;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--text);
    font:inherit;font-size:14.5px;line-height:1.45;cursor:pointer}
  .sc-msg[aria-checked=true]{border-color:var(--saffron);background:rgba(255,200,87,.08);color:var(--ink)}
  .sc-cardbox{display:grid;grid-template-columns:150px minmax(0,1fr);gap:16px;align-items:center}
  .sc-story{width:150px;height:auto;border-radius:12px;box-shadow:0 14px 30px -14px rgba(0,0,0,.8)}
  .sc-bar{margin:12px 0 0}
  .sc-bar__top{display:flex;justify-content:space-between;gap:10px;font-size:14px;color:var(--soft)}
  .sc-bar__top b{color:var(--ink);white-space:nowrap}
  .sc-bar__track{height:10px;margin-top:6px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden}
  .sc-bar__track i{display:block;height:100%;border-radius:99px;background:var(--hot);min-width:4px;transition:width .6s}
  .sc-bar--done .sc-bar__top b{color:var(--saffron)}
  .sc-lock{font-size:12px;font-weight:600;color:var(--mid)}
  .sc-app .sc-deals{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
  .sc-deals li{padding:12px 14px;border-radius:12px;background:rgba(255,255,255,.03);border:1px solid var(--line);overflow-wrap:anywhere}
  .sc-deal__top{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:6px}
  .sc-deals q{display:block;color:var(--ink);font-size:15px;line-height:1.5}
  .sc-deals .sc-fine a{white-space:nowrap}
  .sc-chip{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;background:rgba(255,255,255,.08);color:var(--soft)}
  .sc-chip--student,.sc-chip--verified{background:rgba(124,246,160,.14);color:#9ff5c0}
  .sc-chip--bogo,.sc-chip--free{background:rgba(255,200,87,.15);color:var(--saffron)}
  .sc-chip--new{background:var(--hot);color:#1a0a00}
  .sc-chip--failed{background:rgba(255,46,136,.14);color:#ffb3d4}
  .sc-inline{display:flex;gap:8px;margin-top:10px}
  .sc-inline input{flex:1;min-width:0;height:44px;padding:0 12px;border-radius:10px;border:1px solid rgba(253,248,242,.14);background:rgba(7,5,11,.6);color:var(--ink);font:inherit;font-size:15px}
  .sc-inline--2{flex-wrap:wrap}
  .sc-inline--2 input{flex:1 1 180px}
  .sc-note{margin:8px 0 0;font-size:14px;color:var(--saffron)}
  .sc-note:empty{display:none}
  .ss-static .sc-links{margin:10px 0 0;padding:0;list-style:none;font-size:13.5px;color:var(--soft);overflow-wrap:anywhere}
  .sc-links li{margin:6px 0}
  .sc-links__why{display:block;margin-top:3px;font-size:12.5px;color:var(--soft);opacity:.85}
  .sc-more summary{cursor:pointer;font-weight:600;color:var(--ink)}
  .sc-linkbtn{border:0;background:none;padding:0;color:var(--link);font:inherit;font-size:14px;cursor:pointer;text-decoration:underline}
  .ss-static ul.sc-tiers,.sc-tiers{list-style:none;margin:16px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;counter-reset:t}
  .sc-tiers>li{position:relative;overflow-wrap:break-word;padding:18px 18px 16px;border-radius:18px;background:var(--card);border:1px solid var(--line)}
  .sc-tiers>li:before{counter-increment:t;content:"Tier " counter(t);display:inline-block;margin-bottom:10px;padding:3px 10px;border-radius:999px;
    font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;background:rgba(255,255,255,.08);color:var(--soft)}
  .sc-tiers>li:last-child{border-color:transparent;background:linear-gradient(var(--card),var(--card)) padding-box,var(--hot) border-box;border:1px solid transparent}
  .sc-tiers>li:last-child:before{background:var(--hot);color:#1a0a00}
  .sc-tiers h3{margin:0 0 4px;font-size:19px;color:var(--ink)}
  .sc-tiers .sc-when{margin:0 0 10px;color:var(--saffron);font-weight:600;font-size:14.5px}
  .sc-tiers ul{margin:0;padding-left:18px;list-style:disc;color:var(--text);font-size:14.5px;line-height:1.55}
  .sc-tiers ul li{margin:3px 0}
  #sc-profile{min-height:120px;opacity:.001;transition:opacity .3s}
  #sc-profile.on{opacity:1}
  .sc-prof__who{font-size:17px;color:var(--soft)}
  .ss-static .sc-prof__stats{list-style:none;margin:0 0 18px;padding:0;display:flex;flex-wrap:wrap;gap:10px}
  .sc-prof__stats li{padding:10px 14px;border-radius:12px;background:var(--card);border:1px solid var(--line);color:var(--soft)}
  .sc-prof__stats b{color:var(--ink)}
  @media (max-width:760px){
    .sc-app{padding:16px;margin-left:-4px;margin-right:-4px}
    .sc-form,.sc-form details[open]{grid-template-columns:minmax(0,1fr)}
    .sc-tiers{grid-template-columns:minmax(0,1fr)}
    .sc-cardbox{grid-template-columns:110px minmax(0,1fr);gap:12px}
    .sc-story{width:110px}
    .sc-link,.sc-inline{flex-wrap:wrap}
    .sc-link input,.sc-inline input{flex-basis:100%}
  }
</style>`;

const title = "Become Your Campus's Food Scout | Savor Scout";
const desc = "Share food facts about your campus with your own link. At 5 friends you unlock a weekly deals feed, at 25 you become the Campus Food Lead. Free.";
const url = `${ORIGIN}/scouts`;

const body = `      <h1>Be your campus's Food Scout</h1>
      <p class="lede">Get your own link to your campus's food page, share facts almost no other campus can claim, and unlock perks as friends open it: a weekly deals feed at 5, Campus Food Lead at 25.</p>
${CSS}
      <div class="sc-app" id="sc-app">
        <form class="sc-form" id="sc-form" novalidate>
          <label>Your name<input name="name" required maxlength="60" autocomplete="name"></label>
          <label>Your handle<input name="handle" required maxlength="24" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="letters, numbers, _"></label>
          <label>Email<input name="email" type="email" required maxlength="254" autocomplete="email"></label>
          <label>Your campus<input name="campus" list="sc-campuses" required autocomplete="off" placeholder="Start typing your school"></label>
          <datalist id="sc-campuses"></datalist>
          <details><summary>Run a club, Discord or group chat? Add it (optional)</summary>
            <label>Club or group name<input name="club_name" maxlength="60" autocomplete="off"></label>
            <label>Its link<input name="club_url" maxlength="300" autocomplete="off" placeholder="discord.gg/yourgroup"></label>
          </details>
          <p class="sc-preview" id="sc-preview" aria-live="polite"></p>
          <p class="sc-err" id="sc-err" role="alert" hidden></p>
          <div class="sc-submit"><button class="ss-btn" type="submit">Get my link</button>
            <span class="sc-fine">Free. Your link works the moment you sign up.</span></div>
          <p class="sc-fine sc-wide">We use your email only for the Scouts program, never share or sell it, and never show it. Only a verified Campus Food Lead's name, handle and club link are ever public.</p>
        </form>
        <div class="sc-dash" id="sc-dash" hidden></div>
        <noscript><p>The sign-up needs JavaScript. Turn it on and reload this page.</p></noscript>
      </div>
      <script src="/card/card.js" defer></script>
      <script src="/scouts/scouts.js" defer></script>

      <h2>How it works</h2>
      <ol class="sc-tiers">
        <li><h3>Food Scout</h3><p class="sc-when">The moment you sign up</p>
          <ul><li>Your own link to your campus's food page</li><li>Ready-to-send messages for group chats</li><li>Your campus's food card for your story</li></ul></li>
        <li><h3>Deals</h3><p class="sc-when">5 friends open your link</p>
          <ul><li>A weekly feed of student discounts, 2-for-1s, freebies and specials near campus</li><li>Your own Scout card, with your handle on it</li></ul></li>
        <li><h3>Campus Food Lead</h3><p class="sc-when">25 friends, or one campus link</p>
          <ul><li>A verified profile at savorscout.net/<wbr>scouts/<wbr>you</li><li>Your name on your campus's page</li><li>New deals two days before everyone else</li><li>Your club or Discord featured on the campus page</li></ul></li>
      </ol>

      <h2>What counts as a share</h2>
      <p>A share counts when someone opens your link and stays on the page for a few seconds. Copying the link, clicking it yourself, link previews in chats and search engine bots don't count. Each phone or laptop counts once, so the number on your dashboard is real people.</p>
      <p>The other way to Campus Food Lead: get a campus newspaper, newsletter, club website or student org page to link to SavorScout, then paste that page's address on your dashboard. We check it within a day.</p>

      <h2>Where the deals come from</h2>
      <p>Every week we check the websites of about ${round(nSites, 1000).toLocaleString("en-US")} places to eat within a mile of ${round(nCampusCards, 100).toLocaleString("en-US")}+ campuses, looking for student discounts, buy-one-get-one offers, freebies and specials. Each deal is the restaurant's own words, shown with a link to the page we found it on and the date we checked. Deals change, so check with the place before you go.</p>

      <h2>Questions</h2>
      <p><b>Does it cost anything?</b> No. There's nothing to buy and nothing to pay, ever.</p>
      <p><b>Can I be a Scout for any campus?</b> Any campus with a SavorScout page. Pick yours from the list as you type.</p>
      <p><b>What do you do with my email?</b> Only Scouts program messages. It's never shown, shared or sold. You can delete your Scout account from your dashboard at any time, and everything we recorded about you goes with it.</p>
      <p><b>How do I get back to my dashboard on another device?</b> Your dashboard has a private link. Open it on the other device.</p>
      <p><b>I run a restaurant. How do I keep my site out of the deals check?</b> Our checker is called SavorScoutBot. It reads your public pages about once a week and follows robots.txt, so adding <code>User-agent: SavorScoutBot</code> and <code>Disallow: /</code> to your robots.txt stops it, and your deals come off SavorScout at the next weekly check.</p>
      <hr>
      <p><a href="/campus/">Find your campus</a> &middot; <a href="/rankings/">College food rankings</a> &middot; <a href="/data/">The open dataset</a></p>`;

const ld = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: "Campus Food Scouts", description: desc, url });
const html = render(shell, { title, desc, url, body, ld, who: WHO, share: false });
fs.writeFileSync(path.join(OUT, "index.html"), html);

/* The profile shell: filled in by profile.js from the database. Not indexed
   (its content is one database row, and most handles have no public profile). */
const pbody = `      <h1>Campus Food Lead</h1>
${CSS}
      <div id="sc-profile" aria-live="polite"></div>
      <script src="/scouts/profile.js" defer></script>
      <hr>
      <p><a href="/scouts">Become a Food Scout</a> &middot; <a href="/campus/">Find your campus</a></p>`;
let phtml = render(shell, { title: "Campus Food Lead | Savor Scout", desc: "A verified SavorScout Campus Food Lead.", url: `${ORIGIN}/scouts/profile`, body: pbody,
  ld: JSON.stringify({ "@context": "https://schema.org", "@type": "ProfilePage", name: "Campus Food Lead" }), who: WHO, share: false });
phtml = phtml
  .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, "")
  .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/i, "")
  .replace("</head>", '<meta name="robots" content="noindex"></head>');
fs.writeFileSync(path.join(OUT, "profile.html"), phtml);

if (!/scouts\.js/.test(html) || !/sc-form/.test(html) || /__SUPABASE_/.test(fs.readFileSync(path.join(OUT, "ref.js"), "utf8"))) {
  console.error(`${WHO}: the Scouts page came out incomplete`);
  process.exit(1);
}
emit("scouts", [{ loc: url, pri: "0.7", freq: "weekly" }]);
console.log(`${WHO}: /scouts, the profile page and ref.js (${nSites.toLocaleString("en-US")} deal sources)`);
