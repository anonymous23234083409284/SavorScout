/* Every venue in doubt, against all the sources at once: Wikidata, OSM outline, the map's own records and OpenStreetMap's search. 
 *   node verdict.js WORK [B|C|D|A] [live|held]
 * A: OpenStreetMap agrees with our point. B: it puts the venue elsewhere and another source agrees. C: only it does. D: it does not know the venue.
 * Read every line of B and C before moving a point: a museum's shop, a hospital's garage and last year's stadium all turn up here. */
const S = require("path").resolve(process.argv[2]) + "/"; const D = require(S + "decide.json"), N = require(S + "nom.json"), J = require(S + "join.json"); const [want = "B", which = "live"] = process.argv.slice(3);
const mi = (a, b) => Math.hypot((a[0] - b[0]) * 69.05, (a[1] - b[1]) * 69.17 * Math.cos((a[0] * Math.PI) / 180));
const STOP = new Set("the of at and a in on for center centre memorial national university college state medical hospital museum park airport international stadium arena field county city regional".split(" "));
const words = (s) => new Set(String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w));
const alike = (a, b) => { const x = words(a), y = words(b); if (!x.size || !y.size) return 0; const kx = [...x].filter((w) => !STOP.has(w)), ky = [...y].filter((w) => !STOP.has(w)); const u = kx.length && ky.length ? kx : [...x], v = kx.length && ky.length ? new Set(ky) : y; const hit = u.filter((w) => v.has(w)).length; return hit / Math.min(u.length, v.size); };
const boxMiles = (b) => Math.max(mi([b[0], b[2]], [b[1], b[2]]), mi([b[0], b[2]], [b[0], b[3]]));
const inBox = (p, b, pad) => { const dy = pad / 69.05, dx = pad / (69.17 * Math.cos((p[0] * Math.PI) / 180)); return p[0] >= b[0] - dy && p[0] <= b[1] + dy && p[1] >= b[2] - dx && p[1] <= b[3] + dx; };
const out = { A: [], B: [], C: [], D: [] };
for (const kind of ["move", "look", "none"]) for (const r of D[kind]) {
  const p = r.p, nom = (N[r.s] || []).filter((x) => mi(p, x) < 25 && alike(r.n, x[4]) >= 0.6 && !/^(highway|boundary)$/.test(x[2]) && !/bus_stop|platform|parking|subway_entrance/.test(x[3])).map((x) => ({ pt: [x[0], x[1]], box: x[5], what: `${x[2]}/${x[3]}`, n: x[4], big: boxMiles(x[5]) }));
  const wd = (r.w || []).map((x) => [x[1], x[2]]).filter((q) => mi(p, q) < 25), ol = r.o ? (Array.isArray(r.o[0]) ? r.o : [r.o]).map((x) => (x.length > 2 ? [x[x.length - 2], x[x.length - 1]] : x)).filter((q) => typeof q[0] === "number" && mi(p, q) < 25) : [];
  const ov = (r.m || []).filter((x) => mi(p, [x[4], x[5]]) < 25 && x[3] >= 0.75 && alike(r.n, x[1]) >= 0.6).map((x) => ({ pt: [x[4], x[5]], n: x[1], k: x[2] }));
  const here = nom.find((x) => inBox(p, x.box, 0.06) && x.big < 4) || nom.find((x) => mi(p, x.pt) < 0.12) || null;
  const row = { r, kind, nom, wd, ol, ov };
  if (here) { row.here = here; out.A.push(row); continue; }
  const best = nom[0];
  if (best) { const near = (q) => inBox(q, best.box, 0.1) || mi(q, best.pt) < 0.25; const agree = [...wd.filter(near).map(() => "wd"), ...ol.filter(near).map(() => "outline"), ...ov.filter((x) => near(x.pt) && mi(x.pt, p) > 0.1).map((x) => "map:" + x.n.slice(0, 24))]; row.agree = agree; row.d = mi(p, best.pt); (agree.length ? out.B : out.C).push(row); } else out.D.push(row);
}
module.exports = { out, mi };
if (require.main === module) {
  console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length} (${v.filter((x) => !x.r.held).length} live)`).join(" · "));
  const L = out[want].filter((x) => x.r.held === (which === "held")).sort((a, b) => (b.d || 0) - (a.d || 0));
  for (const x of L) { const r = x.r, b = x.nom[0]; console.log(`${r.s} [${r.k}] ours ${r.p.join(",")}${b ? ` | osm ${b.pt.join(",")} ${x.d ? x.d.toFixed(2) + "mi " : ""}${b.what} "${b.n}" ${b.big.toFixed(1)}mi wide` : ""}${x.agree ? ` | with ${[...new Set(x.agree)].join(", ") || "nobody"}` : ""}${x.wd.length ? ` | wd ${x.wd[0].map((v) => v.toFixed(4)).join(",")}` : ""}${want !== "B" && x.ov.length ? ` | map ${x.ov.slice(0, 2).map((q) => `${q.n} ${q.pt.join(",")}`).join(" ; ")}` : ""}`); }
}
