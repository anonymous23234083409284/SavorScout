/* A map of a page's own list, and the same thing in words.
 *
 * Drawn from the listings' coordinates and nothing else: rings at fixed
 * distances around the point the page measures from, one dot per place
 * coloured by how far it is, and the busiest streets written where their
 * places are. No map tiles and no third-party script, so it costs a few
 * hundred bytes, loads with the page, and is different on every page because
 * the places are.
 *
 * The words come from the same points: which side of campus (or of the
 * centre, or of the venue) most of the places are on, and where the busiest
 * street's places sit. Someone deciding which way to walk gets the answer the
 * list alone does not give.
 */
const { esc } = require("./page");

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const RINGS = [0.25, 0.5, 1, 2, 3, 5, 8, 12];
const RING_LABEL = { 0.25: "¼ mi", 0.5: "½ mi" };

/* Miles east and north of the centre. Fine over the few miles a list covers. */
function xy(c, p) {
  const cos = Math.cos((c.lat * Math.PI) / 180);
  return [(p.lng - c.lng) * 69.17 * cos, (p.lat - c.lat) * 69.0];
}
const bearing = ([x, y]) => ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
const off = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/* The side most of the places are on: the 90-degree slice, centred on one of
   the eight compass points, that holds the most of them. Named only when it
   holds at least half; otherwise the places are spread around. */
function side(c, rows) {
  const degs = rows.filter((p) => p.mi >= 0.03).map((p) => bearing(xy(c, p)));
  if (degs.length < 6) return null;
  let best = { k: 0, n: -1 };
  for (let k = 0; k < 8; k++) {
    const n = degs.filter((d) => off(d, k * 45) <= 45).length;
    if (n > best.n) best = { k, n };
  }
  return { dir: COMPASS[best.k], n: best.n, of: degs.length, lopsided: best.n / degs.length >= 0.5 };
}

/* "454 W King St" belongs to "King St": compared without direction words,
   punctuation or the spelling of the suffix. */
const SUFFIX = { street: "st", avenue: "ave", av: "ave", road: "rd", boulevard: "blvd", drive: "dr", lane: "ln",
  highway: "hwy", parkway: "pkwy", place: "pl", court: "ct", square: "sq", terrace: "ter", circle: "cir" };
const DIRS = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw", "north", "south", "east", "west"]);
function streetKey(s) {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !DIRS.has(w))
    .map((w) => SUFFIX[w] || w).join(" ");
}
function onStreet(rows, street) {
  const k = ` ${streetKey(street)} `;
  return rows.filter((p) => ` ${streetKey(String(p.st).split(/,|\s(?:ste|suite|unit|#)\b/i)[0])} `.includes(k));
}

const mi = (d) => (d < 0.1 ? "under 0.1 miles" : `${d} ${d === 1 ? "mile" : "miles"}`);

/* The words: one or two sentences, or "" when there is too little to say. */
function directionWords(c, rows, { from, streets = [] }) {
  const s = side(c, rows);
  if (!s) return "";
  const out = [];
  const listed = s.of === rows.length ? `the ${rows.length}` : `the ${s.of} not right at the middle`;
  out.push(s.lopsided
    ? `${s.n} of ${listed} are ${s.dir} of ${from}.`
    : `They are spread on every side of ${from}: no one direction holds half of them.`);
  for (const [name] of streets.slice(0, 2)) {
    const on = onStreet(rows, name);
    if (on.length < 3) continue;
    const cx = on.reduce((a, p) => a + xy(c, p)[0], 0) / on.length, cy = on.reduce((a, p) => a + xy(c, p)[1], 0) / on.length;
    const dir = COMPASS[Math.round(bearing([cx, cy]) / 45) % 8];
    const near = Math.min(...on.map((p) => Math.round(p.mi * 10) / 10));
    /* The first sentence has just named the point, so this one says "it". */
    out.push(`${on.length} on this list are on ${esc(name)}, ${Math.hypot(cx, cy) < 0.08 ? `right at ${from}` : `${dir} of it`}, the nearest ${mi(near)} away.`);
    break;
  }
  return out.join(" ");
}

