/* SavorScout campus card: drawn in the browser from /card/d/<slug>.json. */
(function () {
const F = "'Space Grotesk', system-ui, sans-serif";
const fmt = (n) => n.toLocaleString("en-US");

function art(ctx, d, cx, cy, R, small) {
  /* 1.5 miles fills R; 10-minute walk ring at 0.5 mile */
  const s = R / 150;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.15);
  glow.addColorStop(0, "rgba(255,95,31,.22)"); glow.addColorStop(.5, "rgba(255,46,136,.07)"); glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.15, 0, 7); ctx.fill();
  const p = d.pts, r0 = small ? 2.2 : 3.2;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < p.length; i += 2) {
    const x = cx + p[i] * s, y = cy - p[i + 1] * s, dist = Math.hypot(p[i], p[i + 1]);
    const col = dist <= 50 ? "255,200,87" : dist <= 100 ? "255,110,40" : "255,46,136";
    const a = dist <= 50 ? 1 : dist <= 100 ? .8 : .55;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r0 * 4);
    g.addColorStop(0, `rgba(${col},${a * .55})`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r0 * 4, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(${col},${a})`; ctx.beginPath(); ctx.arc(x, y, r0, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.setLineDash([R * .03, R * .025]); ctx.lineWidth = Math.max(2, R * .006); ctx.strokeStyle = "rgba(255,200,87,.75)";
  ctx.beginPath(); ctx.arc(cx, cy, 50 * s, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(247,242,236,.12)"; ctx.lineWidth = Math.max(1, R * .004);
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx, cy, R * .028, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = R * .008; ctx.beginPath(); ctx.arc(cx, cy, R * .055, 0, 7); ctx.stroke();
  ctx.font = `600 ${Math.round(R * .045)}px ${F}`; ctx.fillStyle = "rgba(255,200,87,.95)"; ctx.textAlign = "center";
  ctx.fillText("10-min walk", cx, cy - 50 * s - R * .03);
}
function bg(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, W * .4, H);
  g.addColorStop(0, "#0d0816"); g.addColorStop(1, "#1a0a1c");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function line(d) {
  return d.below >= 50 ? `More than ${d.below}% of US campuses` : `#${fmt(d.rank)} of ${fmt(d.N)} US campuses`;
}
function wrap(ctx, text, maxW) {
  const words = text.split(" "), lines = [];
  let l = "";
  for (const w of words) { const t = l ? l + " " + w : w; if (ctx.measureText(t).width > maxW && l) { lines.push(l); l = w; } else l = t; }
  lines.push(l); return lines;
}
function brand(ctx, x, y, size, align) {
  ctx.textAlign = align || "left"; ctx.font = `700 ${size}px ${F}`;
  const g = ctx.createLinearGradient(x, 0, x + size * 7, 0); g.addColorStop(0, "#ffc857"); g.addColorStop(.6, "#ff5f1f"); g.addColorStop(1, "#ff2e88");
  ctx.fillStyle = g; ctx.fillText("SavorScout", x, y);
}
function chips(ctx, d, x, y, maxW, h, fs) {
  ctx.font = `500 ${fs}px ${F}`; ctx.textAlign = "left";
  let cx = x;
  for (const [n, m] of d.cr) {
    const t = `${n} · ${m} min`, w = ctx.measureText(t).width + h * .9;
    if (cx + w > x + maxW) break;
    ctx.fillStyle = "rgba(255,255,255,.08)"; ctx.strokeStyle = "rgba(255,255,255,.16)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(cx, y, w, h, h / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#f7f2ec"; ctx.fillText(t, cx + h * .45, y + h * .66);
    cx += w + h * .3;
  }
}
function story(c, d) {
  const ctx = c.getContext("2d"), W = 1080, H = 1920;
  bg(ctx, W, H);
  brand(ctx, 80, 130, 46); ctx.font = `500 30px ${F}`; ctx.fillStyle = "rgba(247,242,236,.6)"; ctx.textAlign = "right"; ctx.fillText("Food within a walk", W - 80, 128);
  art(ctx, d, W / 2, 680, 430, false);
  ctx.textAlign = "left"; ctx.fillStyle = "#f7f2ec"; ctx.font = `700 64px ${F}`;
  const nl = wrap(ctx, d.n, W - 160).slice(0, 2); nl.forEach((t, i) => ctx.fillText(t, 80, 1250 + i * 74));
  let y = 1250 + (nl.length - 1) * 74 + 58;
  ctx.font = `400 34px ${F}`; ctx.fillStyle = "rgba(247,242,236,.6)"; ctx.fillText(d.city, 80, y); y += 190;
  const g = ctx.createLinearGradient(80, 0, 600, 0); g.addColorStop(0, "#ffc857"); g.addColorStop(.6, "#ff5f1f"); g.addColorStop(1, "#ff2e88");
  ctx.font = `700 190px ${F}`; ctx.fillStyle = g; ctx.fillText(fmt(d.h), 72, y);
  const nw = ctx.measureText(fmt(d.h)).width;
  ctx.font = `500 36px ${F}`; ctx.fillStyle = "#f7f2ec"; ctx.fillText("places to eat", 100 + nw, y - 92); ctx.fillText("within a 10-min walk", 100 + nw, y - 44);
  y += 80; ctx.font = `600 40px ${F}`; ctx.fillStyle = "#ffc857"; ctx.fillText(line(d), 80, y);
  chips(ctx, d, 80, y + 54, W - 160, 72, 30);
  ctx.font = `500 30px ${F}`; ctx.fillStyle = "rgba(247,242,236,.55)"; ctx.textAlign = "center"; ctx.fillText("savorscout.net", W / 2, H - 70);
}
function wide(c, d) {
  const ctx = c.getContext("2d"), W = 1200, H = 630;
  bg(ctx, W, H);
  art(ctx, d, 315, 315, 270, true);
  const x = 640;
  brand(ctx, x, 92, 30);
  ctx.textAlign = "left"; ctx.fillStyle = "#f7f2ec"; ctx.font = `700 44px ${F}`;
  const nl = wrap(ctx, d.n, W - x - 50).slice(0, 2); nl.forEach((t, i) => ctx.fillText(t, x, 160 + i * 52));
  let y = 160 + nl.length * 52 + 140;
  const g = ctx.createLinearGradient(x, 0, x + 360, 0); g.addColorStop(0, "#ffc857"); g.addColorStop(.6, "#ff5f1f"); g.addColorStop(1, "#ff2e88");
  ctx.font = `700 150px ${F}`; ctx.fillStyle = g; ctx.fillText(fmt(d.h), x - 6, y);
  const nw = ctx.measureText(fmt(d.h)).width;
  ctx.font = `500 26px ${F}`; ctx.fillStyle = "#f7f2ec"; ctx.fillText("places to eat", x + nw + 14, y - 70); ctx.fillText("within a 10-min walk", x + nw + 14, y - 36);
  ctx.font = `600 28px ${F}`; ctx.fillStyle = "#ffc857"; ctx.fillText(line(d), x, y + 52);
  chips(ctx, d, x, y + 86, W - x - 40, 50, 22);
}

