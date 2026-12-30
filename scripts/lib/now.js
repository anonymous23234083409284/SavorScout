/* "Restaurants open now near X", about one search in sixteen for a city and one in thirty for a stadium or an airport.
 *
 * A page is written once and read at any hour, so it answers twice: a small table of how many places are open at each hour of a
 * weekday, a Friday and a Sunday, counted from the hours they post; and, where the browser runs scripts, the ones open at this
 * minute by the clock of the place itself (public/open-now.js), nearest first.
 */
const { esc } = require("./page");
const { away } = require("./around");

/* The time zone of a point. Most states have one; the lines through the others are drawn where the towns with pages are. */
const ONE = {
  "America/New_York": "CT DC DE GA MA MD ME NC NH NJ NY OH PA RI SC VA VT WV", "America/Chicago": "AL AR IA IL LA MN MO MS OK WI", "America/Denver": "CO MT NM UT WY",
  "America/Los_Angeles": "CA WA", "America/Phoenix": "AZ", "America/Anchorage": "AK", "Pacific/Honolulu": "HI", "America/Puerto_Rico": "PR",
};
const ZONE = Object.fromEntries(Object.entries(ONE).flatMap(([z, sts]) => sts.split(" ").map((s) => [s, z])));
const E = "America/New_York", C = "America/Chicago", MT = "America/Denver", P = "America/Los_Angeles";
const SPLIT = {
  FL: (a, o) => (o < -85 ? C : E), TN: (a, o) => (o > -84.9 || (a < 35.4 && o > -85.45) ? E : C), KY: (a, o) => ((a < 37.2 && o < -84.95) || o < -86.2 ? C : E),
  IN: (a, o) => ((a > 40.9 && o < -86.5) || (a < 38.25 && o < -86.6) || (a < 38.55 && o < -87.3) ? C : E), MI: (a, o) => (o < -87.5 && a < 46.6 ? C : E),
  TX: (a, o) => (o < -104.9 ? MT : C), KS: (a, o) => (o < -101.5 ? MT : C), NE: (a, o) => (o < -101.3 ? MT : C), SD: (a, o) => (o < -100.9 ? MT : C), ND: (a, o) => (o < -101.5 && a < 47.3 ? MT : C),
  ID: (a) => (a > 45.5 ? P : MT), OR: (a, o) => (o > -117.95 && a < 44.45 ? MT : P), NV: (a, o) => (o > -114.1 && a > 40.6 ? MT : P),
};
const zoneOf = (st, lat, lng) => (SPLIT[st] ? SPLIT[st](lat, lng) : ZONE[st]);

/* Hours are quarter hours from midnight, past 96 for the small hours of the next day. */
const inside = (d, q) => (d || []).some(([a, b]) => a <= q && b > q);
const open = (h, d, q) => inside(h[d], q) || (q < 96 ? inside(h[(d + 6) % 7], q + 96) : inside(h[(d + 1) % 7], q - 96));
const DAYS = [["Wed", 2], ["Fri", 4], ["Sun", 6]], AT = [["8 AM", 32], ["Noon", 48], ["6 PM", 72], ["9 PM", 84], ["11 PM", 92], ["1 AM", 100]];
/* A week in as few characters as it takes: "44-104" every day, or seven of them; "" shut, "?" not said. */
const pack = (h) => { const w = h.map((d) => (d === null ? "?" : d.map((v) => v.join("-")).join(","))); return new Set(w).size === 1 ? w[0] : w.join("|"); };

const posting = (x) => x.L.filter((p) => p.h && !p.shy && p.min !== null);
/* `h`: the heading. Nothing where fewer than a dozen places post their hours. */
function nowHtml(x, { h, low, cap, num, fmt, vary, note }) {
  const ps = posting(x), zone = zoneOf(x.st, x.lat, x.lng);
  if (ps.length < 12 || !zone) return "";
  const n = x.L.filter((p) => !p.shy && p.min !== null).length, rows = DAYS.map(([name, d]) => [name, AT.map(([, q]) => ps.filter((p) => open(p.h, d, q)).length)]);
  const live = { z: zone, t: x.town, n: ps.length, p: ps.slice(0, 48).map((p) => [p.n, [p.c ? low(p.c) : "", away(p, x.car)].filter(Boolean).join(", "), pack(p.h)]) };
  live.n = live.p.length;
  const here = x.city ? "around the center" : "nearby";
  return `
      <h2 data-toc="Open now">${esc(h)}</h2>
      <div id="ss-now" hidden></div>
      <p>${vary(x, "now", [`${cap(num(ps.length))} of ${ps.length === n ? "the" : `the ${fmt(n)}`} places ${here} post their hours. How many of them are open, by the hour:`, `How many are open at each hour, of the ${fmt(ps.length)} places ${here} that say:`,
        `How many are open and when, going by the ${fmt(ps.length)} of ${fmt(n)} places ${here} that post their hours:`, `The ${fmt(ps.length)} places ${here} with posted hours, and how many are open when:`])}</p>
      <table class="ss-hrs">
        <thead><tr><th scope="col"><span class="vh">Day</span></th>${AT.map(([t]) => `<th scope="col">${t}</th>`).join("")}</tr></thead>
        <tbody>${rows.map(([d, ns]) => `<tr><th scope="row">${d}</th>${ns.map((k) => `<td>${k}</td>`).join("")}</tr>`).join("")}</tbody>
      </table>${note ? `
      <p class="ss-fine">${note}</p>` : ""}
      <script type="application/json" id="ss-now-d">${JSON.stringify(live).replace(/</g, "\\u003c")}</script>
      <script src="/open-now.js" defer></script>`;
}

module.exports = { zoneOf, nowHtml, posting, open, pack };