/* The picture. `rows` are the page's own listings (with lat, lng, mi);
   `streets` the scene's busiest streets ([name, count]). */
function mapHtml(c, rows, { from, label = "Here", streets = [], title, caption = "" }) {
  const pts = rows.filter((p) => p.lat && p.lng);
  if (pts.length < 3) return "";
  const far = Math.max(...pts.map((p) => Math.hypot(...xy(c, p))));
  const R = RINGS.find((r) => r >= far * 1.02) || Math.ceil(far);
  const S = 100 / R;
  const rings = RINGS.filter((r) => r <= R && r >= R / 8);
  const r1 = (v) => Math.round(v * 10) / 10;
  /* Dots as zero-length path segments with round caps: one short "M x y h0"
     per place instead of a <circle> element each. */
  /* Banded by the distance the list shows (0.25 shows as 0.3), so the legend
     counts agree with the list's own "within a quarter mile" headings. */
  const shown = (p) => Math.round(p.mi * 10) / 10;
  const band = (p) => (shown(p) <= 0.25 ? 0 : shown(p) <= 0.5 ? 1 : 2);
  const paths = [[], [], []];
  for (const p of pts) {
    const [x, y] = xy(c, p);
    paths[band(p)].push(`M${r1(x * S)} ${r1(-y * S)}h0`);
  }
  /* Street names where their places are, at most three, kept off each other,
     off the centre's own label and off the ring labels. Widths are estimated
     from the length of the text (all labels are centred on their x). */
  const labels = [];
  const taken = [
    { x: 0, y: 15, w: label.length * 4.9 + 6 },                       // the centre's label
    { x: 0, y: 2, w: 14 },                                            // the centre mark
    ...rings.map((r) => ({ x: 0, y: -r * S - 2, w: 24 })),            // "¼ mi", "1 mi"
    { x: -100, y: -104, w: 22 },                                      // "N ↑"
  ];
  const clash = (x, y, w) => taken.some((t) => Math.abs(t.y - y) < 11 && Math.abs(t.x - x) < (t.w + w) / 2 + 3);
  for (const [name] of streets.slice(0, 3)) {
    const on = onStreet(pts, name);
    if (on.length < 3) continue;
    const w = name.length * 5.2 + 4;
    const lx = Math.max(-118 + w / 2, Math.min(118 - w / 2, on.reduce((a, p) => a + xy(c, p)[0], 0) / on.length * S));
    const y0 = -on.reduce((a, p) => a + xy(c, p)[1], 0) / on.length * S - 7;
    /* The nearest free height to where the street's places are, within 40. */
    const ys = [0, 12, -12, 24, -24, 36, -36].map((d) => Math.max(-104, Math.min(112, y0 + d)));
    const ly = ys.find((y) => !clash(lx, y, w));
    if (ly === undefined) continue;   // nowhere clear: leave the street unmarked rather than overprint
    labels.push({ x: r1(lx), y: r1(ly), name });
    taken.push({ x: lx, y: ly, w });
  }
  const s = side(c, pts);
  const desc = `${pts.length} places to eat drawn by distance and direction from ${from}` +
    (s && s.lopsided ? `; ${s.n} of them are ${s.dir} of it` : "") +
    (labels.length ? `; busiest streets marked: ${labels.map((l) => l.name).join(", ")}` : "") + ".";
  const n = { 0: pts.filter((p) => band(p) === 0).length, 1: pts.filter((p) => band(p) === 1).length, 2: pts.filter((p) => band(p) === 2).length };
  return `
      <figure class="map">
        <svg viewBox="-120 -120 240 240" role="img" aria-labelledby="map-t map-d" xmlns="http://www.w3.org/2000/svg">
          <title id="map-t">${esc(title || `Map of the places to eat around ${from}`)}</title>
          <desc id="map-d">${esc(desc)}</desc>
          ${rings.map((r) => `<circle class="rg" r="${r1(r * S)}"/><text class="rl" x="0" y="${r1(-r * S - 2)}">${RING_LABEL[r] || `${r} mi`}</text>`).join("")}
          ${paths.map((d, i) => (d.length ? `<path class="d${i + 1}" d="${d.join("")}"/>` : "")).join("")}
          <path class="ctr" d="M0 -5L5 0L0 5L-5 0Z"/><text class="cl" x="0" y="15">${esc(label)}</text>
          ${labels.map((l) => `<text class="st" x="${l.x}" y="${l.y}">${esc(l.name)}</text>`).join("")}
          <text class="nn" x="-108" y="-104">N ↑</text>
        </svg>
        <figcaption>
          ${[[n[0], "within a quarter mile"], [n[1], "a quarter to half a mile"],
            [n[2], Math.max(...pts.map(shown)) <= 1 ? "half a mile to a mile" : "more than half a mile"]]
            .map(([k, w], i) => (k ? `<span class="k k${i + 1}"></span>${k} ${w}` : "")).filter(Boolean).join("\n          ")}${caption ? `<br>${caption}` : ""}
        </figcaption>
      </figure>`;
}

