/* A restaurant profile for the side column of a page: one place shown properly,
 * with a picture, its story, three dishes and how to get there. Sticky beside
 * the lists on a wide screen, and in the page's own flow, after the first
 * section, on a phone (lib/page.js, `side`).
 *
 * The words live in data/profiles.json and everything there comes from the
 * restaurant's published menu or a newspaper piece about it. Address and hours
 * are the page's own checked listing, so the card and the list can never
 * disagree. To change the picture, put the new one in public/img/<name>/ and
 * change `photo`. If a restaurant ever pays for its place here, set
 * `sponsored`: the card then says so and its link carries rel="sponsored".
 */
const { esc } = require("./page");
const { hoursLine, mapsLink, hoursLd } = require("./around");
const PROFILES = require("../data/profiles.json");

const phone = (d) => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;

/* `rows` are the page's places; the profile's own listing is found among them. */
function findListing(slug, rows) {
  const f = PROFILES[slug].find;
  return rows.find((p) => p.area === f.area && p.st === f.street && p.n.startsWith(PROFILES[slug].name)) || null;
}

function profileHtml(slug, rows) {
  const P = PROFILES[slug], p = findListing(slug, rows);
  if (!p) throw new Error(`profile ${slug}: its listing is not on this page's list`);
  const img = P.photo, rel = P.sponsored ? "sponsored noopener" : "noopener";
  const hours = p.h ? hoursLine(p.h).split(", ") : [];
  return `
    <article class="rp" id="${slug}" aria-labelledby="${slug}-name">
      <figure class="rp-pic">
        <img src="${img.dir}${img.small}" srcset="${img.dir}${img.small} 720w, ${img.dir}${img.large} 1200w" sizes="(max-width:1000px) 92vw, 360px" width="${img.w}" height="${img.h}" alt="${esc(img.alt)}" decoding="async">
      </figure>
      <p class="rp-tag">${P.sponsored ? "Sponsored profile" : "Restaurant profile"}</p>
      <div class="rp-in">
        <h2 class="rp-name" id="${slug}-name">${esc(P.name)}</h2>
        <p class="rp-flag" aria-hidden="true"><i></i><i></i><i></i></p>
        <p class="rp-kind">${esc(P.kind)}<br>${esc(P.where)}</p>
        ${P.story.map((s, i) => `<p class="rp-story${i ? "" : " rp-story--first"}">${esc(s)}</p>`).join("\n        ")}
        <h3 class="rp-h"><span>${esc(P.h)}</span></h3>
        <ol class="rp-dishes">
          ${P.dishes.map((d) => `<li>
            <img src="${img.dir}${d.img}" width="264" height="264" alt="${esc(d.alt)}" loading="lazy" decoding="async">
            <div>
              <h4>${esc(d.n)}</h4>
              <p class="rp-note">${esc(d.note)}</p>
              <p>${esc(d.d)}</p>
            </div>
          </li>`).join("\n          ")}
        </ol>
        <dl class="rp-facts">
          <div><dt>Find it</dt><dd>${esc(p.st)}, ${esc(p.loc)}</dd></div>
          ${hours.length ? `<div><dt>Open</dt><dd>${hours.map(esc).join("<br>")}</dd></div>` : ""}
          <div><dt>Call</dt><dd><a href="tel:+1${P.phone}">${phone(P.phone)}</a></dd></div>
        </dl>
        <p class="rp-go"><a class="ss-btn" href="${esc(mapsLink({ ...p, n: P.name }))}" target="_blank" rel="noopener">Get directions</a><a class="rp-web" href="${esc(P.web)}" target="_blank" rel="${rel}">Visit website</a></p>
        <p class="rp-fine">${img.credit ? `${esc(img.credit)} ` : ""}Dishes from its menu; hours read December 2026.</p>
      </div>
    </article>`;
}

/* On a phone the card comes after the first list, so a strip under the opening says it is there. Hidden beside the card itself. */
function stripHtml(slug) {
  const P = PROFILES[slug], img = P.photo;
  return `
      <p class="rp-strip"><a href="#${slug}"><img src="${img.dir}${P.dishes[0].img}" width="264" height="264" alt="" decoding="async"><span class="rp-strip__t">${P.sponsored ? "Sponsored profile" : "Restaurant profile"}</span><b>${esc(P.name)}</b><span class="rp-strip__s">${esc(P.dishes.map((d) => d.n.replace(/ Pizza$/, "")).join(", "))}</span></a></p>`;
}

