/* Campus food fact cards: drawn by the browser (card.js) and by the build
 * (make-cards.js) from the same code, so the page, the shared image and the
 * link preview always match.
 *
 * story(canvas, d, i)  1080x1920, for Instagram/Snapchat stories
 * wide(canvas, d, i)   1200x630, for link previews and embeds
 * i picks which of the campus's facts (d.facts) the card shows.
 */
(function (root) {
var F = "'Space Grotesk', system-ui, sans-serif";
/* Each campus gets one palette, picked from its name, so cards from
   different schools look different side by side. [bg top, bg bottom, a, b, c] */
var PAL = [
  ["#16051f", "#2a0a2e", "#ffc857", "#ff5f1f", "#ff2e88"],
  ["#060a24", "#140b3a", "#7cf6ff", "#6c7bff", "#c04dff"],
  ["#03140f", "#06261f", "#d7ff5a", "#38e8a0", "#13c4d8"],
  ["#1d0608", "#2c0b14", "#ffe066", "#ff8a3d", "#ff3b5c"],
  ["#07121e", "#0b2236", "#9ef0ff", "#3fb8ff", "#7a5cff"],
  ["#140716", "#26102c", "#ffd1f0", "#ff7ac8", "#9b5cff"],
];
function fmt(n) { return Number(n).toLocaleString("en-US"); }
function pal(d) { var h = 0, s = d.n || ""; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return PAL[h % PAL.length]; }
function rr(ctx) {
  if (!ctx.roundRect) ctx.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
}
function grad(ctx, p, x0, x1) {
  var g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, p[2]); g.addColorStop(0.55, p[3]); g.addColorStop(1, p[4]); return g;
}
function hex(c, a) { var n = parseInt(c.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }

function backdrop(ctx, d, p, W, H, mx, my, R) {
  var g = ctx.createLinearGradient(0, 0, W * 0.3, H);
  g.addColorStop(0, p[0]); g.addColorStop(1, p[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  /* soft colour blobs */
  [[W * 0.1, H * 0.12, W * 0.7, p[4], 0.35], [W * 0.95, H * 0.55, W * 0.75, p[3], 0.28], [W * 0.2, H * 1.0, W * 0.8, p[2], 0.2]].forEach(function (b) {
    var r = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
    r.addColorStop(0, hex(b[3], b[4])); r.addColorStop(1, hex(b[3], 0)); ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  });
  /* the campus's own streets: every place to eat within 1.5 miles */
  var s = R / 150, pts = d.pts || [], r0 = Math.max(1.6, R / 210);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (var i = 0; i < pts.length; i += 2) {
    var dist = Math.hypot(pts[i], pts[i + 1]), x = mx + pts[i] * s, y = my - pts[i + 1] * s;
    var c = dist <= 50 ? p[2] : dist <= 100 ? p[3] : p[4], a = dist <= 50 ? 0.95 : dist <= 100 ? 0.7 : 0.45;
    var gl = ctx.createRadialGradient(x, y, 0, x, y, r0 * 5);
    gl.addColorStop(0, hex(c, a * 0.45)); gl.addColorStop(1, hex(c, 0));
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, r0 * 5, 0, 7); ctx.fill();
    ctx.fillStyle = hex(c, a); ctx.beginPath(); ctx.arc(x, y, r0, 0, 7); ctx.fill();
  }
  ctx.restore();
  /* 10-minute-walk ring and the campus point */
  ctx.save();
  ctx.setLineDash([R * 0.03, R * 0.024]); ctx.lineWidth = Math.max(2, R * 0.006); ctx.strokeStyle = hex(p[2], 0.7);
  ctx.beginPath(); ctx.arc(mx, my, 50 * s, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(mx, my, Math.max(5, R * 0.02), 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = Math.max(2, R * 0.006);
  ctx.beginPath(); ctx.arc(mx, my, Math.max(10, R * 0.045), 0, 7); ctx.stroke();
  ctx.restore();
}

/* Wrap the fact into lines; highlighted words draw in the palette gradient. */
function layoutText(ctx, text, hi, maxW) {
  var words = text.split(" "), lines = [[]], w = 0, sp = ctx.measureText(" ").width;
  var marks = [];
  (hi || []).forEach(function (h) { var at = text.indexOf(h); if (at >= 0) marks.push([at, at + h.length]); });
  var pos = 0;
  words.forEach(function (word) {
    var ww = ctx.measureText(word).width, start = pos;
    pos += word.length + 1;
    var on = marks.some(function (m) { return start < m[1] && start + word.length > m[0]; });
    if (w + ww > maxW && lines[lines.length - 1].length) { lines.push([]); w = 0; }
    lines[lines.length - 1].push([word, ww, on]); w += ww + sp;
  });
  return { lines: lines, sp: sp };
}
function fitText(ctx, text, hi, maxW, maxH, big, small, weight) {
  for (var size = big; size >= small; size -= 4) {
    ctx.font = weight + " " + size + "px " + F;
    var L = layoutText(ctx, text, hi, maxW);
    if (L.lines.length * size * 1.08 <= maxH) return { size: size, L: L };
  }
  ctx.font = weight + " " + small + "px " + F;
  return { size: small, L: layoutText(ctx, text, hi, maxW) };
}
function drawText(ctx, T, x, y, p, color) {
  var lh = T.size * 1.08;
  T.L.lines.forEach(function (line, li) {
    var cx = x, by = y + li * lh + T.size * 0.85;
    line.forEach(function (w) {
      ctx.fillStyle = w[2] ? grad(ctx, p, cx, cx + w[1]) : color;
      ctx.fillText(w[0], cx, by); cx += w[1] + T.L.sp;
    });
  });
  return T.L.lines.length * lh;
}
function pill(ctx, x, y, text, size, p, filled) {
  ctx.font = "700 " + size + "px " + F;
  var w = ctx.measureText(text).width + size * 1.6, h = size * 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2);
  if (filled) { ctx.fillStyle = grad(ctx, p, x, x + w); ctx.fill(); ctx.fillStyle = "#120612"; }
  else { ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.fill(); ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = "#fff"; }
  ctx.textAlign = "left"; ctx.fillText(text, x + size * 0.8, y + size * 1.36);
  return w;
}
function brand(ctx, x, y, size, p) {
  ctx.font = "700 " + size + "px " + F; ctx.textAlign = "left";
  ctx.fillStyle = grad(ctx, p, x, x + size * 6); ctx.fillText("SavorScout", x, y);
}
function stats(d) {
  var out = [[fmt(d.h), "places to eat in a 10-min walk"]];
  out.push(d.below >= 75 ? [d.below + "%", "of US campuses have fewer"] : ["#" + fmt(d.rank), "of " + fmt(d.N) + " US campuses"]);
  if (d.cr && d.cr[0]) out.push([d.cr[0][1] + " min", "walk to " + (/^(Chinese|Thai)$/.test(d.cr[0][0]) ? d.cr[0][0] + " food" : d.cr[0][0].toLowerCase())]);
  return out;
}
function glass(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(10,6,18,.55)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.14)"; ctx.lineWidth = 2; ctx.stroke();
}
/* Scout Fact: numbered food trivia under a bottle cap, the way some drinks
   print a fact inside the cap. d.tv[i] = [number, text]. */
function wrap(ctx, text, maxW) {
  var lines = [], line = "";
  text.split(" ").forEach(function (w) { var t = line ? line + " " + w : w; if (line && ctx.measureText(t).width > maxW) { lines.push(line); line = w; } else line = t; });
  if (line) lines.push(line);
  return lines;
}
function spaced(ctx, text, x, y, gap) {
  for (var k = 0; k < text.length; k++) { ctx.fillText(text[k], x, y); x += ctx.measureText(text[k]).width + gap; }
  return x;
}
function crown(ctx, cx, cy, r, p, num, rot) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot || 0);
  var N = 21, step = Math.PI * 2 / N;
  ctx.beginPath(); ctx.moveTo(r * 0.9, 0);
  for (var k = 0; k < N; k++) {
    var am = k * step + step / 2, a1 = (k + 1) * step;
    ctx.quadraticCurveTo(Math.cos(am) * r * 1.12, Math.sin(am) * r * 1.12, Math.cos(a1) * r * 0.9, Math.sin(a1) * r * 0.9);
  }
  ctx.closePath();
  ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = r * 0.45; ctx.shadowOffsetY = r * 0.12;
  var g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, p[2]); g.addColorStop(0.55, p[3]); g.addColorStop(1, p[4]);
  ctx.fillStyle = g; ctx.fill();
  ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, 7);
  ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.04); ctx.strokeStyle = "rgba(23,9,20,.3)"; ctx.stroke();
  var sh = ctx.createRadialGradient(-r * 0.4, -r * 0.5, 0, -r * 0.4, -r * 0.5, r * 1.1);
  sh.addColorStop(0, "rgba(255,255,255,.5)"); sh.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, 7); ctx.fill();
  ctx.fillStyle = "#170914"; ctx.textAlign = "center";
  ctx.font = "700 " + Math.round(r * 0.22) + "px " + F; ctx.fillText("FACT", 0, -r * 0.2);
  var t = "#" + num, sz = r * 0.6;
  ctx.font = "700 " + Math.round(sz) + "px " + F;
  while (ctx.measureText(t).width > r * 1.2 && sz > 8) { sz -= 1; ctx.font = "700 " + Math.round(sz) + "px " + F; }
  ctx.fillText(t, 0, r * 0.36);
  ctx.textAlign = "left";
  ctx.restore();
}
function scoutPanel(ctx, x, y, w, h, rad, p) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, rad);
  ctx.fillStyle = "rgba(12,7,20,.72)"; ctx.fill();
  ctx.save(); ctx.globalAlpha = 0.75; ctx.lineWidth = 3; ctx.strokeStyle = grad(ctx, p, x, x + w); ctx.stroke(); ctx.restore();
}
function scoutLabel(ctx, x, y, size, p) {
  ctx.font = "700 " + size + "px " + F; ctx.fillStyle = grad(ctx, p, x, x + size * 9);
  spaced(ctx, "SCOUT FACT", x, y, size * 0.22);
}
function scoutStory(ctx, d, i, p) {
  var tv = (d.tv || [])[i || 0]; if (!tv) return;
  var x = 72, y = 172, w = 936, r = 74, tx = x + 34 + 2 * r + 30, tw = x + w - 34 - tx, size = 38, lines;
  for (; size >= 30; size -= 2) { ctx.font = "600 " + size + "px " + F; lines = wrap(ctx, tv[1], tw); if (lines.length <= 4) break; }
  var lh = Math.round(size * 1.24), body = 30 + 26 + 16 + lines.length * lh + 22, h = Math.max(2 * r + 64, body);
  scoutPanel(ctx, x, y, w, h, 34, p);
  crown(ctx, x + 34 + r, y + h / 2, r, p, tv[0], -0.14);
  var top = y + (h - body) / 2;
  scoutLabel(ctx, tx, top + 30 + 20, 24, p);
  ctx.font = "600 " + size + "px " + F; ctx.fillStyle = "#fff";
  lines.forEach(function (l, k) { ctx.fillText(l, tx, top + 30 + 26 + 16 + k * lh + size * 0.82); });
}
function scoutWide(ctx, d, i, p) {
  var tv = (d.tv || [])[i || 0]; if (!tv) return;
  var x = 766, y = 48, w = 398, r = 44, tx = x + 22, tw = w - 44, size = 22, lines;
  for (; size >= 18; size -= 1) { ctx.font = "600 " + size + "px " + F; lines = wrap(ctx, tv[1], tw); if (lines.length <= 4) break; }
  var lh = Math.round(size * 1.3), top = y + 62, h = top - y + lines.length * lh + 16;
  scoutPanel(ctx, x, y, w, h, 22, p);
  crown(ctx, x + 6, y + 8, r, p, tv[0], -0.2);
  scoutLabel(ctx, x + 64, y + 36, 16, p);
  ctx.font = "600 " + size + "px " + F; ctx.fillStyle = "#fff";
  lines.forEach(function (l, k) { ctx.fillText(l, tx, top + k * lh + size * 0.82); });
}
function fact(d, i) {
  var f = (d.facts || [])[i || 0];
  return f || { t: fmt(d.h) + " places to eat within a 10-minute walk of campus.", hi: [fmt(d.h)] };
}