/* The chains on a list, by name, most locations first: "McAlister's Deli (2),
   Chick-fil-A and Jimmy John's". The independent share alone does not tell
   someone whether the Chipotle they want is there. */
/* A chain's name without the branch it is: "Krispy Kreme Boone", "Olive
   Garden, Concord N.H.", "Crumbl - Greystone" and "Aroi Thai Cuisine Concord
   NH" are Krispy Kreme, Olive Garden, Crumbl and Aroi Thai Cuisine. A comma
   inside a name in a list of names reads as two names. */
function chainName(n, town) {
  const head = n.split(/\s+[-–—]\s+|,\s+/)[0];
  const s = head.length >= 3 ? head : n;
  const t = (town || "").trim().toLowerCase();
  for (const c of [s, s.replace(/\s+(?:[A-Z]{2}|[A-Z]\.[A-Z]\.)$/, "")]) {
    /* "PJ's Coffee of New Orleans" loses "of" too: a name does not end on it. */
    if (t && c.length > t.length + 3 && c.toLowerCase().endsWith(" " + t)) { const k = c.slice(0, -t.length).replace(/(?:[\s\-–—,]+(?:of|at|in|on|by|the|&|and))*[\s\-–—,]+$/i, ""); return k.length >= 3 && (k.includes(" ") || !/\s(?:of|at|in|on|by|the|&|and)\s*$/i.test(c.slice(0, -t.length))) ? k : c; }
  }
  return s;
}

function chainsWords(rows) {
  const m = new Map();
  for (const p of rows.filter((x) => x.chain)) {
    const nm = chainName(p.n, p.loc);
    const k = nm.toLowerCase().replace(/[^a-z0-9]/g, "");
    const e = m.get(k) || { n: nm, k: 0 };
    e.k++;
    m.set(k, e);
  }
  const xs = [...m.values()].sort((a, b) => b.k - a.k || a.n.localeCompare(b.n));
  if (!xs.length) return rows.length > 1 ? `None of the ${rows.length} is a chain.` : "";
  const named = xs.slice(0, 8).map((e) => (e.k > 1 ? `${e.n} (${e.k})` : e.n));
  const total = xs.reduce((a, e) => a + e.k, 0);
  const list = xs.length > 8 ? `${named.join(", ")} and ${xs.length - 8} more`
    : named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : named[0];
  return `${total === 1 ? "The one chain" : `The ${total} chain locations`} on the list: ${esc(list)}.`;
}

/* The map, then what it shows in words, for the top of a "food scene"
   section or under a short list. */
function whereHtml(center, rows, { from, label, streets = [], title, chains = true }) {
  if (!center || !rows || rows.length < 3) return "";
  const words = [directionWords(center, rows, { from, streets }), chains ? chainsWords(rows) : ""].filter(Boolean).join(" ");
  return `${mapHtml(center, rows, { from, label, streets, title })}${words ? `
      <p>${words}</p>` : ""}`;
}

module.exports = { mapHtml, directionWords, chainsWords, chainName, whereHtml, onStreet, side, xy };
