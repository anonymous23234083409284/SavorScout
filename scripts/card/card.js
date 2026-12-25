/* SavorScout campus card: drawn in the browser from /card/d/<slug>.json. */
(function () {
var story = SSCardDraw.story, wide = SSCardDraw.wide, rr = SSCardDraw.rr;
var cache = {};
function load(slug) {
  if (!cache[slug]) cache[slug] = fetch("/card/d/" + slug + ".json").then(function (r) { if (!r.ok) throw 0; return r.json(); });
  return cache[slug];
}
function fontReady() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  var want = ["700 40px 'Space Grotesk'", "600 40px 'Space Grotesk'", "500 40px 'Space Grotesk'"];
  var go = function () { return Promise.all(want.map(function (f) { return document.fonts.load(f); })).catch(function(){}); };
  /* The page's font stylesheet may still be loading; wait for it, then for the faces. */
  return new Promise(function (res) { if (document.readyState === "complete") res(); else window.addEventListener("load", res, { once: true }); setTimeout(res, 2500); })
    .then(go).then(function () { return document.fonts.ready; });
}
function drawWide(canvas, d, i) { rr(canvas.getContext("2d")); wide(canvas, d, i); }
function storyBlob(d, i, o) {
  var c = document.createElement("canvas"); c.width = 1080; c.height = 1920; rr(c.getContext("2d")); story(c, d, i, o);
  return new Promise(function (res) { c.toBlob(res, "image/png"); });
}
function fileName(slug) { return slug.slice(0, 60) + "-food-card.png"; }
function save(blob, slug) {
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fileName(slug);
  document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function drawStory(canvas, d, i, o) { rr(canvas.getContext("2d")); story(canvas, d, i, o); }
window.SSCard = { load: load, drawWide: drawWide, drawStory: drawStory, storyBlob: storyBlob, fontReady: fontReady, save: save };

/* Campus page: the share card, with one slide per food fact. */
var box = document.querySelector("[data-card]");
if (!box) return;
var slug = box.getAttribute("data-card"), share = box.closest(".ss-share"), url = share.dataset.url;
var cv = box.querySelector("canvas"), ok = share.querySelector(".ss-share__ok"), nav = share.querySelector(".ss-share__nav"), tvEl = share.querySelector(".ss-share__tv");
var idx = 0, D = null, blobs = {};
function note(m){ if(!ok) return; ok.textContent=m; ok.classList.add("on"); setTimeout(function(){ok.classList.remove("on")},2400); }
function show(i) {
  var n = Math.max(1, (D.facts || []).length); idx = (i + n) % n; drawWide(cv, D, idx);
  var tv = (D.tv || [])[idx];
  cv.setAttribute("aria-label", "Food fact " + (idx + 1) + " of " + n + ": " + ((D.facts[idx] || {}).t || "") + (tv ? " Scout Fact #" + tv[0] + ": " + tv[1] : ""));
  /* The Scout Fact again as text under the card, where the card is too small to read it (phones). */
  if (tvEl && tv) {
    var cap = document.createElement("span"), txt = document.createElement("span"), b = document.createElement("b");
    cap.className = "ss-cap"; cap.setAttribute("aria-hidden", "true"); cap.textContent = "#" + tv[0];
    b.textContent = "SCOUT FACT #" + tv[0]; txt.appendChild(b); txt.appendChild(document.createTextNode(tv[1]));
    tvEl.replaceChildren(cap, txt); tvEl.hidden = false;
  }
  if (nav) nav.querySelectorAll("[data-i]").forEach(function (b) { b.setAttribute("aria-current", +b.dataset.i === idx ? "true" : "false"); });
}
function blob(){ var k = idx; return blobs[k] || (blobs[k] = storyBlob(D, k)); }
Promise.all([load(slug), fontReady()]).then(function (r) {
  D = r[0]; box.classList.add("on");
  var n = (D.facts || []).length;
  if (nav && n > 1) {
    var h = '<button type="button" class="ss-share__arrow" data-step="-1" aria-label="Previous fact">‹</button><span class="ss-share__dots">';
    for (var i = 0; i < n; i++) h += '<button type="button" data-i="' + i + '" aria-label="Fact ' + (i + 1) + '"></button>';
    nav.innerHTML = h + '</span><button type="button" class="ss-share__arrow" data-step="1" aria-label="Next fact">›</button>';
    nav.onclick = function (e) { var b = e.target.closest("button"); if (!b) return; if (b.dataset.step) show(idx + +b.dataset.step); else show(+b.dataset.i); };
    nav.hidden = false;
    var sx = null;
    box.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", function (e) { if (sx === null) return; var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1)); sx = null; });
  }
  show(0);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { show(idx); blobs = {}; });
  var go = share.querySelector("[data-act=card]"), sv = share.querySelector("[data-act=save]");
  if (sv) sv.onclick = function () { blob().then(function (b) { save(b, slug); note("Image saved"); }); };
  if (go) go.onclick = function () {
    blob().then(function (b) {
      var f = new File([b], fileName(slug), { type: "image/png" });
      var u0 = share.dataset.url || url, link = u0 + (u0.indexOf("?") < 0 ? "?" : "&") + "utm_source=share&utm_medium=card";   // visits from shared cards, counted apart in GA4
      var text = ((D.facts[idx] || {}).t || "") + " " + link;
      try { if (window.gtag) gtag("event", "share", { method: "card", content_type: "campus_card", item_id: slug }); } catch (e) { /* no analytics */ }
      if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], text: text }).catch(function(){});
      else { save(b, slug); if (navigator.clipboard) navigator.clipboard.writeText(link).catch(function(){}); note("Image saved and link copied"); }
    });
  };
}).catch(function () { box.remove(); share.querySelectorAll("[data-act=card],[data-act=save],.ss-share__emb,.ss-share__nav").forEach(function(e){e.remove()}); });
})();
