/* The sections a place page is built from.
 *
 * A page is an archetype (lib/archetypes.js): a kind of visit, with its own
 * order of sections, its own headings and its own questions. This file holds
 * the sections. Each takes the page and returns HTML, or "" when the data
 * cannot support it, so no page prints a heading over nothing, and no page
 * claims what the listings do not say (whether a place takes luggage, has
 * outlets, or is quiet is not in any of them).
 */
const { CHECKED, esc } = require("./page");
const { mapHtml, side } = require("./map");
const R = require("./around");
const { clock, hoursLine, usual, nights, mornings, lateFri, away, proof, mapsLink } = R;

const fmt = (n) => Number(n).toLocaleString("en-US");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const num = (n) => (n < 10 ? WORDS[n] : fmt(n));
const and = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const plural = (n, one, many) => `${n === 1 ? one : many || `${one}s`}`;
/* One of several wordings, fixed per page, so pages of one kind do not open a section with the same line. */
const vary = (x, k, xs) => xs[[...`${x.slug}${k}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) % xs.length];

/* ---- choosing places ------------------------------------------------------ */
/* What someone wants, as a test on a place. */
const W = {
  any: (p) => !p.sweet,
  sit: (p) => p.sit, nice: (p) => p.nice, quick: (p) => p.quick, coffee: (p) => p.coffee, sweet: (p) => p.sweet && p.c !== "Bakery" && p.c !== "Donuts",
  /* Where there is no ice cream: a cookie, a doughnut or a slice of cake, which the map files under bakeries. */
  treat: (p) => p.sweet && (p.c !== "Bakery" || /\b(cookies?|cupcakes?|cakes?|cakery|sweets?|candy|crumbl|chocolates?|desserts?|treats?|pies?)\b/i.test(p.n)),
  morning: (p) => p.morning, dt: (p) => p.dt, kids: (p) => p.kids && !p.sweet, share: (p) => p.sit && (p.share || p.books),
  bar: (p) => /^(Bar & grill|Gastropub)$/.test(p.c) || (/\b(tavern|pub|taproom|brew(ery|ing|house|pub)|alehouse|sports bar)\b/i.test(p.n) && !p.coffee && !p.sweet && !/^(Donuts|Bakery|Bagels|Tea|Bubble tea|Smoothies|Juice)$/.test(p.c)),   // not The Donut Pub
  /* Brunch is eggs at a table: a breakfast restaurant or a diner, not a drive-thru coffee. */
  brunch: (p) => /^(Breakfast & brunch|Diner|Pancakes|Waffles)$/.test(p.c) || /\bbrunch\b/i.test(p.n),
  counterOrCoffee: (p) => p.quick || p.coffee || p.c === "Bakery", carry: (p) => /^(Sandwiches|Deli|Bagels|Bakery|Wraps)$/.test(p.c),
  plain: (p) => /^(Soup|Breakfast & brunch|Diner|Bakery|Bagels|Deli|Health food|Vietnamese|Açaí bowls)$/.test(p.c) || p.coffee,
  cheap: (p) => p.price === 1 || (p.quick && !(p.price > 1)), local: (p) => p.sit && !p.chain, big: (p) => p.seats >= 100 || (p.sit && p.books),
};
/* When it has to be open, as a test on the hours a place posts. Quarter hours: 28 is 7 AM, 92 is 11 PM, 96 midnight. */
/* Each test made for an hour says which it is, so that lib/longtail.js can tell a late list from an early one. */
const T = {
  by: (q) => Object.assign((p) => mornings(p, q) >= 4, { k: "by", q }), late: (q) => Object.assign((p) => lateFri(p, q), { k: "late", q }), most: (q) => Object.assign((p) => nights(p, q) >= 5, { k: "most", q }),
  h24: (p) => p.h24, sun: (p) => !!(p.h && p.h[6] && p.h[6].length), lunch: (p) => !!(p.h && [0, 1, 2, 3, 4].filter((d) => p.from[d] !== null && p.from[d] <= 48 && !(p.till[d] !== null && p.till[d] < 53)).length >= 4),
  known: (p) => !!p.h,
};
for (const k of ["h24", "sun", "lunch", "known"]) T[k].k = k;
/* The meal a question or a heading is about, as the time (12:30 or 6:30 PM) a place that posts hours has to be serving at on
   most of the days it lists: no lunch pick that opens at four, no dinner pick that shuts at two. */
const LUNCH = /\blunch|midday|at noon|recess|bags dropped|meltdown|photos done|entry slot|next session|two hours in|1:15|done with lines|field trip/i;
const DINNER = /dinner|curtain|doors (?:are )?at seven|straight from work|after work|tonight|evening|5:15|before a night game|after the last race/i;
const serving = (qs) => (p) => { const k = p.h ? p.h.filter((d) => d && d.length) : []; return !k.length || qs.some((q) => k.filter((d) => d.some(([a, b]) => a <= q && b > q)).length * 2 >= k.length); };
const meal = (words, either) => (LUNCH.test(words) && !/too late for lunch/i.test(words) ? serving([50]) : DINNER.test(words) ? serving([74]) : either ? serving([50, 74]) : null);
const both = (a, b) => (a && b ? (p) => a(p) && b(p) : a || b || undefined);
/* The places that fit, best first: the shortest trip, with a nudge toward one
   whose hours are posted and, where asked, toward locals. A pick is never a
   hookah lounge, a concession stand or somewhere past a gate. */
/* The trip a page prints (away() in lib/around.js), to sort by: on a page people drive from, a place a few minutes off on foot
   says so, and comes before the drives. */
const onFoot = (x, p) => x.car && p.w !== null && p.w <= 12, trip = (x, p) => (onFoot(x, p) ? p.w : (x.car ? 100 : 0) + (p.min === null ? 99 : p.min));
function find(x, { w = W.any, t, max = 99, min = 0, local, skip, near, n = 99 } = {}) {
  const ok = (p) => !p.shy && w(p) && (!t || t(p)) && p.min !== null && p.min <= max && p.min >= min && !(skip && skip.has(p.i));
  /* Where the sentence says "nearest", nothing but the trip decides; posted hours only settle a tie. */
  if (near) return x.L.filter(ok).sort((a, b) => trip(x, a) - trip(x, b) || (a.h ? 0 : 1) - (b.h ? 0 : 1) || (local ? a.chain - b.chain : 0) || a.mi - b.mi).slice(0, n);
  return x.L.filter(ok).map((p) => ({ p, s: p.min + (p.h ? 0 : 4) + (local && p.chain ? 5 : 0) + (p.ver & 5 ? 0 : 1.5) }))
    .sort((a, b) => a.s - b.s || a.p.mi - b.p.mi).slice(0, n).map((o) => o.p);
}

/* The nearest branch of each name: an answer that says "Chick-fil-A, Chick-fil-A and Subway" helps nobody. */
const once = (ps) => { const seen = new Set(); return ps.filter((p) => { const k = p.n.split(/\s+[-–—]\s+/)[0].toLowerCase().replace(/[^a-z0-9]/g, "") || p.n; return !seen.has(k) && seen.add(k); }); };

/* ---- words about one place ------------------------------------------------ */
const link = (p) => `<a href="${esc(mapsLink(p))}" rel="nofollow noopener" target="_blank"><strong>${esc(p.n)}</strong></a>`;
/* "Thai", "pizza": the label as it reads mid-sentence. */
const KEEP_CAP = /^(American|Mexican|Chinese|Japanese|Thai|Indian|Italian|French|Greek|Korean|Vietnamese|Mediterranean|Tex-Mex|Cuban|Peruvian|Southern|Cajun|Middle|Latin|Caribbean|Spanish|Asian|Pan-Asian|Hawaiian|Filipino|Brazilian|German|Turkish|Lebanese|Persian|Pakistani|Ethiopian|Irish|Polish|Afghan|Jamaican|Salvadoran|Puerto|Dominican|Colombian|Venezuelan|Argentine|Moroccan|Portuguese|Russian|Nepalese|Burmese|Malaysian|Taiwanese|Mongolian|Halal|Honduran|Haitian|Yemeni|African|West African|European|Eastern European|Ukrainian|Uzbek|Syrian|Scandinavian|Nicaraguan|Ecuadorian|Guatemalan|Armenian|Nigerian|Cambodian|Georgian|Bangladeshi|Indonesian|Laotian|Trinidadian|Chilean|Hungarian|Austrian|Belgian|British|Scottish|Israeli|Jewish|Egyptian|Iraqi|Iranian|Palestinian|Azerbaijani|Kazakh|Sri Lankan|Tibetan|Himalayan|Singaporean|Australian|Catalan|Basque|Sicilian|Czech|Romanian|Bulgarian|Serbian|Bosnian|Albanian|Croatian|Swedish|Danish|Norwegian|Swiss|Dutch|Somali|Eritrean|Senegalese|Ghanaian|Kenyan|South African|Bolivian|Paraguayan|Uruguayan|Costa Rican|Panamanian|Belizean|Bahamian|Barbadian|Cantonese|Sichuan|Szechuan|Oaxacan|Kosher|Polynesian|Arabian|Canadian|Kurdish|Belarusian|Hunan|Fujian|Dongbei|Indo-Chinese|South Indian|North Indian|Central American|Texas|New York|Chicago|Detroit)\b/;
/* "8-min walk" → "an 8-min walk", "9-min walk" → "a 9-min walk", "on site" as it is. */
const an = (t) => (/^\d/.test(t) ? `${/^(8|11|18)\b/.test(t) ? "an" : "a"} ${t}` : t);
const low = (c) => (/^Gluten.Free$/i.test(c) ? "gluten-free" : KEEP_CAP.test(c) ? c : c.charAt(0).toLowerCase() + c.slice(1));
/* When it shuts on the late nights, in a few words. */
function tillWords(p) {
  if (p.h24) return "24 hours";
  if (!p.till) return "";
  const wk = [0, 1, 2, 3].map((d) => p.till[d]).filter((q) => q), we = [4, 5].map((d) => p.till[d]).filter((q) => q);
  if (!we.length && !wk.length) return "";
  /* "Fri–Sat" only where both nights are posted and end together. */
  const days = we.length === 2 && Math.abs(we[0] - we[1]) < 2 ? "Fri–Sat" : p.till[4] && p.till[4] === Math.max(...we) ? "Fri" : "Sat";
  /* One night that shuts well before the others does not speak for the week: "to 10 PM most weeknights". */
  const first = wk.length ? Math.min(...wk) : null, usual = wk.length > 2 ? wk.find((q) => wk.filter((z) => z === q).length >= wk.length - 1) : undefined;
  const but = usual !== undefined && usual - first > 2, a = but ? usual : first, b = we.length ? Math.max(...we) : null, on = but ? "most weeknights" : "weeknights";
  if (a !== null && b !== null && Math.abs(a - b) < 2) return `to ${clock(b)}${but ? " most nights" : ""}`;
  /* The later of the two first: "to 11 PM Fri–Sat, 9 PM weeknights", but "to 10 PM weeknights, 9 PM Fri–Sat". */
  if (b !== null && a !== null) return a > b ? `to ${clock(a)} ${on}, ${clock(b)} ${days}` : `to ${clock(b)} ${days}, ${clock(a)} ${on}`;
  return b !== null ? `to ${clock(b)} ${days}` : `to ${clock(a)} ${on}`;
}
function fromWords(p) {
  if (p.h24) return "24 hours";
  if (!p.from) return "";
  const wk = [0, 1, 2, 3, 4].map((d) => p.from[d]).filter((q) => q !== null), all = p.from.filter((q) => q !== null);
  if (!wk.length) return all.length ? `opens ${clock(Math.min(...all))}` : "";
  const a = wk.slice().sort((m, n) => m - n)[wk.length >> 1];
  return `opens ${clock(a)}`;
}
/* "Westway Diner (diner, 6-min walk, opens 6 AM)" */
function brief(x, p, when) {
  const bits = [p.c ? low(p.c) : "", away(p, x.car), when === "late" ? tillWords(p) : when === "early" ? fromWords(p) : ""].filter(Boolean);
  return `${link(p)} (${esc(bits.join(", "))})`;
}
const plainName = (p) => esc(p.n);

/* ---- one row of a list ---------------------------------------------------- */
function pill(x, p) {
  if (!p.c) return "";
  const g = p.g ? (p.g.startsWith("diet:") ? `/diet/${p.g.slice(5)}` : `/food/${p.g}`) : "";
  if (g && x.guides.has(g) && !x.linked.has(g)) {
    x.linked.add(g);
    return ` <a class="pill pill--sm" href="${g}">${esc(p.c)}</a>`;
  }
  return ` <span class="pill pill--sm pill--plain">${esc(p.c)}</span>`;
}
function tags(p) {
  return [p.h24 ? "" : p.dt ? "drive-thru" : "", p.books ? "takes reservations" : p.walkins ? "walk-ins welcome" : "", p.patio ? "outdoor seating" : "",
    p.wifi ? "Wi-Fi" : "", p.seats >= 60 ? `${p.seats} seats` : "", p.price ? "$".repeat(p.price) : ""].filter(Boolean).slice(0, 3);
}
function row(x, p, { hours = true } = {}) {
  const h = hours && p.h ? hoursLine(p.h) : "";
  const t = tags(p), ev = proof(p);
  return `<li>${link(p)}${pill(x, p)} <span class="go">${esc(away(p, x.car))}</span>` +
    `<br><span class="addr">${esc(p.st)}${p.loc && p.loc.toLowerCase() !== x.town.toLowerCase() ? `, ${esc(p.loc)}` : ""}</span>` +
    `${h ? `<br><span class="hrs">${esc(h)}</span>` : ""}${t.length || ev ? `<br><span class="tg">${esc([...t, ev].filter(Boolean).join(" · "))}</span>` : ""}</li>`;
}
const listHtml = (x, ps, o) => `
      <ul class="spots">
        ${ps.map((p) => row(x, p, o)).join("\n        ")}
      </ul>`;

/* ---- the hero: one pick, above the fold ------------------------------------- */
/* The app opens with the place and the craving filled in and runs the search
   on arrival, measured from this page's own point. */
function appHref(x, craving) {
  const q = [["near", x.near], ["ll", `${x.lat},${x.lng}`], ["craving", craving], ["go", craving ? "1" : ""]].filter(([, v]) => v);
  return `/#${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}
function why(x, p, spec) {
  const out = [];
  if (p.h) {
    const u = usual(p.h);   // a week with no two days alike says when it opens and shuts instead
    out.push(spec.when === "late" ? `Open ${tillWords(p)}` : spec.when === "early" ? cap(fromWords(p)) : /^Some days|^$/.test(u) ? cap([fromWords(p), tillWords(p)].filter(Boolean).join(", ")) : u);
  }
  const ev = proof(p);
  if (ev) out.push(cap(ev));
  if (p.books) out.push("Takes reservations");
  return out.slice(0, 3);
}
const NICE = [8, 10, 12, 15, 20, 25, 30];
/* A Starbucks is nobody's answer to "one game-day lunch", unless it is all there is. */
const DRINKS = new Set(["Coffee", "Bubble tea", "Tea", "Smoothies", "Donuts"]);
/* Lunch and dinner on most weekdays, and a day of the weekend. */
const at = (p, q) => p.h.slice(0, 5).filter((d) => d && d.some(([a, b]) => a <= q && b > q)).length;
const allWeek = (p) => !!p.h && at(p, 50) >= 4 && at(p, 74) >= 4 && [5, 6].some((d) => p.h[d] && p.h[d].length);
/* The day a question is about, as its place in the week: college football and most soccer matches are on Saturday, the NFL mostly on Sunday, and
   families come for a weekend. A place that posts itself shut that day is no answer. */
const DAY = [[/kickoff moved|kickoff is hours|before kickoff|this weekend|in town\. where/i, 5], [/three hours to kickoff/i, 6]];
const openThen = (ask) => { const d = DAY.find(([re]) => re.test(ask)); return d ? (p) => !(p.h && p.h[d[1]] && !p.h[d[1]].length) : undefined; };
/* `own`: the place and the reason somebody wrote for this one page (lib/copy.js), in the same box with the same button. */
function pickHtml(x, spec, own) {
  const s = typeof spec === "function" ? spec(x) : spec;
  let got = null, by = s;
  const tries = [s, s.alt, { w: W.sit }, { w: W.any }].filter(Boolean), then = openThen(s.ask), timed = tries.map((c) => ({ ...c, t: both(both(c.t, meal(s.ask, !c.t)), then) }));
  const meals = s.when !== "early" && !/coffee|breakfast|brunch|pastr|donut|dessert|sweet/i.test(`${s.ask} ${s.craving}`);
  for (const c of [...(meals ? timed.map((c) => ({ ...c, w: both(c.w, (p) => !DRINKS.has(p.c)) })) : []), ...timed, ...tries]) {
    got = find(x, { ...c, n: 1 })[0] || null;
    if (got) { by = c; break; }
  }
  /* A question about no meal in particular is not answered by a place that shuts at two or all weekend, when another is about as close. */
  if (got && got.h && !allWeek(got) && meals && !s.when && (!s.t || s.t === T.known) && !meal(s.ask)) got = find(x, { w: by.w, t: both(allWeek, then), local: by.local, max: Math.max(8, got.min + 4), n: 1 })[0] || got;
  if (own) got = own.p;
  const m = got ? NICE.find((k) => k >= got.min) || 30 : x.car ? 15 : 20;
  /* Past twenty minutes on foot, the one place to go to is a drive. */
  const far = got && !got.inside && got.w > 20 && got.d !== null ? `${Math.max(1, got.d)}-min drive` : got ? away(got, x.car) : "";
  const reasons = own ? [own.why] : got ? why(x, got, { ...by, when: by.when || s.when }) : [];
  const chips = (s.chips || []).map(([l, c]) => `<a class="pill" href="${esc(appHref(x, c))}">${esc(l)}</a>`).join(" ");
  return `
      <div class="ss-pick">
        <p class="ss-pick__q">${esc((own && own.ask) || s.ask)}</p>${got ? `
        <p class="ss-pick__a">${link(own ? own.shown : got)}${got.c ? `, ${esc(low(got.c))}` : ""}, <b>${esc(far)}</b><span class="ss-pick__s"> at ${esc(got.st)}</span></p>${reasons.length ? `
        <p class="ss-pick__w">${esc(reasons.join(" · "))}</p>` : ""}` : ""}
        <p class="ss-pick__go"><a class="ss-btn" href="${esc(appHref(x, s.craving))}">${esc(s.btn(m))}</a></p>${chips ? `
        <p class="ss-pick__or"><span>Or start from</span> ${chips}</p>` : ""}
      </div>`;
}

/* ---- the timing strip ------------------------------------------------------ */
/* Three moments of the visit, each with the places that are open for it. */
function strip(x, { h, intro, items }) {
  const seen = new Set();
  const cells = items.map((it) => {
    /* Two for each moment, new ones where there are any; a place already named beats an empty box. */
    let ps = [];
    const m = it.when ? null : meal(`${it.at} ${it.say || ""}`), fit = (c) => ({ ...c, t: both(c.t, m) });
    for (const c of [{ ...fit(it), skip: seen }, ...(it.or ? [{ ...fit(it.or), skip: seen }] : []), ...(m ? [{ ...it, skip: seen }] : []), it, ...(it.or ? [it.or] : [])]) {
      ps = once(find(x, { ...c, n: 12 })).slice(0, it.n || 2);
      if (ps.length) break;
    }
    ps.forEach((p) => seen.add(p.i));
    const line = (p) => `<li>${link(p)} <span class="go">${esc(away(p, x.car))}</span><br><span class="tg">${esc([p.c ? cap(low(p.c)) : "",
      it.when === "late" ? tillWords(p) : it.when === "early" ? fromWords(p) : it.t === T.sun ? (p.h24 ? "24 hours" : p.h[6].map(([m, k]) => `${clock(m)}–${clock(k)}`).join(" & ")) : p.h ? `${fromWords(p)}` : "hours not posted"].filter(Boolean).join(" · "))}</span></li>`;
    const none = it.none || (!it.t ? "Nothing on this page fits that. The button above searches wider." : it.when === "late" ? "Nothing on this page posts hours that late. Order before you arrive, or use the button above to search wider."
      : "No place here posts hours that fit. Call one from the list below before you count on it.");
    return `
        <div class="ss-when__c">
          <p class="ss-when__t">${esc(it.at)}</p>
          ${it.say ? `<p class="ss-when__s">${esc(it.say)}</p>` : ""}
          ${ps.length ? `<ul>${ps.map(line).join("")}</ul>` : `<p class="ss-when__s">${esc(none)}</p>`}
        </div>`;
  });
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}
      <div class="ss-when">${cells.join("")}
      </div>`;
}

/* ---- the main list, in one of six orders ----------------------------------- */
/* A city's list is only of its center; its other sections are over the whole of it. */
const LIST_MAX = 36, CITY_MAX = 28, ONE_FOOD = 48;     // a page for one food is that list
const shownOf = (x, n = x.city ? CITY_MAX : x.f ? ONE_FOOD : LIST_MAX) => x.L.slice(0, n);
const block = (x, groups) => groups.filter((g) => g[1].length).map(([t, ps, note]) => `
      <h3>${esc(t)}${note ? ` <span class="band">${esc(note)}</span>` : ""}</h3>${listHtml(x, ps)}`).join("");

/* 1. By minutes, on foot or by car. */
function byMinutes(x, { h, intro, max }) {
  const L = shownOf(x, max);
  x.shown = L;
  const cut = x.car ? [3, 5, 8, 12, 20] : [5, 10, 15, 20, 30];
  /* A place at the campus edge can be a one-minute walk and a five-minute drive. It goes first, not among the drives. */
  /* A drive the map could not time has a guess for sorting (`min`), but no group of minutes to go in. */
  const near = (p) => onFoot(x, p), min = (p) => (x.car && p.d === null ? null : p.min);
  const groups = cut.map((c, i) => [i > 0 ? `${cut[i - 1] + 1} to ${c} minutes` : `${L.some((p) => near(p) && p.min > c) ? "On foot, or up" : "Up"} to ${c} minutes`,
    i > 0 ? L.filter((p) => !near(p) && min(p) !== null && min(p) <= c && min(p) > cut[i - 1]) : L.filter((p) => near(p) || (min(p) !== null && min(p) <= c)).sort((a, b) => trip(x, a) - trip(x, b)), x.car ? "by car" : "on foot"]);
  groups.push(["Farther out", L.filter((p) => !near(p) && (min(p) === null || min(p) > cut[cut.length - 1])), x.car ? "a longer drive, or no route the map can time" : "a longer walk, or no route the map can time"]);
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${block(x, groups)}`;
}
/* 2. By how late it is open. */
function byClock(x, { h, intro, max }) {
  const L = shownOf(x, max);
  x.shown = L;
  const best = (p) => (p.till ? Math.max(...p.till.filter((q) => q !== null), 0) : null);
  const g = (lo, hi) => L.filter((p) => !p.h24 && best(p) !== null && best(p) >= lo && best(p) < hi);
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${block(x, [["Open 24 hours", L.filter((p) => p.h24)], ["Open to midnight or later", g(96, 999), "on its latest night"],
    ["Open to 10 or 11 PM", g(88, 96)], ["Closes by 9:30 PM", g(1, 88)], ["Hours not posted", L.filter((p) => best(p) === null || best(p) === 0), "open, but call for the hours"]])}`;
}
/* 3. By which way you walk or drive. */
const SIDES = ["north", "east", "south", "west"];
function bearing(x, p) {
  const dx = (p.lng - x.lng) * Math.cos((x.lat * Math.PI) / 180), dy = p.lat - x.lat;
  return SIDES[Math.round((((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360) / 90) % 4];
}
function bySide(x, { h, intro, max, name = (s, t) => `${cap(s)} of ${t}` }) {
  const L = shownOf(x, max);
  x.shown = L;
  const groups = SIDES.map((s) => [name(s, x.noun), L.filter((p) => bearing(x, p) === s)]).sort((a, b) => b[1].length - a[1].length)
    .map(([t, ps]) => [t, ps, `${ps.length} ${plural(ps.length, "place")}${ps.length && ps[0].min !== null ? `, the nearest ${an(away(ps[0], x.car))}` : ""}`]);
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${block(x, groups)}`;
}
/* 4. By street: where a cluster of places lets a group decide on the pavement. */
/* The street of an address, spelled one way: "14316 W MICHIGAN AVE Dearborn" and "200 Michigan Avenue" are both
   Michigan Ave. The same rules as street() in scripts/places/travel-times.py, which counts them. */
const SUF = { street: "St", st: "St", avenue: "Ave", ave: "Ave", av: "Ave", boulevard: "Blvd", blvd: "Blvd", road: "Rd", rd: "Rd", drive: "Dr", dr: "Dr", lane: "Ln", ln: "Ln",
  parkway: "Pkwy", pkwy: "Pkwy", highway: "Hwy", hwy: "Hwy", place: "Pl", pl: "Pl", court: "Ct", ct: "Ct", square: "Sq", sq: "Sq", plaza: "Plaza", plz: "Plaza", circle: "Cir", cir: "Cir",
  terrace: "Ter", ter: "Ter", trail: "Trail", trl: "Trail", pike: "Pike", loop: "Loop", expressway: "Expy", expy: "Expy", freeway: "Fwy", fwy: "Fwy", way: "Way", wy: "Way", pky: "Pkwy", row: "Row", walk: "Walk",
  mall: "Mall", crossing: "Crossing", xing: "Crossing", turnpike: "Tpke", tpke: "Tpke", causeway: "Causeway", cswy: "Causeway", route: "Route", rte: "Route" };
const ORD = { first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th", sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th" };
const CMP = { n: "North", s: "South", e: "East", w: "West", ne: "", nw: "", se: "", sw: "", north: "North", south: "South", east: "East", west: "West" };
const KINDS = new Set(Object.values(SUF)), SMALL = /^(of|the|to|and|de|del|la|las|los|el|y)$/i;
const FULL = { N: "North", S: "South", E: "East", W: "West", NE: "Northeast", NW: "Northwest", SE: "Southeast", SW: "Southwest" };
const NUM = /^\d+[A-Za-z]?$/, is = (o, k) => Object.prototype.hasOwnProperty.call(o, k.toLowerCase());
/* A road with a number is written a dozen ways: see numbered() in places/travel-times.py, whose rules these are. */
const EAST = "Connecticut|Delaware|Illinois|Indiana|Maine|Maryland|Massachusetts|New Hampshire|New Jersey|New York|Ohio|Pennsylvania|Rhode Island|Vermont|Virginia|West Virginia";
const WEST = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Florida|Georgia|Hawaii|Idaho|Iowa|Kansas|Kentucky|Louisiana|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Mexico|North Carolina|North Dakota|Oklahoma|Oregon|South Carolina|South Dakota|Tennessee|Texas|Utah|Washington|Wisconsin|Wyoming";
const KIND = [
  ["u ?s(?:[ -](?:hwy|highway|route|rte|rt))?", "US "],
  ["(?:i|i ?h|interstate(?: (?:hwy|highway))?)", "I-"],
  ["(?:farm to market(?: rd| road)?|f ?m(?: rd| road)?)", "FM "],
  ["(?:ranch(?: to market)?(?: rd| road)?|r ?m(?: rd| road)?)", "RM "],
  ["(?:(?:co|county|cnty) (?:rd|road)|cr)", "County Rd "],
  ["(?:state|st) (?:rd|road)", "State Rd "],
  ["(?:historic )?(?:@ANY@ )?(?:state |st )?(?:route|rte|rt)", "Route "],
  ["(?:@ANY@ )?(?:state |st |trunk )?(?:hwy|highway)", "Highway "],
  ["(?:@EAST@)", "Route "],
  ["(?:@WEST@)", "Highway "],
  ["s ?r", "SR "]
].map(([a, b]) => [new RegExp("^(?:(?:[NSEW]|[NS][EW]|North|South|East|West) )?" + a.replace("@ANY@", `(?:${EAST}|${WEST}|[A-Z]{2})`).replace("@EAST@", EAST).replace("@WEST@", WEST)
  + "[ -]{0,3}(\\d{1,4}(?!\\d)(?:[A-Z](?![A-Z\\d]))?)(?![A-Z]|-\\d)(?: [NSEW](?= b))?(?: ?-?(?:(byp|bypass|by-pass|by pass)|(bus|business))\\b)?(?! ?-?(?:bus|business|byp|bypass|alt|alternate|truck|spur|connector|conn|ext|extension|toll|st|street|ave|avenue|dr|drive|blvd|boulevard|ln|lane|way|cir|circle|pl|pkwy)\\b)", "i"), b]);
const TWO = new Set("9W 11E 11W 19E 19W 25E 25W 31E 31W 35E 35W 45E 45W 49E 49W 70N 70S 99E 99W".split(" "));   // split roads: any other N, S, E or W is a direction
const ONE = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
function numbered(r0) {
  const r = r0.replace(/\./g, "").replace(/\b(hwy|highway) (one|two|three|four|five|six|seven|eight|nine|ten)\b/i, (_, h, n) => `${h} ${ONE[n.toLowerCase()]}`).split(/\s+/).filter(Boolean).join(" ")
    .replace(/\b(89|25|90) A$/, "$1A").replace(/\b(\d{2,3})bl\b/gi, "$1 Business");
  const own = /^(\d{1,3}) (?:hwy|highway)\b/i.exec(r);   // 24 Highway, around Kansas City
  if (own) return `Highway ${own[1]}`;
  for (const [rx, kind] of KIND) {
    const m = rx.exec(r);
    if (!m) continue;
    let n = m[1].toUpperCase();
    if (/[NSEW]$/.test(n) && (!TWO.has(n) || (kind === "I-" && !n.startsWith("35")))) n = n.slice(0, -1);
    return kind + n + (m[2] ? " Bypass" : !m[3] ? "" : kind === "I-" ? " Business Loop" : " Business");
  }
  return "";
}
function streetOf(st) {
  const m = st.replace(/^(\d+[A-Z]?(?: [NSEW])?) (?:RM|RR)[ -](\d{3,4})\b/, "$1 Ranch Rd $2").split(/,|\s(?:ste|suite|unit|#|apt|bldg|building|fl(?!-\d|\s\d{3})|floor|rm|room|space|spc)\b\.?/i)[0].trim().match(/^\d+[A-Za-z]?(?:\s*-\s*(?:\d+[A-Za-z]?|[A-Za-z](?=\s)))?(?:\s+(?:[-–]\s+)?|-(?=[A-Z][a-z]{2}))(.+)$/);
  if (!m) return "";
  const own = STATE_NO.exec(m[1]);
  if (own) return `${own[1]}-${own[2]}`;   // NJ-36
  const no = numbered(m[1]);
  if (no) return no;
  /* US-98, U.S. Hwy 98 and Us Highway 98 are one road. */
  const raw = m[1].replace(/\./g, "").replace(/\bU ?S[\s-]*(?:hwy|highway|route|rte)?[\s-]*(\d+[A-Z]?)\b/i, "US $1")
    .replace(/\b(\d+) (st|nd|rd|th)(?= (?:st|street|ave|avenue|av|rd|road|pl|place|dr|drive|ln|lane|ct|court|blvd|way)\b)/gi, "$1$2").split(/\s+/).filter(Boolean);   // 25 Th Ave
  let w = [];
  for (let i = 0; i < raw.length; i++) {
    const x = raw[i], nxt = raw[i + 1] || "", after = raw[i + 2] || "";
    if (w.length === 1 && /^ave(nue)?$/i.test(w[0]) && x.length === 1) { w.push(x); break; }   // Avenue W
    /* "W 57th St" is 57th St, but West End Ave, South St and S St are streets of their own, and "E St Mary Blvd" is St Mary Blvd. */
    if (is(CMP, x) && !(/^(end|shore|side)$/i.test(nxt) || (!w.length && is(SUF, nxt) && (!after || (is(CMP, after) && !(/^avenue$/i.test(nxt) && after.length === 1)))) || (!w.length && /^peachtree$/i.test(nxt) && /^st(reet)?$/i.test(after)))) continue;
    w.push(x);
  }
  if (!w.length) return "";
  if (/^\d+$/.test(w[0])) {   // a numbered grid: 12300 South, also "12300 S Draper"
    const k = raw.indexOf(w[0]) + 1, d = raw.slice(k + 1).some((x) => is(SUF, x)) ? "" : CMP[(raw[k] || "").toLowerCase()];
    if (d || w.length === 1) return d ? `${w[0]} ${d}` : "";
  }
  if (/^(ave|avenue|loop)$/i.test(w[0]) && w.length > 1 && (w[1].length === 1 || NUM.test(w[1]))) w = w.slice(0, 2);
  else {
    /* Nothing after the word that says what kind of road it is: a town, a suite, a county. */
    let j = w.findIndex((x, k) => k >= 1 && is(SUF, x));
    if (j > 0) {
      if (/^st$/i.test(w[j]) && /^(port|old|mt|fort|ft|new|grand|sault)$/i.test(w[j - 1])) { const k = w.slice(j + 1, j + 4).findIndex((x) => is(SUF, x)); if (k >= 0) j += 1 + k; }   // Port St Lucie Blvd
      while (j + 1 < w.length && is(SUF, w[j + 1])) j++;
      w[j] = SUF[w[j].toLowerCase()];
      if (j + 2 === w.length && NUM.test(w[j + 1]) && /^(Hwy|Route|Rd|Loop)$/.test(w[j])) j++;
      w = w.slice(0, j + 1);
    }
  }
  if (w.length > 1 && /^ave(nue)?$/i.test(w[0])) w[0] = "Avenue";
  if (w.length > 1 && /^pk$/i.test(w[0])) w[0] = "Park";
  if (w.length > 1 && is(ORD, w[0])) w[0] = ORD[w[0].toLowerCase()];
  w = w.map((x, i) => (/^\d+(st|nd|rd|th)$/i.test(x) || (i && SMALL.test(x)) ? x.toLowerCase() : SMALL.test(x) || (x === x.toUpperCase() && /[A-Z]/.test(x) && x.length > 3) ? cap(x.toLowerCase()) : x[0].toUpperCase() + x.slice(1)));
  const s = w.join(" ").replace(/^(?:US|U S) (?:Hwy|Highway|Route) (\d+\w?)$/i, "US $1").replace(/^(?:[A-Z]{2} |State |St )?(?:Route|Rte) (\d+\w?)$/, "Route $1")
    .replace(/^(?:[A-Z]{2} |State |St )?(?:Hwy|Highway) (\d+(?:-\d+)?\w?)$/, "Highway $1").replace(/^(?:Farm to Market(?: Rd| Road)?|Fm|F M) ?(\d+)(?: Rd| Road)?$/i, "FM $1")
    .replace(/^(?:Ranch(?: to Market)?(?: Rd| Road)?|Rm|R M) ?(\d+)(?: Rd| Road)?$/i, "RM $1").replace(/^(?:Ih|I H|I|Interstate)[ -]{0,2}(\d+)(?: (?:Frontage|Service|Access|Feeder) Rd)?$/i, "I-$1")
    .replace(/^(US \d+\w?) (?:Frontage|Service|Access|Feeder) Rd$/, "$1")
    .replace(/^West Peachtree St$/, "W Peachtree St").replace(/^Pennsylvania Plaza$/, "Penn Plaza").replace(/^Rd (\d+)$/, "Road $1").replace(/^([NSEW]|[NS][EW]) (Blvd|Rd|Hwy|Pkwy|Dr|Way|Ln|Cir|Ter|Fwy|Expy|Loop)$/i, (_, d, k) => `${FULL[d.toUpperCase()]} ${k}`);   // South Blvd in Charlotte, Northwest Hwy in Dallas
  if (/^(?:(?:State|County|US|Interstate|Frontage|Service|Access) )?(?:Rd|Hwy|Highway|Route)$/.test(s)) return "";   // a kind of road, not a name
  return s.length >= 3 && s.length <= 34 ? s : "";
}
/* Each spelling in a list of streets, and the one to print for it: see plain and one_name in places/travel-times.py. */
const plain = (n) => {
  const s = n.normalize("NFKD").replace(/[\u0300-\u036fʻ‘’'`]/g, "").toLowerCase().replace(/^(\d+) byp(?:ass)?$/, "highway $1"), no = ROAD_NO.exec(s);
  return no ? `#${no[1]}` : s.replace(/^(?:us|route|highway|hwy|sr|[a-z]{2})[ -](\d+[a-z]?) (bypass|business)$/, "#$1 $2").replace(/[\s–—-]+/g, " ").replace(/^(?:(?:dr|doctor|rev|reverend) )?(?:martin l(?:uther)? king|m l king|mlk|m l k)\b(?: (?:jr|junior))?/, "mlk").replace(/^([nsew]) (?=(?:end|shore|side)\b)/, (_, c) => `${CMP[c].toLowerCase()} `);
};
/* "Route 36", "Highway 36" and "NJ-36" on one list are one road. A county's numbers are its own. */
const ROAD_NO = /^(?:us|route|highway|hwy|loop|state (?:rd|road|route|hwy|highway)|(?!cr|rd|dr|st|ct|pl|co)[a-z]{2})[ -](\d+[a-z]?)$/;
const STATE_NO = /^(?:[NSEW]\.?\s+)?(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])[\s-](\d+[A-Z]?)\b/;
const ALSO = require("../data/road-names.json").also;
/* One letter more, less or different. */
function oneOff(a, b) {
  if (a.length > b.length) [a, b] = [b, a];
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(a.length === b.length ? i + 1 : i) === b.slice(i + 1);
}
function oneName(names) {
  const by = new Map(), ends = new Map(), to = new Map();
  names.filter(Boolean).forEach((n) => { const k = plain(n), b = by.get(k) || by.set(k, new Map()).get(k); b.set(n, (b.get(n) || 0) + 1); });
  const size = (k) => [...by.get(k).values()].reduce((a, v) => a + v, 0), best = (k) => [...by.get(k)].sort((a, b) => b[1] - a[1])[0][0], kind = (k) => KINDS.has(best(k).split(" ").pop());
  for (const k of by.keys()) if (k.includes(" ") && kind(k)) { const r = k.slice(0, k.lastIndexOf(" ")); ends.set(r, [...(ends.get(r) || []), k]); }
  /* Range Line Rd and Rangeline Rd, Oakbrook Ctr and Oakbrook Center. */
  const flat = new Map();
  for (const k of by.keys()) { const q = k.replace(/\bcent(?:er|re)\b/g, "ctr").replace(/[^a-z0-9#]/g, ""); flat.set(q, [...(flat.get(q) || []), k]); }
  for (const ks of flat.values()) { const f = ks.slice().sort((x, y) => size(y) - size(x) || (x < y ? 1 : -1))[0]; ks.forEach((k) => { if (k !== f) to.set(k, f); }); }
  for (const k of by.keys()) if (ends.has(k) && !to.has(k) && (!kind(k) || best(k).endsWith(" Mall"))) { const f = ends.get(k).sort((a, b) => size(b) - size(a))[0]; if (size(k) > 2 * size(f)) to.set(f, k); else to.set(k, f); }
  for (const k of by.keys()) if (k.endsWith(" mall") && by.has(k.slice(0, -5)) && !to.has(k) && !to.has(k.slice(0, -5))) { const [a, b] = [k, k.slice(0, -5)].sort((x, y) => size(x) - size(y) || (x < y ? -1 : 1)); to.set(a, b); }   // Denver's 16th St Mall is 16th St
  /* Veterans Memorial Blvd is Veterans Blvd to half of those on it. */
  for (const k of by.keys()) { const o = k.replace(" memorial ", " "); if (o !== k && o.includes(" ") && by.has(o) && !to.has(k) && !to.has(o)) { const [a, b] = [k, o].sort((x, y) => size(x) - size(y) || (x < y ? -1 : 1)); to.set(a, b); } }
  /* US 183 is Research Blvd in Austin. */
  for (const [k, names] of Object.entries(ALSO)) for (const o of names) if (by.has(k) && by.has(o) && !to.has(k) && !to.has(o)) { const [a, b] = [k, o].sort((x, y) => size(x) - size(y) || (x < y ? -1 : 1)); to.set(a, b); }
  /* A street misspelt on one listing is still that street: "Cattleman Rd" next to fifteen on Cattlemen Rd. */
  const cutAt = (k) => k.lastIndexOf(" "), long = [...by.keys()].filter((k) => !to.has(k) && /^[a-z' ]+$/.test(k) && cutAt(k) >= 6);
  for (const k of long) {
    const real = long.find((o) => size(o) >= 3 * size(k) && o.slice(0, 3) === k.slice(0, 3) && o.slice(cutAt(o)) === k.slice(cutAt(k)) && oneOff(k.slice(0, cutAt(k)), o.slice(0, cutAt(o))));
    if (real) to.set(k, real);
  }
  const end = (k) => { for (let i = 0; i < 4 && to.has(k); i++) k = to.get(k); return best(k); };
  return (n) => { const k = plain(String(n || "")); return by.has(k) ? end(k) : ""; };
}
/* Places by street: [name, places], in the order they come. */
function onStreets(ps) {
  const say = oneName(ps.map((p) => streetOf(p.st))), m = new Map();
  ps.forEach((p) => { const s = say(streetOf(p.st)); if (s) m.set(s, [...(m.get(s) || []), p]); });
  return [...m];
}
function byStreet(x, { h, intro, max }) {
  const L = shownOf(x, max);
  x.shown = L;
  const top = onStreets(L).map(([s, ps]) => ({ s, ps })).filter((g) => g.ps.length >= 3).sort((a, b) => b.ps.length - a.ps.length).slice(0, 6);
  const on = new Set(top.flatMap((g) => g.ps.map((p) => p.i)));
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${block(x, [...top.map((g) => [g.s, g.ps, `${g.ps.length} on this list`]), [top.length ? "On other streets" : "Nearest first", L.filter((p) => !on.has(p.i))]])}`;
}
/* 5. By the kind of stop. */
function byNeed(x, { h, intro, max, names = {} }) {
  const L = shownOf(x, max);
  x.shown = L;
  const seen = new Set();
  const take = (f) => L.filter((p) => !seen.has(p.i) && f(p) && seen.add(p.i));
  const groups = [[names.sit || "Sit down and be served", take(W.sit)], [names.quick || "Counter service and fast food", take((p) => p.quick)],
    [names.coffee || "Coffee and breakfast", take((p) => p.coffee || p.c === "Bakery" || p.c === "Donuts" || p.c === "Bagels")], [names.sweet || "Something sweet", take((p) => p.sweet)], [names.rest || "Everything else", take(() => true)]];
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${block(x, groups)}`;
}
/* By kitchen, the kind there is most of first. */
function byKind(x, { h, intro, max, top = 7 }) {
  const L = shownOf(x, max);
  x.shown = L;
  const m = new Map();
  L.forEach((p) => { if (p.c) m.set(p.c, [...(m.get(p.c) || []), p]); });
  const big = [...m].filter(([, ps]) => ps.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, top);
  const on = new Set(big.flatMap(([, ps]) => ps.map((p) => p.i)));
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${block(x, [...big.map(([k, ps]) => [k, ps, `${ps.length}, the nearest ${an(away(ps[0], x.car))}`]), ["One of a kind here", L.filter((p) => !on.has(p.i))]])}`;
}
/* 6. A table, for a visit planned against a clock. */
const COLS = {
  go: ["Getting there", (x, p) => away(p, x.car)], what: ["Food", (x, p) => p.c || "—"],
  opens: ["Opens", (x, p) => (p.h24 ? "24 hours" : p.from ? cap(fromWords(p).replace(/^opens /, "")) : "Not posted")],
  shuts: ["Closes", (x, p) => (p.h24 ? "Open 24 hours" : p.till && tillWords(p) ? cap(tillWords(p).replace(/^to /, "")) : "Not posted")],
  book: ["Tables", (x, p) => (p.books ? "Takes reservations" : p.seats >= 60 ? `${p.seats} seats` : p.quick ? "Counter service" : p.coffee ? "Café" : "Walk in or call")],
  back: ["There, 25 minutes, and back", (x, p) => (p.min === null ? "—" : `${p.min * 2 + 25} min`)],
  left: ["Time to eat in a 35-minute charge", (x, p) => { const m = p.w; return m === null || m * 2 >= 30 ? "Take it to the car" : `${35 - m * 2} min`; }],
};
function table(x, { h, intro, cols, max = 30 }) {
  let L = shownOf(x, max), rest = [];
  if ((cols.includes("opens") || cols.includes("shuts")) && x.L.filter((p) => p.h).length >= 5) {
    L = x.L.filter((p) => p.h).slice(0, Math.min(max, 26));
    rest = x.L.filter((p) => !p.h).slice(0, 16);
  }
  x.shown = [...L, ...rest].sort((a, b) => (a.min === null ? 99 : a.min) - (b.min === null ? 99 : b.min) || a.mi - b.mi);
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}
      <table class="tbl vf-tbl">
        <thead><tr><th>Place</th>${cols.map((c) => `<th>${COLS[c][0]}</th>`).join("")}</tr></thead>
        <tbody>
${L.map((p) => `          <tr><th scope="row">${link(p)}<br><span class="addr">${esc(p.st)}</span></th>${cols.map((c) => `<td data-label="${esc(COLS[c][0])}">${esc(COLS[c][1](x, p))}</td>`).join("")}</tr>`).join("\n")}
        </tbody>
      </table>${rest.length ? `
      <h3>Hours not posted <span class="band">open, but call first</span></h3>${listHtml(x, rest)}` : ""}`;
}

/* ---- shorter sections -------------------------------------------------------- */
/* A short list for one need, with a line of its own. Nothing when fewer than `need` fit. */
function shortlist(x, { h, intro, need = 2, n = 6, late, early, empty, ...q }) {
  const m = late || early ? null : meal(h), fits = m ? once(find(x, { ...q, t: both(q.t, m), n: 60 })) : [];
  const ps = fits.length >= need ? fits : once(find(x, { ...q, n: 60 }));
  if (ps.length < need) {
    return empty ? `
      <h2>${esc(h)}</h2>
      <p>${typeof empty === "function" ? empty(x, ps) : empty}</p>` : "";
  }
  const total = ps.length;
  /* Chosen with a lean toward posted hours, shown by the trip. */
  const locals = /independents? (?:ones )?first/i.test(typeof intro === "string" ? intro : "");
  const li = ps.slice(0, n).sort((a, b) => (locals ? a.chain - b.chain : 0) || trip(x, a) - trip(x, b) || a.mi - b.mi).map((p) => {
    const t = late ? tillWords(p) : early ? fromWords(p) : p.h ? hoursLine(p.h) : "";
    return `<li>${link(p)}${p.c ? `, ${esc(low(p.c))}` : ""}, ${esc(away(p, x.car))}${t ? ` <span class="tg">${esc(t)}</span>` : ""}</li>`;
  });
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${typeof intro === "function" ? intro(x, total, ps) : intro}</p>` : ""}
      <ul class="ss-short">
        ${li.join("\n        ")}
      </ul>`;
}
/* Close on the map, far on foot. */
function barriers(x, { h, intro }) {
  const straight = (p) => p.mi * 20.1;
  const L = x.L.filter((p) => p.mi <= 0.75 && !p.shy && ((p.wc !== null && p.wc - straight(p) >= 8 && p.wc >= straight(p) * 1.85) || (p.wc === null && p.mi <= 0.5)))
    .sort((a, b) => a.mi - b.mi).slice(0, 5);
  if (L.length < 2) return "";
  const m = (p) => `${p.mi < 0.1 ? "0.1" : Math.round(p.mi * 10) / 10}`;
  /* The list above is timed from the edge, so say when this is not: 8 minutes there, 12 here. */
  const mid = x.A.edge ? `Minutes here are from the middle of ${esc(x.grounds)}, not the edge.` : "";
  return `
      <h2>${esc(h)}</h2>
      <p>${intro || `A straight line lies. These are near on the map, but the streets and paths go the long way round${mid ? "." : ":"}`}${mid ? ` ${mid}` : ""}</p>
      <ul class="ss-short">
        ${L.map((p) => `<li>${link(p)}: ${m(p)} miles in a straight line, ${p.wc === null ? "and the map shows no way to walk it" : `${an(`${p.wc}-minute walk`)}`}${p.d !== null ? `, ${p.d} ${plural(p.d, "minute")} by car` : ""}</li>`).join("\n        ")}
      </ul>`;
}
/* The streets with the most, for a group that would rather look at doors than a list. */
function streets(x, { h, intro }) {
  const say = oneName([...(x.A.st || []).flatMap(([s, n]) => Array(n).fill(s)), ...x.L.map((p) => streetOf(p.st))]);
  const by = new Map(); (x.A.st || []).forEach(([s, n]) => by.set(say(s), (by.get(say(s)) || 0) + n));   // one road under two spellings is one line
  const st = [...by].filter((s) => s[0] && s[1] >= 4).map(([s, n]) => [s, n, once(x.L.filter((p) => say(streetOf(p.st)) === s && !p.shy))])
    .filter((s) => s[2].length).slice(0, 3);
  if (st.length < 1) return "";
  intro = [intro, `Counted within ${x.base}.`].filter(Boolean).join(" ");
  const li = st.map(([s, n, ps]) => {
    return `<li><strong>${esc(s)}</strong>: ${n} places${ps.length ? `, starting ${esc(an(away(ps[0], x.car))).replace(/^(an?) (\d+)-min (walk|drive)$/, "$1 $2-minute $3 away").replace("on site", "right there")} with ${and(ps.slice(0, 3).map(link))}` : ""}</li>`;
  });
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}
      <ul class="ss-short">
        ${li.join("\n        ")}
      </ul>`;
}
/* Where in the airport, when the address says: "Terminal A, Gate 21", "Concourse C", "before security". */
function gateOf(st) {
  const s = st.replace(/\b([A-Z]) (Terminal|Concourse)\b(?! (?:[A-Z0-9]{1,3}\b|Rd|Road|Dr|Drive|Pkwy|Parkway|Blvd|Access|Cir|Circle|Loop|Way|Area))/g, "$2 $1"), out = [];
  for (const m of s.matchAll(/\b(Terminal|Concourse) ([A-Z]{1,2}|\d{1,2})(-(?:East|West|North|South))?(?=$|[\s,#-])/g)) out.push(`${m[1]} ${m[2]}${m[3] || ""}`);
  const g = /\b(Gate|Terminal|Concourse) ([A-Z]\d{1,3}|\d{1,3})\b/g, no = [...s.matchAll(g)].find((m) => m[1] === "Gate" || /[A-Z]\d/.test(m[2])), side = /\b([A-Z]) Gates?\b/.exec(s);
  if (no) out.push(`${no[1] === "Gate" ? "" : "by "}Gate ${no[2]}`); else if (side) out.push(`${side[1]} gates`);
  if (!out.length && /\bMain Terminal\b/.test(s)) out.push("main terminal");
  if (/\bpre-?\s?s(?:ecurity)?\b/i.test(s)) out.push("before security"); else if (/\bpost-?\s?security\b/i.test(s)) out.push("past security");
  return [...new Set(out)].join(", ");
}
/* What is inside an airport, so nobody drives out for what is down the concourse. */
function inside(x, { h, intro }) {
  const own = (p) => ({ ...p, n: p.n.replace(/\s+at (?:the )?[^,]*\bairport$/i, "").replace(/\s*[-–—,(]\s*[^-–—(]*\b(?:airport|terminal|concourse|gate)\b.*$/i, "").trim() || p.n, at: gateOf(p.st) });
  const all = (x.A.inn || []).map(own), ps = once(all.sort((a, b) => (a.at ? 0 : 1) - (b.at ? 0 : 1) || (a.h ? 0 : 1) - (b.h ? 0 : 1)));
  if (ps.length < 2) return "";
  const seen = new Set(), some = ps.some((p) => p.at);
  const one = (p) => { const t = [p.at, p.h ? usual(p.h).replace(/^(?:Daily|Most|Some|Open)\b/, (m) => m.toLowerCase()) : ""].filter(Boolean).join(", "); return `<a href="${esc(mapsLink(p))}" rel="nofollow noopener" target="_blank">${esc(p.n)}</a>${t ? ` (${esc(t)})` : ""}`; };
  const li = [["Restaurants and bars", W.sit], ["Coffee, or something sweet", (p) => p.coffee || p.sweet || p.c === "Bakery"], ["Quick", () => true]].map(([t, f]) => {
    const g = ps.filter((p) => !seen.has(p.i) && f(p) && seen.add(p.i)).sort((a, b) => a.chain - b.chain), top = g.length > 9 ? g.slice(0, 8) : g;
    return g.length ? `<li><strong>${t}</strong>: ${and([...top.map(one), ...(g.length > top.length ? [`${num(g.length - top.length)} more`] : [])])}</li>` : "";
  }).filter(Boolean);
  return `
      <h2>${esc(h)}</h2>
      <p>${intro} ${cap(num(ps.length))} ${plural(ps.length, "name")} inside passed the same open check as the rest of this page. Most airport food is past security, so you need a boarding pass to reach it, and none of it is in the counts here.${some ? " The terminal or gate is given where the listing has one." : ""}</p>
      <ul class="ss-short">
        ${li.join("\n        ")}
      </ul>`;
}
/* What the food is: the counts, and the nearest of each. */
function cravings(x, { h, n = 8, intro }) {
  const cu = (x.A.cu || []).filter((c) => c[1] >= 2 && x.L.some((q) => q.c === c[0] && !q.shy)).slice(0, n);
  if (cu.length < 3) return "";
  const li = cu.map(([lab, k, g]) => {
    const p = x.L.find((q) => q.c === lab && !q.shy);
    const href = g ? (g.startsWith("diet:") ? `/diet/${g.slice(5)}` : `/food/${g}`) : "";
    const name = href && x.guides.has(href) ? `<a href="${href}">${esc(lab)}</a>` : `<strong>${esc(lab)}</strong>`;
    return `<li>${name}: ${k}${p ? `, nearest ${link(p)}, ${esc(away(p, x.car))}` : ""}</li>`;
  });
  return `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}
      <ul class="ss-short">
        ${li.join("\n        ")}
      </ul>`;
}
/* The places drawn by distance and direction. */
function map(x, { h, intro }) {
  const rows = (x.shown || shownOf(x)).filter((p) => !x.car || p.mi <= 8);
  const s = side(x, rows);
  const words = s ? (s.lopsided ? `${s.n} of the ${s.of} drawn here are ${s.dir} of ${x.noun}, so start that way.` : `They sit on every side of ${x.noun}; no one direction holds half of them.`) : "";
  const m = mapHtml(x, rows, { from: x.noun, label: x.label || "Here", streets: (x.A.st || []).slice(0, 3), title: `Map of the places to eat around ${x.name}` });
  return m ? `
      <h2>${esc(h)}</h2>${intro ? `
      <p>${intro}</p>` : ""}${m}${words ? `
      <p>${words}</p>` : ""}` : "";
}
/* How the page knows these are open. Counts from the group the page describes. */
/* How much of it is not a chain, of what we could confirm: small-town independents without a website are the hardest to
   check. In words while the numbers are small: "100% of the places" says little about one place. */
function indep(x) {
  const { ind, n } = x.A, where = `we could confirm within ${x.base}`;
  if (!n) return "";
  if (n === 1) return `The only place ${where} is ${ind ? "independent" : "part of a chain"}.`;
  const more = ind < 0.2 * n ? " Independents are harder to check from afar than chains, so there may be more." : "";
  if (!ind) return `Everything ${where} is part of a chain.${more}`;
  if (ind === n) return `${n === 2 ? "Both places" : `All ${num(n)} places`} ${where} are independent.`;
  return `${n < 8 ? `${cap(num(ind))} of the ${num(n)}` : `${Math.round((100 * ind) / n)}% of the`} places ${where} ${n < 8 ? plural(ind, "is", "are") : "are"} independent.${more}`;
}
function evidence(x, { h } = {}) {
  const A = x.A, bits = [];
  h = h || vary(x, "ev", ["How we know these are open", "What was checked before a place got on this page", "Why you can trust these are open"]);
  if (A.ins) bits.push(`${fmt(A.ins)} ${plural(A.ins, "is", "are")} on a current government health-inspection list`);
  if (A.own) bits.push(`${fmt(A.own)} ${plural(A.own, "has its", "have their")} address or phone number on ${plural(A.own, "its", "their")} own live website`);
  if (A.brd) bits.push(`${fmt(A.brd)} ${plural(A.brd, "is", "are")} on ${plural(A.brd, "its", "their")} brand's own store list`);
  if (A.kept && bits.length) bits.push(`${fmt(A.kept)} ${plural(A.kept, "is a record its owner keeps", "are records their owners keep")}`);
  const where = x.city ? `in ${esc(x.name)} within ${x.base} of the center` : `within ${x.base}`, one = A.n === 1;
  const checked = !A.n ? `Nothing ${where} passed. What is listed is farther out, and passed the same check.` : `${one ? `The one place ${where}` : `Of the ${fmt(A.n)} places ${where},`} ${!bits.length ? (one ? "is a listing its owner maintains." : "all are listings their owners maintain.") : one ? `${and(bits.map((b) => b.replace(/^1 /, "")))}.` : `${and(bits)} (some more than one).`}`;
  return `
      <h2>${esc(h)}</h2>
      <p>Map listings outlive restaurants, so nothing gets on this page on a map's word alone unless its owner keeps the record. ${checked} ${A.hrs ? `${one ? "It posts its" : `${fmt(A.hrs)} ${plural(A.hrs, "posts its", "post their")}`} hours, read in ${CHECKED[1]}${x.season === "quiet" ? ", which also makes them off-season hours" : x.season === "busy" ? ", the busy season here" : x.term ? ", between terms at most schools, so a place that keeps the school calendar may differ once classes are on" : ""}.` : ""}
        Hours change and kitchens stop before doors close, so call before a long trip. <a href="/about/data">How each listing is checked</a>.</p>`;
}

/* ---- answers for the questions --------------------------------------------- */
/* Each returns a sentence or two from this page's data, or null. */
const nm = (x, p, when) => `${p.n} (${[p.c ? low(p.c) : "", away(p, x.car), when === "late" ? tillWords(p) : when === "early" ? fromWords(p) : ""].filter(Boolean).join(", ")})`;
const few = (x, ps, n, when) => and(once(ps).slice(0, n).map((p) => nm(x, p, when)));
/* A page keeps the nearest sixty to ninety places; where there are more, what fits among them is "at least" so many. */
const atLeast = (x, n) => (x.A.n > x.L.length ? `at least ${num(n)}` : num(n));
/* "Yes" only where the question was a yes-or-no one. */
const yesTo = (q) => (/^(Can|Is|Are|Do|Does|Will)\b/.test(q || "") ? "Yes. " : "");
/* The places for an answer. A question about lunch or dinner leaves out a place whose posted hours miss that meal, and `at` says so. */
function askFor(x, q, o) {
  const m = meal(q || ""), all = find(x, o), ps = m ? find(x, { ...o, t: both(o.t, m) }) : all;
  return ps.length ? { ps, at: ps.slice(0, 3).some((p, i) => p !== all[i]) ? (LUNCH.test(q) ? " for lunch" : " for dinner") : "" } : { ps: all, at: "" };
}
const ANS = {
  walk: (x, q = "") => {
    const or = /or is it a drive/.test(q), yes = or ? "You can walk: " : yesTo(q) ? "Yes: " : "";
    /* Food past the gate takes a ticket, so it is counted apart from what someone can walk out to. */
    const inn = x.L.filter((p) => p.inside && p.w !== null), [a, b, c] = x.A.w.map((n, i) => Math.max(0, n - inn.filter((p) => p.w <= 5 * (i + 1)).length)), near = find(x, { w: W.any, near: true, n: 3 });
    const more = inn.length ? ` ${cap(num(inn.length))} more ${plural(inn.length, "is", "are")} ${inn[0].inside}.` : "";
    if (!c && !b) { const p1 = near[0]; return `${/^How many/i.test(q) ? "None that we could confirm" : `${or ? "It is a drive. " : yes ? "Not really. " : ""}No open place we could confirm is`} within a 15-minute walk of ${x.noun}.${more}${p1 ? ` The nearest is ${nm(x, p1)}.` : ""}`; }
    const off = /off campus/.test(q), foot = once(x.L.filter((p) => p.w !== null && p.w <= 20 && !p.shy && !p.sweet && (!off || p.w > 0)).sort((m, n) => m.w - n.w)).slice(0, 3);
    const cake = foot.length && x.L.some((p) => p.sweet && !p.shy && p.w !== null && p.w < foot[0].w && (!off || p.w > 0)) ? ", sweets aside," : "";
    const near5 = a ? `${num(a)} within a 5-minute walk` : "", near10 = b && b > a ? (a ? `${num(b)} within 10` : `${num(b)} within a 10-minute walk`) : "";
    const near15 = c > b ? (a || b ? `${num(c)} within 15` : `${num(c)} within a 15-minute walk`) : "";
    const counts = and([near5, near10, near15].filter(Boolean));
    return `${yes || ""}${yes ? counts : cap(counts)}${x.A.edge ? `, timed from the edge of ${x.grounds}` : ""}.${foot.length ? ` The nearest${off ? " off campus" : ""}${cake} ${plural(foot.length, "is", "are")} ${and(foot.map((p) => `${p.n} (${p.w <= 0 ? "on site" : `${p.w} min`})`))}.` : ""}${more}`;
  },
  drive: (x) => { const [a, b] = x.A.d, p = find(x, { w: W.sit, near: true, n: 2 }); return a || b ? `${a ? `${cap(num(a))} ${plural(a, "place is", "places are")} within a 5-minute drive and ${num(b)} within 10` : `No open place is within a 5-minute drive, but ${num(b)} ${plural(b, "is", "are")} within 10`}, without traffic.${p.length ? ` The nearest sit-down ${plural(p.length, "meal is", "meals are")} at ${few(x, p, 2)}.` : ""}` : null; },
  late: (x) => {
    const ps = find(x, { t: T.late(92), near: true });
    if (!ps.length && !x.L.some((p) => p.h)) return `We can't say: no place on this page posts its hours. Call a nearby bar and grill before you count on it.`;
    if (!ps.length) return `None of the places here with posted hours stays open to 11 PM. ${x.A.hrs ? `Hours are posted for ${fmt(x.A.hrs)} of ${fmt(x.A.n)}` : "Few places out here post theirs"}, so a call to a nearby bar and grill is worth making.`;
    const n = atLeast(x, ps.length);
    return vary(x, "al", [`${cap(n)} ${plural(ps.length, "place")} nearby ${plural(ps.length, "posts", "post")} hours to 11 PM or later on a Friday or Saturday. Closest: ${few(x, ps, 3, "late")}. Kitchens can stop earlier than the door.`,
      `Closest, by the hours they post for Friday and Saturday: ${few(x, ps, 3, "late")}. ${ps.length > 3 ? `In all, ${n} nearby run to 11 PM or later. ` : ""}Ask when the kitchen stops.`,
      `By posted hours ${n} nearby ${plural(ps.length, "runs", "run")} to 11 PM or later on a weekend night, starting with ${few(x, ps, 3, "late")}. The kitchen may close first.`]);
  },
  h24: (x, q) => { const ps = find(x, { t: T.h24, near: true }); if (ps.length) return `${yesTo(q)}${few(x, ps, 3)} ${plural(ps.length, "posts", "post")} 24-hour service${ps.length === 1 ? "" : ", nearest first"}.`; const l = find(x, { t: T.late(96), n: 2 }); return `No place we could confirm within ${x.base} posts 24-hour service.${l.length ? ` Open latest: ${few(x, l, 2, "late")}.` : ""}`; },
  early: (x) => { const ps = find(x, { t: T.by(28) }); return ps.length ? `${cap(atLeast(x, ps.length))} ${plural(ps.length, "place")} nearby ${plural(ps.length, "opens", "open")} by 7 AM on most days: ${few(x, ps, 3, "early")}${ps.length > 3 ? ", among them" : ""}.` : null; },
  breakfast: (x, q = "") => { const eggs = /brunch/i.test(q) ? find(x, { w: W.brunch, t: T.by(44) }) : [], ps = [...eggs, ...find(x, { w: W.morning, t: T.by(34) }).filter((p) => !eggs.includes(p))]; if (ps.length < 1) { const q = find(x, { w: W.morning, near: true, n: 2 }); return q.length ? `The nearest breakfast ${plural(q.length, "kind of place is", "kinds of place are")} ${few(x, q, 2)}; ${plural(q.length, "its", "their")} hours are not posted, so call first.` : null; } return `${few(x, ps, 3, "early")}${ps.length > 3 ? `, and ${x.A.n > x.L.length ? "at least " : ""}${num(ps.length - 3)} more nearby` : ""}.`; },
  /* The same for a team of children: nowhere that is a bar first, and nowhere dressed up. */
  team: (x, q) => ANS.group(x, q, (p) => W.big(p) && !p.pours && !p.nice && !(p.price >= 3)),
  group: (x, q, w = W.big) => { const { ps } = askFor(x, q, { w, local: true }); return ps.length ? `Call ahead at a place that books tables or has the room: ${and(ps.slice(0, 3).map((p) => `${p.n} (${[away(p, x.car), p.books ? "takes reservations" : "", p.seats >= 100 ? `${p.seats} seats` : ""].filter(Boolean).join(", ")})`))}.` : null; },
  sit: (x, q) => { const { ps, at } = askFor(x, q, { w: W.sit, near: true }); return ps.length ? `The closest sit-down ${plural(Math.min(ps.length, 3), "place", "places")}${at} ${plural(Math.min(ps.length, 3), "is", "are")} ${few(x, ps, 3)}.` : null; },
  quick: (x, q) => { const { ps } = askFor(x, q, { w: W.quick, near: true }); return ps.length ? `Counter service is your friend: ${few(x, ps, 3)}.` : null; },
  dt: (x, q) => { const ps = find(x, { w: W.dt, near: true }); return ps.length ? `${yesTo(q)}The nearest confirmed drive-thrus are ${few(x, ps, 3)}.` : null; },
  coffeeEarly: (x) => { const ps = find(x, { w: W.coffee, t: T.by(30) }); return ps.length >= 2 ? `${few(x, ps, 3, "early")}, by the hours they post.` : ANS.coffee(x); },
  coffee: (x) => { const ps = find(x, { w: W.coffee, near: true }); return ps.length ? `${few(x, ps, 3, "early")}.` : null; },
  kids: (x, q) => { const { ps, at } = askFor(x, q, { w: W.kids, near: true }); return ps.length ? `${vary(x, "ak", [`The nearest pizza, burger and pancake kinds of place${at}:`, `Food most children eat${at}, nearest first:`, `The closest with food most children eat${at}:`])} ${few(x, ps, 3)}.` : null; },
  sunday: (x, q = "") => {
    const k = x.L.filter((p) => p.h && p.h[6] !== null), shut = k.filter((p) => !p.h[6].length && !p.shy);
    if (k.length < 8) return null;
    const names = once(shut).map((p) => p.n);
    return shut.length ? `${shut.length * 2 < k.length ? "Most are open" : "Fewer than you would think"}. Of the ${k.length} here with posted Sunday hours, ${num(shut.length)} ${plural(shut.length, "is", "are")} shut${names.length > 3 || shut.length > names.length ? `, including ${and(names.slice(0, 3))}` : `: ${and(names)}`}.` : `${/\bshut\b|closed/i.test(q) ? "No: all" : yesTo(q) ? "Yes: all" : "All"} ${k.length} places here that post Sunday hours are open.`;
  },
  sunMorning: (x) => {
    const on = (p) => p.h && p.h[6] && p.h[6].length && p.from[6] <= 42;
    const ps = find(x, { w: (p) => on(p) }).sort((a, b) => a.min - b.min);
    return ps.length >= 2 ? `${cap(atLeast(x, ps.length))} places nearby post Sunday hours from 10:30 AM or earlier. Closest: ${and(once(ps).slice(0, 3).map((p) => `${p.n} (${[p.c ? low(p.c) : "", away(p, x.car), p.h24 ? "24 hours" : `opens ${clock(p.from[6])}`].filter(Boolean).join(", ")})`))}.` : null;
  },
  local: (x) => { const ps = find(x, { w: W.local, near: true }); return ps.length ? `${indep(x)} The closest sit-down ${x.A.ind ? "" : "independent "}${plural(Math.min(ps.length, 3), "one is", "ones are")} ${few(x, ps, 3)}.`.trim() : null; },
  chains: (x) => { const m = new Map(); x.L.filter((p) => p.chain).forEach((p) => { if (!m.has(p.n)) m.set(p.n, p); }); const ps = [...m.values()].slice(0, 6); return ps.length >= 3 ? `The nearest chains are ${and(ps.map((p) => `${p.n} (${away(p, x.car)})`))}.` : null; },
  sweet: (x) => { const ps = find(x, { w: W.sweet, near: true }); return ps.length ? `${few(x, ps, 3, "late")}.` : null; },
  cheap: (x, q) => { const { ps } = askFor(x, q, { w: W.cheap }); return ps.length ? `Counter-service places are where a meal costs least: ${few(x, ps, 3)}. Few places post prices we can read, so check the menu.` : null; },
  bar: (x) => { const ps = find(x, { w: W.bar, near: true }); return ps.length ? `${few(x, ps, 3, "late")}.` : null; },
  nice: (x) => { const ps = find(x, { w: W.nice, local: true, t: serving([74]) }); return ps.length ? `For a proper dinner: ${few(x, ps, 3)}. Book if it is a weekend.` : null; },
};
function faqHtml(x, { h, qs, most = 6 }) {
  const got = [];
  for (const [q, a] of qs) {
    const ask = typeof q === "function" ? q(x) : q;
    const text = typeof a === "function" ? a(x, ask) : ANS[a](x, ask);
    if (text) got.push([ask, text]);
    if (got.length === most) break;
  }
  if (got.length < 2) return { html: "", ld: null };
  return {
    html: `
      <h2>${esc(h)}</h2>
      <div class="faq">
        ${got.map(([q, a]) => `<h3>${esc(q)}</h3>\n        <p>${esc(a)}</p>`).join("\n        ")}
      </div>`,
    ld: { "@type": "FAQPage", mainEntity: got.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  };
}

/* ---- which order the list takes --------------------------------------------- */
/* An archetype has its own order. Where the map says something stronger (most
   places on three streets, or two thirds of them on one side), a plain list by
   minutes gives way to it, and says why. */
const LISTS = new Set(["min", "clock", "side", "street", "need", "table"]);   // "kind" is always the page's own choice
/* The streets of the list itself, busiest first: [name, how many]. */
function listStreets(x) {
  return onStreets(shownOf(x)).map(([s, ps]) => [s, ps.length]).sort((a, b) => b[1] - a[1]);
}
const ORDERED = {
  street: (x) => { const st = listStreets(x), [s, n] = st[0], t = st.filter((o) => o[1] >= 3).slice(0, 3), k = t.reduce((a, o) => a + o[1], 0);
    return { h: vary(x, "st", [`Block by block around ${x.noun}`, `Start on ${s}`, `The streets to know near ${x.noun}`]),
      intro: `${s} has ${n} of the ${shownOf(x).length} nearest${t.length > 1 ? `, and ${and(t.map((o) => o[0]))} between them hold ${k}` : ""}, so this list goes by street.` }; },
  /* Counted by the same four sides the list is in: one of them, or two where no single one holds half. */
  side: (x) => { const L = shownOf(x), g = SIDES.map((s) => [s, L.filter((p) => bearing(x, p) === s).length]).sort((a, b) => b[1] - a[1]), top = g[0][1] * 2 >= L.length ? g.slice(0, 1) : g.slice(0, 2);
    const way = (w) => top.map(([s]) => s).join(w), n = top.reduce((a, [, k]) => a + k, 0);
    return { h: vary(x, "sd", [`Head ${way(" or ")} from ${x.noun}`, `Most of the food is ${way(" and ")}`, `Which way out of ${x.noun}`]),
      intro: `${n} of the ${L.length} nearest places are ${way(" or ")} of ${x.noun}, so this list goes by direction.` }; },
  clock: (x) => ({ h: vary(x, "ck", [`Who is open latest near ${x.noun}`, `Sorted by closing time`, `Still serving around ${x.noun}`]), intro: "Posted hours on each place's latest night." }),
  min: (x) => ({ h: vary(x, "mn", [`By minutes from ${x.noun}`, `Nearest first, by the clock`, `How far each one really is`]), intro: x.car ? "One-way minutes by car, without traffic." : "Minutes on foot along the streets and paths, not a straight line." }),
  table: (x) => ({ h: vary(x, "tb", [`Around ${x.noun} at a glance`, `Compare them side by side`]), cols: ["what", "go", "back", "shuts"], max: 32, intro: "The third column is the trip both ways plus 25 minutes to eat." }),
};
function fits(x, form) {
  if (form === "street") return listStreets(x).filter((s) => s[1] >= 3).length >= 2;
  if (form === "side") { const s = side(x, shownOf(x)); return !!(s && s.lopsided); }
  if (form === "clock") return shownOf(x).filter((p) => p.h).length >= 12;
  return true;
}
function dataForm(x, own) {
  if (own === "clock" && !fits(x, "clock")) return "min";
  if (own === "street" && !fits(x, "street")) return "min";
  if (own !== "min" && own !== "need") return own;
  const st = listStreets(x), top3 = st.slice(0, 3).reduce((a, s) => a + s[1], 0);
  if (st[0] && st[0][1] >= 8 && top3 >= 0.5 * shownOf(x).length && fits(x, "street")) return "street";
  const s = !x.car && side(x, shownOf(x));
  if (s && s.of >= 20 && s.n / s.of >= 0.64) return "side";
  return own;
}
/* What a page leads with, from the format it was given earlier (data/revive.json). */
const LEAD = { timebox: "table", walkabout: "street", streets: "street", nearest: "min", rings: "min", longstay: "clock", compass: "side",
  party: "+group", census: "+cravings", cuisines: "+cravings", locals: "+local", family: "+kids", shortlist: "+short" };
const FIRST = {
  group: (x) => ["short", { h: `If there are eight of you`, w: W.big, local: true, n: 8, intro: "These take reservations or hold a hundred or more." }],
  local: (x) => ["short", { h: `Not a chain, and close`, w: W.local, n: 10, intro: `${indep(x)} The nearest sit-down ones:`.trim() }],
  kids: () => ["short", { h: "The kids will eat here", w: W.kids, n: 8, intro: "Pizza, burgers, pancakes and the like, nearest first." }],
  short: () => ["short", { k: "sit", h: "If you only read one list", w: (p) => p.sit && !!p.h, local: true, n: 7, intro: "Sit-down, close, and with hours posted." }],
};
function plan(x, spec, format) {
  const body = spec.body.map((m) => m.slice());
  const i = body.findIndex(([m]) => LISTS.has(m));
  const lead = LEAD[format] || "";
  if (i >= 0) {
    const own = body[i][0];
    const form = lead && lead[0] !== "+" && fits(x, lead) ? lead : dataForm(x, own);
    if (form !== own) body[i] = [form, ORDERED[form](x)];
  }
  if (lead === "+cravings") {
    const c = body.findIndex(([m]) => m === "cravings");
    if (c > 0) body.unshift(body.splice(c, 1)[0]);
  } else if (lead[0] === "+") body.unshift(FIRST[lead.slice(1)](x));
  return body;
}

const MODS = { min: byMinutes, clock: byClock, side: bySide, street: byStreet, need: byNeed, kind: byKind, table, short: shortlist, barriers, streets, cravings, inside, map, strip, evidence };

module.exports = { plan, W, T, serving, atLeast, find, once, strip, pickHtml, appHref, MODS, ANS, faqHtml, evidence, indep, vary, fmt, num, and, cap, plural, low, brief, link, tillWords, fromWords, away, streetOf, oneName, shownOf, row, listHtml, esc };
