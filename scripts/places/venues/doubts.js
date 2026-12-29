/* Which venues' points are in doubt. A map record sitting on our own point proves nothing: that is where the point came from.
 *   node doubts.js WORK [move|look|none] [live]      reads WORK/join.json, writes WORK/decide.json */
const fs = require("fs"); const R = JSON.parse(fs.readFileSync(process.argv[2] + "/join.json", "utf8")); const { isParked } = require("../../lib/page");
const mi = (a, b) => 69 * Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180)); const BIG = /airport|natpark|amph|racetrack|fairground|themepark|zoo|ski|exit|board|border|wed/;
const out = { ok: [], move: [], look: [], none: [] };
for (const r of R) {
  const big = BIG.test(r.k), w = r.wd.slice(0, 4), o = r.ol, m = r.m.filter((x) => x[3] >= 0.4), far = m.filter((x) => x[0] > 0.12), here = m.filter((x) => x[0] <= 0.12), rec = { s: r.s, k: r.k, n: r.n, c: r.c, r: r.r, p: r.p, held: isParked("/near/" + r.s), w, o, m };
  if ((o && o[0] <= 0.1) || (w[0] && w[0][0] <= (big ? 0.35 : 0.2))) { out.ok.push(r.s); continue; }
  // the first Wikidata item that another source backs up
  const back = (la, ln) => (o && mi([la, ln], [o[3], o[4]]) < (big ? 0.6 : 0.25) ? ["outline"] : []).concat(far.filter((x) => mi([la, ln], [x[4], x[5]]) < (big ? 0.4 : 0.25)).slice(0, 1).map((x) => "map " + x[1].slice(0, 30)));
  const hit = w.map((x) => [x, back(x[1], x[2])]).find((x) => x[1].length) || null;
  if (hit) out.move.push({ ...rec, to: [hit[0][1], hit[0][2]], d: hit[0][0], by: "wikidata + " + hit[1].join(" + ") });
  else if (o && far.some((x) => mi([o[3], o[4]], [x[4], x[5]]) < 0.3)) out.move.push({ ...rec, to: [o[3], o[4]], d: o[0], by: "outline + map" });
  else if (w.length || o || far.length) out.look.push(rec); else out.none.push({ ...rec, here: here.length });
}
const L = (a) => a.length + " (live " + a.filter((x) => !x.held).length + ")"; console.log("confirmed", out.ok.length, "| wrong, two sources agree where it is", L(out.move), "| unclear", L(out.look), "| nothing to compare", L(out.none));
fs.writeFileSync(process.argv[2] + "/decide.json", JSON.stringify(out));
if (process.argv[3]) for (const x of out[process.argv[3]].filter((x) => process.argv[4] !== "live" || !x.held).sort((a, b) => (b.d || (b.w[0] || [0])[0]) - (a.d || (a.w[0] || [0])[0]))) console.log((x.held ? "(h) " : "") + x.k + " " + x.s + " [" + x.c + "] " + x.p.map((z) => z.toFixed(4)).join(",") + (x.to ? " > " + x.to.map((z) => z.toFixed(4)).join(",") + " " + x.d + "mi " + x.by : " | w " + x.w.map((z) => z[0] + "@" + z[1].toFixed(4) + "," + z[2].toFixed(4)).join(" ") + (x.o ? " | o " + x.o[0] + " " + x.o[2] : "") + " | " + x.m.slice(0, 3).map((z) => z[0] + " " + z[1].slice(0, 28) + " [" + (z[2] || "").slice(0, 10) + " " + z[3] + "]").join("; ")));