/* o (optional): { by: "handle", title: "FOOD SCOUT" } makes it a scout's own card. */
function story(c, d, i, o) {
  var ctx = c.getContext("2d"), W = 1080, H = 1920, p = pal(d); rr(ctx);
  backdrop(ctx, d, p, W, H, W * 0.5, 650, 500);
  /* fade the map into the text area */
  var fade = ctx.createLinearGradient(0, 760, 0, 1180);
  fade.addColorStop(0, hex(p[1], 0)); fade.addColorStop(1, hex(p[1], 0.92));
  ctx.fillStyle = fade; ctx.fillRect(0, 760, W, H - 760);
  brand(ctx, 72, 118, 44, p);
  var n = (d.facts || []).length, label = o && o.title ? o.title : n > 1 ? "FOOD FACT " + ((i || 0) + 1) + "/" + n : "FOOD FACT";
  ctx.font = "700 26px " + F; var lw = ctx.measureText(label).width + 26 * 1.6;
  pill(ctx, W - 72 - lw, 76, label, 26, p, true);
  scoutStory(ctx, d, i, p);
  var y = 1010;
  ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.font = "600 34px " + F;
  var nm = (d.a || d.n); if (ctx.measureText(nm).width > W - 144) nm = d.a || nm;
  ctx.fillText(nm.length > 48 ? nm.slice(0, 46) + "…" : nm, 72, y);
  ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.font = "500 28px " + F; ctx.fillText(d.city || "", 72, y + 44);
  var f = fact(d, i), T = fitText(ctx, f.t, f.hi, W - 144, 470, 96, 60, "700");
  drawText(ctx, T, 72, y + 84, p, "#ffffff");
  var st = stats(d), gy = 1560, gw = (W - 144 - 2 * 20) / 3;
  st.forEach(function (s, k) {
    var gx = 72 + k * (gw + 20); glass(ctx, gx, gy, gw, 196, 28);
    ctx.textAlign = "left"; ctx.font = "700 60px " + F; ctx.fillStyle = grad(ctx, p, gx, gx + gw);
    ctx.fillText(s[0], gx + 26, gy + 84);
    ctx.font = "500 24px " + F; ctx.fillStyle = "rgba(255,255,255,.78)";
    var words = s[1].split(" "), line = "", ly = gy + 124;
    words.forEach(function (w) { var t = line ? line + " " + w : w; if (ctx.measureText(t).width > gw - 44) { ctx.fillText(line, gx + 26, ly); ly += 30; line = w; } else line = t; });
    ctx.fillText(line, gx + 26, ly);
  });
  ctx.font = "600 30px " + F; var cta = o && o.by ? "Scouted by @" + o.by + "  \u00b7  savorscout.net" : "What's near your campus?  savorscout.net";
  var cw = ctx.measureText(cta).width + 60;
  ctx.beginPath(); ctx.roundRect((W - cw) / 2, 1808, cw, 64, 32); ctx.fillStyle = "rgba(255,255,255,.1)"; ctx.fill();
  ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.fillText(cta, W / 2, 1850); ctx.textAlign = "left";
}

