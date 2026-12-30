/* The places on a page that are open at this minute, by the clock where they are. The page's own table (scripts/lib/now.js) says how many are open at each hour. */
(function () {
  var data = document.getElementById("ss-now-d"), box = document.getElementById("ss-now");
  if (!data || !box || !window.Intl) return;
  try {
    var j = JSON.parse(data.textContent), at = new Date(), g = {};
    new Intl.DateTimeFormat("en-US", { timeZone: j.z, weekday: "short", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).forEach(function (p) { g[p.type] = p.value; });
    var day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(g.weekday), q = (+g.hour % 24) * 4 + g.minute / 15;
    if (day < 0) return;
    var clock = function (k) { k = k % 96; var h = Math.floor(k / 4), m = (k % 4) * 15; return k === 0 ? "midnight" : k === 48 ? "noon" : (h % 12 || 12) + (m ? ":" + m : "") + (h < 12 ? " AM" : " PM"); };
    var spans = function (w, d) { var s = w.length === 1 ? w[0] : w[(d + 7) % 7]; return !s || s === "?" ? [] : s.split(",").map(function (t) { return t.split("-").map(Number); }); };
    /* When it shuts, in quarter hours from today's midnight, or 0 if it is shut now. */
    var till = function (w) {
      var end = 0;
      spans(w, day).forEach(function (s) { if (s[0] <= q && s[1] > q) end = s[1]; });
      if (!end) spans(w, day - 1).forEach(function (s) { if (s[1] - 96 > q) end = s[1] - 96; });
      if (end === 96) spans(w, day + 1).forEach(function (s) { if (s[0] === 0) end = 96 + s[1]; });
      return end;
    };
    var next = function (w) {
      var t = 999;
      [0, 1].forEach(function (k) { spans(w, day + k).forEach(function (s) { var a = s[0] + 96 * k; if (a > q && a < t) t = a; }); });
      return t;
    };
    var all = j.p.map(function (p) { var w = p[2].split("|"); return { n: p[0], s: p[1], e: till(w), f: next(w) }; });
    var on = all.filter(function (p) { return p.e; }), show = on.slice(0, 8), soon = all.filter(function (p) { return !p.e && p.f < 999; }).sort(function (a, b) { return a.f - b.f; }).slice(0, 4);
    var links = {}, as = document.querySelectorAll("main a > strong");
    for (var i = 0; i < as.length; i++) if (!links[as[i].textContent]) links[as[i].textContent] = as[i].parentNode.href;
    var el = function (t, text, cls) { var e = document.createElement(t); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
    var row = function (p, words) {
      var li = el("li"), name = el("strong", p.n), a = links[p.n] ? el("a") : null;
      if (a) { a.href = links[p.n]; a.target = "_blank"; a.rel = "nofollow noopener"; a.appendChild(name); }
      li.appendChild(a || name); li.appendChild(document.createTextNode(", " + p.s)); li.appendChild(el("span", words, "tg")); return li;
    };
    var time = new Intl.DateTimeFormat("en-US", { timeZone: j.z, weekday: "long", hour: "numeric", minute: "2-digit" }).format(at).replace(/^(\w+),? (?:at )?/, "$1, ");
    var p = el("p"); p.appendChild(el("strong", "It is " + time + " in " + j.t + ". "));
    p.appendChild(document.createTextNode(on.length ? (on.length === j.n ? "All " + j.n : on.length + " of the " + j.n) + (on.length === 1 ? " is" : " are") + " open now" + (on.length > show.length ? ". The nearest:" : ":")
      : "None of them is open now by posted hours." + (soon.length ? " The next to open:" : "")));
    var ul = el("ul", "", "ss-short");
    (on.length ? show : soon).forEach(function (o) { ul.appendChild(row(o, on.length ? (o.e >= 192 ? "open 24 hours" : "open to " + clock(o.e)) : "opens at " + clock(o.f) + (o.f >= 96 ? " tomorrow" : ""))); });
    box.appendChild(p); if (ul.childNodes.length) box.appendChild(ul);
    box.hidden = false;
  } catch (e) { box.hidden = true; }
})();
