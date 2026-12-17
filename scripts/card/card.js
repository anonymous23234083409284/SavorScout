/* SavorScout campus card: drawn in the browser from /card/d/<slug>.json. */
(function () {
var story = SSCardDraw.story, wide = SSCardDraw.wide, rr = SSCardDraw.rr;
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
      var text = d.a + ": " + d.h.toLocaleString("en-US") + " places to eat within a 10-minute walk. " + url;
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], text: text }).catch(function(){});
      } else {
        save(b, slug);
        if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function(){});
        note("Image saved and link copied");
      }
    });
  };
}).catch(function () { box.remove(); var x = share.querySelectorAll("[data-act=card],[data-act=save],.ss-share__emb"); x.forEach(function(e){e.remove()}); });
})();
