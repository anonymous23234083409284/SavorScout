/* Savor Scout restaurant kit, drawn on a local page by outreach/kit-files.js
 * (not on the site since Dec 26: the images go out as email attachments).
 *
 * Draws one restaurant's free kit in the browser from /kit/d/<campus>.json:
 * something to share on its website (a badge: HTML to paste, or an image to
 * upload and link) and something to share on social media (one image, sized
 * for a post, 1080x1350, and a story, 1080x1920, with the campus dot map and
 * the restaurant lit up on it). The owner, Dec 25: "Stick with only the badge
 * and the social media sharable thing."
 *
 * The badge is a plain link to the page that shows the claim, at its
 * canonical address with no tracking tags, so the credit for the link goes to
 * that page. It says what it is (Savor Scout, and the fact), never a stuffed
 * keyword phrase, has one link, and is never a condition of anything: the
 * restaurant chooses to show it. Visits it sends show in GA4 as referrals
 * from the restaurant's site.
 * Everything is made on this device; nothing is uploaded. Every number on it
 * comes precomputed from the site's data (outreach/kits.js).
 */
(function () {
  "use strict";
  var ORIGIN = "https://www.savorscout.net";
  var C = { void: "#07050b", raised: "#13101c", panel: "#0d0816", ember: "#ff5f1f", saffron: "#ffc857",
    magenta: "#ff2e88", ink: "#fdf8f2", soft: "#b9aec4", mid: "#8d84a0" };
  var SANS = '"Space Grotesk", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  var MONO = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  };
  function ev(name, p) { try { if (window.gtag) window.gtag("event", name, p || {}); } catch (e) { /* no analytics */ } }

  var m = location.pathname.match(/^\/kit\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/);
  if (!m) { fail(); return; }
  var campusSlug = m[1], placeSlug = m[2];

  fetch("/kit/d/" + campusSlug + ".json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { var k = d.kits[placeSlug]; if (!k) throw new Error("no kit"); start(d, k); })
    .catch(fail);

  function fail() {
    $("kit-h1").textContent = "This kit link isn't working";
    $("kit-lede").innerHTML = 'Check the address in our email, or reply to that email and we\'ll send the right one. ' +
      'Or <a href="/">find a place to eat with Savor Scout</a>.';
  }

  /* ---- text helpers ------------------------------------------------------ */
  function wrap(ctx, text, max) {
    var words = String(text).split(/\s+/), lines = [], line = "";
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + " " + words[i] : words[i];
      if (line && ctx.measureText(t).width > max) { lines.push(line); line = words[i]; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }
  /* The biggest size from `big` down to `small` at which `text` fits `max` wide in `rows` lines. */
  function fit(ctx, text, weight, big, small, max, rows, family) {
    for (var s = big; s >= small; s -= 2) {
      ctx.font = weight + " " + s + "px " + (family || SANS);
      var lines = wrap(ctx, text, max);
      if (lines.length <= rows && lines.every(function (l) { return ctx.measureText(l).width <= max; })) return { size: s, lines: lines };
    }
    /* Still too long at the smallest size: one more line, never dropped words
       (a cut-off headline would change the claim). The map below gives up the room. */
    ctx.font = weight + " " + small + "px " + (family || SANS);
    return { size: small, lines: wrap(ctx, text, max) };
  }
  function clip(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    while (text.length > 1 && ctx.measureText(text + "…").width > max) text = text.slice(0, -1);
    return text.replace(/\s+$/, "") + "…";
  }
  function rounded(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function spaced(ctx, text, x, y, gap) {   // letter-spaced caps, left aligned
    for (var i = 0; i < text.length; i++) { ctx.fillText(text[i], x, y); x += ctx.measureText(text[i]).width + gap; }
    return x;
  }

  var logo = new Image();
  var logoReady = new Promise(function (res) { logo.onload = res; logo.onerror = res; });
  logo.src = "/logo-flame-128.webp";

  /* ---- the page ---------------------------------------------------------- */
  function start(d, k) {
    document.title = k.n + ": your free Savor Scout kit";
    $("kit-h1").textContent = k.h1;
    $("kit-lede").innerHTML = esc(k.lede) + (k.also && k.also.length
      ? " It's also " + k.also.map(function (a) { return "<strong>" + esc(a) + "</strong>"; }).join(" and ") + "." : "");
    ["kit-badge", "kit-social", "kit-about"].forEach(function (id) { $(id).hidden = false; });
    ev("kit_view", { kit: k.camp, fact: k.f });

    /* 1. website badge */
    var code = badgeHtml(k);
    $("badge-preview").innerHTML = code;
    $("badge-code").value = code;
    $("badge-link").href = ORIGIN + k.u; $("badge-link").textContent = ORIGIN + k.u;
    $("badge-alt").textContent = "Savor Scout: " + k.head;
    $("badge-copy").onclick = function () { copy(code, $("badge-copy")); ev("kit_badge_copy", { kit: k.camp }); };

    /* where the numbers come from */
    $("kit-source").innerHTML = esc(k.src) + ' See ' + esc(k.n) + ' on <a href="' + esc(k.u) + '">' + esc(k.ut) + '</a>.';

    /* 2. captions */
    $("captions").innerHTML = k.caps.map(function (c, i) {
      return '<li><p>' + esc(c) + '</p><button type="button" class="kit-btn kit-btn--quiet" data-cap="' + i + '">Copy</button></li>';
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("[data-cap]"), function (b) {
      b.onclick = function () { copy(k.caps[+b.getAttribute("data-cap")], b); ev("kit_caption_copy", { kit: k.camp }); };
    });

    var fonts = document.fonts ? Promise.all([
      document.fonts.load('700 80px "Space Grotesk"'), document.fonts.load('600 40px "Space Grotesk"'),
      document.fonts.load('500 26px "IBM Plex Mono"'), document.fonts.load('600 26px "IBM Plex Mono"'),
    ]).catch(function () {}) : Promise.resolve();
    Promise.all([fonts, logoReady]).then(function () {
      drawCard($("post"), d, k, "post");
      drawCard($("story"), d, k, "story");
      Array.prototype.forEach.call(document.querySelectorAll("[data-dl]"), function (b) {
        b.onclick = function () { download($(b.getAttribute("data-dl")), b.getAttribute("data-dl"), k); };
      });
      $("badge-png").onclick = function () { download(badgeCanvas(k), "badge", k); };
    });
  }

  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1600); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { /* the code box can still be selected by hand */ }
      document.body.removeChild(ta);
    }
  }
  function download(cv, kind, k) {
    ev("kit_download", { kit: k.camp, kind: kind });
    cv.toBlob(function (b) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = placeSlug + "-savor-scout-" + kind + ".png";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }, "image/png");
  }

  /* ---- the badge: plain HTML with inline styles, so it works on any site ----
     One link, to the page's canonical address; it opens in a new tab so the
     restaurant's visitors keep their place on its site. The spaces between the
     parts don't show, but keep the words apart where a site strips the styles,
     and in the link's text as search engines read it. */
  function badgeHtml(k) {
    var href = ORIGIN + k.u;
    return '<a href="' + esc(href) + '" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:12px;padding:12px 18px 12px 14px;' +
      'border-radius:16px;background:#13101c;border:1px solid rgba(255,200,87,.45);color:#fdf8f2;text-decoration:none;' +
      'font-family:system-ui,-apple-system,\'Segoe UI\',Roboto,sans-serif;line-height:1.2;box-shadow:0 6px 22px rgba(0,0,0,.25)">' +
      '<img src="' + ORIGIN + '/logo-flame-128.webp" width="22" height="31" alt="" style="display:block;flex:none;border:0"> ' +
      '<span style="display:block;text-align:left">' +
      '<span style="display:block;font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#ffc857">Savor Scout</span> ' +
      '<span style="display:block;font-size:15px;font-weight:700;margin-top:3px">' + esc(k.head) + '</span> ' +
      '<span style="display:block;font-size:11.5px;color:#b9aec4;margin-top:3px">' + esc(k.sub) + ' &middot; savorscout.net</span>' +
      '</span></a>';
  }
  function badgeCanvas(k) {
    var s = 2, pad = 28 * s, gap = 24 * s, lw = 44, lh = 62;
    var cv = document.createElement("canvas"), ctx = cv.getContext("2d");
    ctx.font = "700 " + 15 * s + "px " + SANS; var w1 = ctx.measureText(k.head).width;
    ctx.font = "500 " + 11.5 * s + "px " + SANS; var w2 = ctx.measureText(k.sub + " · savorscout.net").width;
    cv.width = Math.ceil(pad + lw + gap + Math.max(w1, w2, 200 * s) + pad); cv.height = 150;
    ctx = cv.getContext("2d");
    rounded(ctx, 2, 2, cv.width - 4, cv.height - 4, 30); ctx.fillStyle = C.raised; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,200,87,.45)"; ctx.stroke();
    if (logo.naturalWidth) ctx.drawImage(logo, pad, (cv.height - lh) / 2, lw, lh);
    var x = pad + lw + gap;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = C.saffron; ctx.font = "700 " + 10 * s + "px " + MONO; spaced(ctx, "SAVOR SCOUT", x, 46, 3);
    ctx.fillStyle = C.ink; ctx.font = "700 " + 15 * s + "px " + SANS; ctx.fillText(k.head, x, 86);
    ctx.fillStyle = C.soft; ctx.font = "500 " + 11.5 * s + "px " + SANS; ctx.fillText(k.sub + " · savorscout.net", x, 120);
    return cv;
  }

  /* ---- Instagram post and story ------------------------------------------ */
  function drawCard(cv, d, k, kind) {
    var W = cv.width, H = cv.height, ctx = cv.getContext("2d"), story = kind === "story";
    ctx.fillStyle = C.void; ctx.fillRect(0, 0, W, H);
    glow(ctx, W * 0.88, H * 0.06, W * 0.75, "rgba(255,95,31,.38)");
    glow(ctx, W * 0.08, H * 0.97, W * 0.8, "rgba(255,46,136,.26)");
    var X = 72, top = story ? 150 : 76;

    /* brand line */
    if (logo.naturalWidth) ctx.drawImage(logo, X, top, 40, 56);
    ctx.textBaseline = "middle"; ctx.fillStyle = C.saffron; ctx.font = "600 27px " + MONO;
    spaced(ctx, "SAVOR SCOUT", X + 58, top + 29, 5);
    ctx.fillStyle = C.mid; ctx.font = "500 22px " + MONO; ctx.textAlign = "right";
    ctx.fillText("LOCAL FOOD MAP", W - X, top + 29); ctx.textAlign = "left";

    /* headline */
    var hd = fit(ctx, k.head, 700, story ? 112 : 100, 60, W - 2 * X, 3);
    var hy = top + 76 + Math.round(hd.size * 0.78) + (story ? 40 : 14);   // first baseline, clear of the brand line
    ctx.textBaseline = "alphabetic"; ctx.font = "700 " + hd.size + "px " + SANS;
    var grad = ctx.createLinearGradient(X, 0, W - X, 0);
    grad.addColorStop(0, C.saffron); grad.addColorStop(0.55, C.ember); grad.addColorStop(1, C.magenta);
    hd.lines.forEach(function (l, i) { ctx.fillStyle = i === 0 ? grad : C.ink; ctx.fillText(l, X, hy + i * hd.size * 1.06); });
    var mapTop = hy + (hd.lines.length - 1) * hd.size * 1.06 + (story ? 90 : 56);

    /* map */
    var footH = story ? 470 : 300;
    var mh = H - mapTop - footH, mw = W - 2 * X;
    drawMap(ctx, X, mapTop, mw, mh, d, k);

    /* the restaurant */
    var by = mapTop + mh + (story ? 92 : 74);
    ctx.fillStyle = C.ink; var nm = fit(ctx, k.n, 600, story ? 64 : 56, 34, W - 2 * X, 1);
    ctx.font = "600 " + nm.size + "px " + SANS; ctx.fillText(clip(ctx, k.n, W - 2 * X), X, by);
    ctx.fillStyle = C.soft; ctx.font = "500 " + (story ? 28 : 25) + "px " + MONO;
    ctx.fillText(clip(ctx, k.addr, W - 2 * X), X, by + (story ? 54 : 46));
    ctx.fillStyle = C.saffron; ctx.font = "600 " + (story ? 36 : 32) + "px " + SANS;
    ctx.fillText(clip(ctx, k.dist, W - 2 * X), X, by + (story ? 118 : 100));

    /* footer */
    var fy = H - (story ? 150 : 62);
    ctx.strokeStyle = "rgba(253,248,242,.12)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X, fy - 46); ctx.lineTo(W - X, fy - 46); ctx.stroke();
    ctx.fillStyle = C.ink; ctx.font = "700 32px " + SANS; ctx.fillText("savorscout.net", X, fy);
    ctx.fillStyle = C.mid; ctx.font = "500 21px " + MONO; ctx.textAlign = "right";
    ctx.fillText("Places to eat in cities, metros, and communities", W - X, fy - 2); ctx.textAlign = "left";
  }
  /* centred text on a patch of the map's own colour, so the dots don't run through it */
  function backed(ctx, text, x, y, size, top) {
    var tw = ctx.measureText(text).width, ink = ctx.fillStyle;
    rounded(ctx, x - tw / 2 - 10, top ? y - 5 : y - size - 5, tw + 20, size + 10, 10);
    ctx.fillStyle = C.panel; ctx.fill(); ctx.fillStyle = ink;
    ctx.textAlign = "center"; ctx.textBaseline = top ? "top" : "bottom"; ctx.fillText(text, x, y);
    ctx.textAlign = "left";
  }
  function glow(ctx, x, y, r, color) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, "rgba(7,5,11,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  function drawMap(ctx, x0, y0, w, h, d, k) {
    ctx.save();
    rounded(ctx, x0, y0, w, h, 34); ctx.fillStyle = C.panel; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,200,87,.16)"; ctx.stroke();
    ctx.clip();
    /* k.mi is rounded to a tenth; the offset is exact, in hundredths of a mile. The view
       radius follows the offset, so the restaurant is always on the map (2.5-mile places
       used to fall off it). */
    var dist = Math.hypot(k.x, k.y);
    var R = Math.max(30, dist * 2.4);
    var cx = x0 + w / 2, cy = y0 + h / 2, s = (Math.min(w, h) / 2 - 36) / R;
    var pts = d.campus.pts || [];
    for (var i = 0; i + 1 < pts.length; i += 2) {
      var px = cx + pts[i] * s, py = cy - pts[i + 1] * s;
      if (px < x0 || px > x0 + w || py < y0 || py > y0 + h) continue;
      var far = Math.hypot(pts[i], pts[i + 1]) / (R * 1.5);
      ctx.fillStyle = "rgba(255,200,87," + Math.max(0.16, 0.62 - far * 0.45).toFixed(2) + ")";
      ctx.beginPath(); ctx.arc(px, py, 3.4, 0, 7); ctx.fill();
    }
    /* The distance, as a ring through the restaurant. The ring's label and the campus label go
       on the side of campus away from the restaurant and its own label on its side, so none of
       them land on each other, even for places under a tenth of a mile away. */
    var rr = dist * s, rx = cx + k.x * s, ry = cy - k.y * s, up = ry < cy;
    if (rr > 60) {
      ctx.setLineDash([10, 10]); ctx.strokeStyle = "rgba(253,248,242,.3)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = C.mid; ctx.font = "500 22px " + MONO;
      backed(ctx, k.ring, cx, up ? Math.max(cy + rr + 10, cy + 64) : Math.min(cy - rr - 10, cy - 64), 22, up);
    }
    /* campus */
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = C.ink; ctx.shadowColor = "rgba(253,248,242,.6)"; ctx.shadowBlur = 18;
    ctx.fillRect(-11, -11, 22, 22); ctx.restore();
    ctx.fillStyle = C.ink; ctx.font = "600 24px " + SANS;
    backed(ctx, "Campus", cx, up ? cy + 26 : cy - 26, 24, up);
    /* the restaurant */
    var g = ctx.createRadialGradient(rx, ry, 0, rx, ry, 70);
    g.addColorStop(0, "rgba(255,95,31,.75)"); g.addColorStop(1, "rgba(255,95,31,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(rx, ry, 70, 0, 7); ctx.fill();
    ctx.fillStyle = C.ember; ctx.strokeStyle = C.ink; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(rx, ry, 14, 0, 7); ctx.fill(); ctx.stroke();
    /* its label: above it when it's north of campus, below it otherwise, and to the side with room */
    ctx.font = "600 27px " + SANS;
    var label = clip(ctx, k.n, w * 0.5), lw = ctx.measureText(label).width + 36, lh = 52;
    var right = rx < x0 + w * 0.55, lx = right ? rx + 30 : rx - 30 - lw;
    var ly = up ? ry - lh - 18 : ry + 22;
    if (ly < y0 + 16) ly = ry + 22; else if (ly + lh > y0 + h - 16) ly = ry - lh - 18;
    lx = Math.max(x0 + 16, Math.min(lx, x0 + w - 16 - lw));
    rounded(ctx, lx, ly, lw, lh, 26); ctx.fillStyle = "rgba(7,5,11,.9)"; ctx.fill();
    ctx.strokeStyle = C.ember; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = C.ink; ctx.textBaseline = "middle"; ctx.fillText(label, lx + 18, ly + lh / 2 + 1);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

})();