function wide(c, d, i) {
  var ctx = c.getContext("2d"), W = 1200, H = 630, p = pal(d); rr(ctx);
  backdrop(ctx, d, p, W, H, 960, 372, 320);
  var fade = ctx.createLinearGradient(0, 0, 820, 0);
  fade.addColorStop(0, hex(p[0], 0.96)); fade.addColorStop(0.72, hex(p[0], 0.7)); fade.addColorStop(1, hex(p[0], 0));
  ctx.fillStyle = fade; ctx.fillRect(0, 0, W, H);
  brand(ctx, 56, 78, 30, p);
  var n = (d.facts || []).length;
  ctx.font = "700 18px " + F;
  var label = n > 1 ? "FOOD FACT " + ((i || 0) + 1) + "/" + n : "FOOD FACT", lw = ctx.measureText(label).width + 18 * 1.6;
  pill(ctx, 56 + 210, 52, label, 18, p, true);
  ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.font = "600 26px " + F;
  var nm = d.n.length > 44 ? (d.a || d.n) : d.n; ctx.fillText(nm.length > 46 ? nm.slice(0, 44) + "…" : nm, 56, 140);
  var f = fact(d, i), T = fitText(ctx, f.t, f.hi, 660, 270, 60, 36, "700");
  drawText(ctx, T, 56, 166, p, "#ffffff");
  var st = stats(d), gy = 474, gw = 200;
  st.forEach(function (s, k) {
    var gx = 56 + k * (gw + 14); glass(ctx, gx, gy, gw, 112, 20);
    ctx.font = "700 36px " + F; ctx.fillStyle = grad(ctx, p, gx, gx + gw); ctx.fillText(s[0], gx + 18, gy + 50);
    ctx.font = "500 15px " + F; ctx.fillStyle = "rgba(255,255,255,.78)";
    var words = s[1].split(" "), line = "", ly = gy + 76;
    words.forEach(function (w) { var t = line ? line + " " + w : w; if (ctx.measureText(t).width > gw - 30) { ctx.fillText(line, gx + 18, ly); ly += 19; line = w; } else line = t; });
    ctx.fillText(line, gx + 18, ly);
  });
  scoutWide(ctx, d, i, p);
  ctx.font = "600 18px " + F; ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.textAlign = "right";
  ctx.fillText("savorscout.net", W - 40, H - 34); ctx.textAlign = "left";
}

var api = { story: story, wide: wide, rr: rr };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SSCardDraw = api;
})(typeof window !== "undefined" ? window : this);
