/* Savor Scout restaurant kit: /kit/<campus>/<place> (scripts/make-kits.js).
 *
 * Draws one restaurant's free kit in the browser from /kit/d/<campus>.json:
 * a badge for its website (HTML to paste, or a PNG), an Instagram post
 * (1080x1350) and story (1080x1920) with the campus dot map and the
 * restaurant lit up on it, and a letter-size window sign with a QR code.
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
  var measure = document.createElement("canvas").getContext("2d");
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
    ctx.font = weight + " " + small + "px " + (family || SANS);
    return { size: small, lines: wrap(ctx, text, max).slice(0, rows) };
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
    ["kit-badge", "kit-social", "kit-sign", "kit-about"].forEach(function (id) { $(id).hidden = false; });
    ev("kit_view", { kit: k.camp, fact: k.f });

    /* 1. website badge */
    var code = badgeHtml(k);
    $("badge-preview").innerHTML = code;
    $("badge-code").value = code;
    var link = ORIGIN + k.u + "?utm_source=badge&utm_medium=restaurant&utm_campaign=" + encodeURIComponent(k.camp);
    $("badge-link").href = link; $("badge-link").textContent = ORIGIN + k.u;
    $("badge-copy").onclick = function () { copy(code, $("badge-copy")); ev("kit_badge_copy", { kit: k.camp }); };

    /* 3. window sign (drawn after fonts load, below) and sources */
    $("sign-print").onclick = function () { ev("kit_print", { kit: k.camp }); window.print(); };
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
      $("sign").innerHTML = signSvg(d, k);
      var pr = document.createElement("div");      // what printing shows: the sign alone, on one page
      pr.id = "kit-print"; pr.innerHTML = $("sign").innerHTML.replace(/\bkg\b/g, "kgp");   // own gradient id: the
      document.body.appendChild(pr);                                                          // screen copy is hidden in print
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

  /* ---- the badge: plain HTML with inline styles, so it works on any site ---- */
  function badgeHtml(k) {
    var href = ORIGIN + k.u + "?utm_source=badge&utm_medium=restaurant&utm_campaign=" + encodeURIComponent(k.camp);
    return '<a href="' + esc(href) + '" style="display:inline-flex;align-items:center;gap:12px;padding:12px 18px 12px 14px;' +
      'border-radius:16px;background:#13101c;border:1px solid rgba(255,200,87,.45);color:#fdf8f2;text-decoration:none;' +
      'font-family:system-ui,-apple-system,\'Segoe UI\',Roboto,sans-serif;line-height:1.2;box-shadow:0 6px 22px rgba(0,0,0,.25)">' +
      '<img src="' + ORIGIN + '/logo-flame-128.webp" width="22" height="31" alt="" style="display:block;flex:none;border:0">' +
      '<span style="display:block;text-align:left">' +
      '<span style="display:block;font-size:10px;font-weight:700;letter-spacing:.16em;color:#ffc857">SAVOR SCOUT</span>' +
      '<span style="display:block;font-size:15px;font-weight:700;margin-top:3px">' + esc(k.head) + '</span>' +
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
    ctx.fillText("CAMPUS FOOD MAP", W - X, top + 29); ctx.textAlign = "left";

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
    ctx.fillText("Every place to eat near campus", W - X, fy - 2); ctx.textAlign = "left";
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
    var R = Math.min(150, Math.max(30, k.mi * 100 * 2.4));      // view radius, hundredths of a mile
    var cx = x0 + w / 2, cy = y0 + h / 2, s = (Math.min(w, h) / 2 - 36) / R;
    var pts = d.campus.pts || [];
    for (var i = 0; i + 1 < pts.length; i += 2) {
      var px = cx + pts[i] * s, py = cy - pts[i + 1] * s;
      if (px < x0 || px > x0 + w || py < y0 || py > y0 + h) continue;
      var far = Math.hypot(pts[i], pts[i + 1]) / (R * 1.5);
      ctx.fillStyle = "rgba(255,200,87," + Math.max(0.16, 0.62 - far * 0.45).toFixed(2) + ")";
      ctx.beginPath(); ctx.arc(px, py, 3.4, 0, 7); ctx.fill();
    }
    /* the distance, as a ring around campus, labelled on the side away from the restaurant */
    var rr = k.mi * 100 * s, rx = cx + k.x * s, ry = cy - k.y * s;
    if (rr > 22) {
      ctx.setLineDash([10, 10]); ctx.strokeStyle = "rgba(253,248,242,.3)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = C.mid; ctx.font = "500 22px " + MONO; ctx.textAlign = "center";
      var below = ry < cy;
      ctx.textBaseline = below ? "top" : "bottom";
      ctx.fillText(k.ring, cx, below ? Math.max(cy + rr + 10, cy + 58) : cy - rr - 10); ctx.textAlign = "left";
    }
    /* campus */
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = C.ink; ctx.shadowColor = "rgba(253,248,242,.6)"; ctx.shadowBlur = 18;
    ctx.fillRect(-11, -11, 22, 22); ctx.restore();
    ctx.fillStyle = C.ink; ctx.font = "600 24px " + SANS; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText("Campus", cx, cy + 22); ctx.textAlign = "left";
    /* the restaurant */
    var g = ctx.createRadialGradient(rx, ry, 0, rx, ry, 70);
    g.addColorStop(0, "rgba(255,95,31,.75)"); g.addColorStop(1, "rgba(255,95,31,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(rx, ry, 70, 0, 7); ctx.fill();
    ctx.fillStyle = C.ember; ctx.strokeStyle = C.ink; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(rx, ry, 14, 0, 7); ctx.fill(); ctx.stroke();
    /* its label, on the side with room, never over the campus label */
    ctx.font = "600 27px " + SANS;
    var label = clip(ctx, k.n, w * 0.5), lw = ctx.measureText(label).width + 36, lh = 52;
    var right = rx < x0 + w * 0.55, lx = right ? rx + 30 : rx - 30 - lw;
    var ly = ry - lh - 18;
    if (ly < y0 + 16 || (Math.abs(lx + lw / 2 - cx) < lw && Math.abs(ly - cy) < 90)) ly = ry + 22;
    lx = Math.max(x0 + 16, Math.min(lx, x0 + w - 16 - lw));
    rounded(ctx, lx, ly, lw, lh, 26); ctx.fillStyle = "rgba(7,5,11,.9)"; ctx.fill();
    ctx.strokeStyle = C.ember; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = C.ink; ctx.textBaseline = "middle"; ctx.fillText(label, lx + 18, ly + lh / 2 + 1);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  /* ---- window sign: letter size, white, for printing --------------------- */
  function signSvg(d, k) {
    var W = 850, H = 1100, X = 70;
    measure.font = "700 66px " + SANS;
    var head = fit(measure, k.head, 700, 76, 46, W - 2 * X, 3);
    var y = 230, parts = [];
    parts.push('<rect width="' + W + '" height="' + H + '" fill="#fff"/>');
    parts.push('<defs><linearGradient id="kg" x1="0" x2="1"><stop offset="0" stop-color="#ffc857"/><stop offset=".55" stop-color="#ff5f1f"/><stop offset="1" stop-color="#ff2e88"/></linearGradient></defs>');
    parts.push('<rect width="' + W + '" height="18" fill="url(#kg)"/>');
    measure.font = "600 26px " + MONO;
    var bw = measure.measureText("SAVOR SCOUT").width + 6 * 10, bx = (W - (34 + 16 + bw)) / 2;   // logo, gap, letter-spaced name
    parts.push('<image href="/logo-flame-128.webp" x="' + bx.toFixed(1) + '" y="74" width="34" height="48"/>');
    parts.push('<text x="' + (bx + 50).toFixed(1) + '" y="108" font-family=\'' + MONO + '\' font-size="26" font-weight="600" letter-spacing="6" fill="#07050b">SAVOR SCOUT</text>');
    head.lines.forEach(function (l, i) {
      parts.push('<text x="' + W / 2 + '" y="' + (y + i * head.size * 1.08) + '" text-anchor="middle" font-family=\'' + SANS +
        '\' font-size="' + head.size + '" font-weight="700" fill="#07050b">' + esc(l) + '</text>');
    });
    y += (head.lines.length - 1) * head.size * 1.08 + 76;
    measure.font = "600 44px " + SANS;
    parts.push('<text x="' + W / 2 + '" y="' + y + '" text-anchor="middle" font-family=\'' + SANS + '\' font-size="44" font-weight="600" fill="#ff5f1f">' +
      esc(clip(measure, k.n, W - 2 * X)) + '</text>');
    y += 52;
    parts.push('<text x="' + W / 2 + '" y="' + y + '" text-anchor="middle" font-family=\'' + SANS + '\' font-size="26" fill="#3d3647">' + esc(k.dist) + '</text>');
    /* QR code to the page that lists it */
    /* Short: the fewer characters, the bigger each square, the farther away it scans. */
    var url = ORIGIN + k.u + "?utm_source=sign&utm_medium=qr&utm_campaign=" + placeSlug;
    var q = qrcode(0, "M"); q.addData(url); q.make();
    var n = q.getModuleCount(), size = 330, cell = size / (n + 8), qx = (W - size) / 2, qy = y + 46, path = "";
    for (var r = 0; r < n; r++) {          // in module units, one rectangle per run of dark squares
      for (var c = 0; c < n; c++) {
        if (!q.isDark(r, c)) continue;
        var run = 1; while (c + run < n && q.isDark(r, c + run)) run++;
        path += "M" + (c + 4) + " " + (r + 4) + "h" + run + "v1h-" + run + "z";
        c += run - 1;
      }
    }
    parts.push('<rect x="' + qx + '" y="' + qy + '" width="' + size + '" height="' + size + '" fill="#fff"/>');
    parts.push('<g transform="translate(' + qx + ' ' + qy + ') scale(' + cell.toFixed(4) + ')"><path d="' + path + '" fill="#07050b" shape-rendering="crispEdges"/></g>');
    y = qy + size + 34;
    measure.font = "500 24px " + SANS;
    wrap(measure, k.scan, W - 2 * X).forEach(function (l, i) {
      parts.push('<text x="' + W / 2 + '" y="' + (y + i * 32) + '" text-anchor="middle" font-family=\'' + SANS + '\' font-size="24" fill="#07050b">' + esc(l) + '</text>');
    });
    parts.push('<text x="' + W / 2 + '" y="' + (H - 92) + '" text-anchor="middle" font-family=\'' + SANS + '\' font-size="30" font-weight="700" fill="#07050b">savorscout.net</text>');
    measure.font = "400 15px " + SANS;
    wrap(measure, k.fine, W - 2 * X).forEach(function (l, i) {
      parts.push('<text x="' + W / 2 + '" y="' + (H - 56 + i * 20) + '" text-anchor="middle" font-family=\'' + SANS + '\' font-size="15" fill="#6b6475">' + esc(l) + '</text>');
    });
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Window sign: ' + esc(k.head) + '">' + parts.join("") + '</svg>';
  }
})();