/* The restaurant itself, for the page's structured data: only what the card shows. */
function profileLd(slug, rows) {
  const P = PROFILES[slug], p = findListing(slug, rows);
  return {
    "@type": "Restaurant", name: P.name, url: P.web, telephone: `+1-${P.phone.slice(0, 3)}-${P.phone.slice(3, 6)}-${P.phone.slice(6)}`,
    servesCuisine: ["Italian", "Pizza"],
    address: { "@type": "PostalAddress", streetAddress: p.st, addressLocality: p.loc, addressRegion: p.reg, postalCode: p.zip, addressCountry: "US" },
    geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lng }, ...(p.h ? { openingHours: hoursLd(p.h) } : {}),
    hasMenu: { "@type": "Menu", hasMenuItem: P.dishes.map((d) => ({ "@type": "MenuItem", name: d.n, description: d.d })) },
  };
}

/* Only a page with a profile carries these. */
const PROFILE_CSS = `
  .ss-layout--pro{max-width:1220px;grid-template-columns:minmax(0,1fr) 360px;gap:38px}
  /* Taller than most windows: it scrolls with the page until its foot shows, then stays. */
  .ss-aside--pro{align-self:end;top:auto;bottom:24px;min-height:calc(100vh - 118px)}
  .rp{position:relative;border-radius:26px;overflow:hidden;background:#100c17;color:#e9e2d8;
    box-shadow:0 0 0 1px rgba(255,214,150,.2),0 34px 80px -24px rgba(0,0,0,.85),0 0 90px -30px rgba(255,132,48,.35)}
  .rp-pic{margin:0;position:relative}
  .rp-pic img{display:block;width:100%;height:auto;aspect-ratio:60/52;object-fit:cover}
  .rp-pic::after{content:"";position:absolute;inset:0;background:
    linear-gradient(180deg,rgba(16,12,23,.5) 0,rgba(16,12,23,0) 26%,rgba(16,12,23,0) 48%,rgba(16,12,23,.78) 80%,#100c17 100%)}
  .rp .rp-tag{position:absolute;left:18px;top:18px;padding:7px 13px;border-radius:999px;background:rgba(10,7,15,.62);
    -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:inset 0 0 0 1px rgba(255,236,206,.22);
    font:500 10.5px/1.3 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#ffe6bd}
  .rp-in{position:relative;margin-top:-86px;padding:0 24px 22px}
  .rp p,.rp h2,.rp h3,.rp h4,.rp dl,.rp ol{margin:0;padding:0}
  .rp .rp-name{font:italic 400 68px/.92 'Instrument Serif','Palatino Linotype',Palatino,Georgia,serif;letter-spacing:-.015em;color:#fff7ea;
    text-shadow:0 2px 24px rgba(0,0,0,.75);margin-left:-3px}
  .rp .rp-flag{display:flex;gap:4px;margin:16px 0 12px;line-height:0}
  .rp-flag i{width:26px;height:3px;border-radius:2px;background:#5fa35a}
  .rp-flag i+i{background:#f4ead9}.rp-flag i+i+i{background:#d8432f}
  .rp .rp-kind{font:500 11.5px/1.7 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:#cbbfae}
  .rp .rp-story{margin-top:12px;font-size:15px;line-height:1.6;color:#d6cdc2}
  .rp .rp-story--first{margin-top:16px;font:400 20px/1.36 'Instrument Serif','Palatino Linotype',Palatino,Georgia,serif;color:#f5ecdf}
  .rp .rp-h{display:flex;align-items:center;gap:12px;margin:24px 0 14px;font:500 11px/1.3 'IBM Plex Mono',ui-monospace,monospace;
    letter-spacing:.16em;text-transform:uppercase;color:#ffc857;white-space:nowrap}
  .rp-h::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,rgba(255,200,87,.5),rgba(255,200,87,0))}
  .rp-dishes{list-style:none;display:grid;gap:16px}
  .rp-dishes li{display:grid;grid-template-columns:92px minmax(0,1fr);gap:15px;align-items:center;margin:0}
  .rp-dishes img{display:block;width:92px;height:92px;border-radius:20px;object-fit:cover;
    box-shadow:0 0 0 1px rgba(255,226,184,.22),0 10px 22px -8px rgba(0,0,0,.8)}
  .rp .rp-dishes h4{font:400 23px/1.08 'Instrument Serif','Palatino Linotype',Palatino,Georgia,serif;color:#fff7ea}
  .rp .rp-dishes .rp-note{margin:3px 0 4px;font-size:12px;line-height:1.35;color:#ffc98a}
  .rp .rp-dishes p{font-size:13.5px;line-height:1.45;color:#bdb2a6}
  .rp-facts{display:grid;gap:0;margin-top:22px!important;border-top:1px solid rgba(255,236,206,.13)}
  .rp-facts div{display:grid;grid-template-columns:64px minmax(0,1fr);gap:12px;padding:10px 0;border-bottom:1px solid rgba(255,236,206,.13)}
  .rp-facts dt{font:500 11px/1.9 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.06em;color:#9c91a8}
  .rp-facts dd{margin:0;font-size:14.5px;line-height:1.5;color:#f0e8dc;font-variant-numeric:tabular-nums}
  .rp a:not(.ss-btn){color:#f0e8dc;text-decoration:none}
  .rp-facts a{border-bottom:1px solid rgba(255,236,206,.3)}
  .rp .rp-go{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
  .rp-go .ss-btn{padding:13px 10px;font-size:14.5px}
  .rp a.rp-web{display:flex;align-items:center;justify-content:center;border-radius:999px;box-shadow:inset 0 0 0 1px rgba(255,236,206,.32);font-size:14.5px;font-weight:600}
  .rp a.rp-web:hover{background:rgba(255,236,206,.08)}
  .rp .rp-fine{margin-top:14px;font-size:11.5px;line-height:1.5;color:#8b8197}
  .rp-strip{display:none}
  @media(min-width:760px){
    /* two columns of places: beside the card on a wide screen, across the page on a tablet */
    .ss-layout--pro .ss-short{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px;align-items:start}
  }
  @media(min-width:1001px){
    .ss-layout--pro .ss-toc--inline{display:block;margin:0 0 20px}
    .ss-layout--pro .ss-toc--inline .ss-toc__h{display:none}
    .ss-layout--pro .ss-toc--inline ol{display:flex;flex-wrap:wrap;gap:8px}
    .ss-layout--pro .ss-toc--inline a{display:block;padding:7px 14px;border-radius:999px;border:1px solid var(--line);
      background:rgba(255,255,255,.03);color:var(--soft);font-size:13.5px}
    .ss-layout--pro .ss-toc--inline a:hover{color:var(--ink);border-color:rgba(253,248,242,.22)}
  }
  @media(max-width:1000px){
    .ss-static .rp-strip{display:block;margin:14px 0 0}
    .ss-static .rp-strip a{display:grid;grid-template-columns:64px minmax(0,1fr) 20px;column-gap:14px;align-items:center;padding:10px 14px 10px 10px;border:0;border-radius:20px;
      background:#100c17;box-shadow:0 0 0 1px rgba(255,214,150,.2);color:#e9e2d8}
    .rp-strip a::after{content:"\\2193";grid-column:3;grid-row:1/4;font-size:18px;color:#ffc98a;text-align:right}
    .rp-strip img{grid-row:1/4;width:64px;height:64px;border-radius:14px;object-fit:cover}
    .rp-strip__t{grid-column:2;font:500 10px/1.3 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.14em;text-transform:uppercase;color:#ffc857}
    .rp-strip b{grid-column:2;font:italic 400 27px/1.05 'Instrument Serif','Palatino Linotype',Palatino,Georgia,serif;color:#fff7ea}
    .rp-strip__s{grid-column:2;font-size:12.5px;line-height:1.35;color:#bdb2a6}
    .rp{scroll-margin-top:84px}
    .ss-layout--pro{display:flex;flex-direction:column;align-items:stretch;gap:0;max-width:820px}
    .ss-layout--pro>main{display:contents}
    .ss-layout--pro>main>*{order:3}
    .ss-layout--pro>main>.ss-hero{order:0}
    .ss-layout--pro>main>.ss-toc--inline,.ss-layout--pro>main>.ss-sec:first-of-type{order:1}
    .ss-layout--pro>.ss-aside--pro{display:block;order:2;position:static;min-height:0;margin:0 0 18px}
  }
  @media(min-width:640px) and (max-width:1000px){
    .rp-pic img{aspect-ratio:16/9;object-position:50% 62%}
    .rp-in{padding:0 34px 28px;margin-top:-110px}
    .rp .rp-name{font-size:92px}
  }`;

module.exports = { PROFILES, phone, profileHtml, stripHtml, profileLd, findListing, PROFILE_CSS };