function rr(ctx){ if(!ctx.roundRect) ctx.roundRect=function(x,y,w,h,r){this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath();}; }
var cache = {};
function load(slug) {
  if (!cache[slug]) cache[slug] = fetch("/card/d/" + slug + ".json").then(function (r) { if (!r.ok) throw 0; return r.json(); });
  return cache[slug];
}
function fontReady() { return document.fonts && document.fonts.load ? document.fonts.load("700 40px 'Space Grotesk'").catch(function(){}) : Promise.resolve(); }
function drawWide(canvas, d) { rr(canvas.getContext("2d")); wide(canvas, d); }
function storyBlob(d) {
  var c = document.createElement("canvas"); c.width = 1080; c.height = 1920; rr(c.getContext("2d")); story(c, d);
  return new Promise(function (res) { c.toBlob(res, "image/png"); });
}
function fileName(slug) { return slug.slice(0, 60) + "-food-card.png"; }
function save(blob, slug) {
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName(slug);
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
window.SSCard = { load: load, drawWide: drawWide, storyBlob: storyBlob, fontReady: fontReady };

/* Campus page: the share card. */
var box = document.querySelector("[data-card]");
if (!box) return;
var slug = box.getAttribute("data-card"), share = box.closest(".ss-share"), url = share.dataset.url;
var cv = box.querySelector("canvas"), ok = share.querySelector(".ss-share__ok");
function note(m){ if(!ok) return; ok.textContent=m; ok.classList.add("on"); setTimeout(function(){ok.classList.remove("on")},2400); }
Promise.all([load(slug), fontReady()]).then(function (r) {
  var d = r[0]; drawWide(cv, d); box.classList.add("on");
  var go = share.querySelector("[data-act=card]"), sv = share.querySelector("[data-act=save]");
  var blobP = null; function blob(){ return blobP || (blobP = storyBlob(d)); }
  if (sv) sv.onclick = function () { blob().then(function (b) { save(b, slug); note("Image saved"); }); };
  if (go) go.onclick = function () {
    blob().then(function (b) {
      var f = new File([b], fileName(slug), { type: "image/png" });
      var u0 = share.dataset.url || url, link = u0 + (u0.indexOf("?") < 0 ? "?" : "&") + "utm_source=share&utm_medium=card";   // visits from shared cards, counted apart in GA4
      var text = d.a + ": " + d.h.toLocaleString("en-US") + " places to eat within a 10-minute walk. " + link;
      try { if (window.gtag) gtag("event", "share", { method: "card", content_type: "campus_card", item_id: slug }); } catch (e) { /* no analytics */ }
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], text: text }).catch(function(){});
      } else {
        save(b, slug);
        if (navigator.clipboard) navigator.clipboard.writeText(link).catch(function(){});
        note("Image saved and link copied");
      }
    });
  };
}).catch(function () { box.remove(); var x = share.querySelectorAll("[data-act=card],[data-act=save],.ss-share__emb"); x.forEach(function(e){e.remove()}); });
})();
