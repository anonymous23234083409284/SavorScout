/* SavorScout Scouts: loaded on every page (deferred, a few kB).
 *
 * 1. A visit from a scout's link (?ref=handle) counts once the page has been
 *    on screen for a few seconds: a real person opening it, not a link
 *    preview or a prefetch. The ?ref= is then taken out of the address bar,
 *    so the page's own address is what gets copied and shared onward.
 * 2. A campus page shows its verified Campus Food Lead under the title,
 *    with their club or group link.
 * 3. For a signed-in scout, every share button on the site shares their link.
 *
 * The database is Supabase, reached with the public key through functions
 * that only do these things (backend/migrations/004_scouts.sql).
 */
(function () {
var SB = "__SUPABASE_URL__", KEY = "__SUPABASE_KEY__";
var HANDLE = /^[a-z0-9][a-z0-9_]{2,23}$/;

function store(kind) { try { var s = window[kind]; s.setItem("ss_t", "1"); s.removeItem("ss_t"); return s; } catch (e) { return null; } }
var LS = store("localStorage"), SS = store("sessionStorage");
function get(s, k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } }
function set(s, k, v) { try { if (s) { if (v === null) s.removeItem(k); else s.setItem(k, v); } } catch (e) {} }

function rpc(name, args) {
  return fetch(SB + "/rest/v1/rpc/" + name, {
    method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(args || {}),
  }).then(function (r) { if (!r.ok) throw new Error(name + " " + r.status); return r.json(); });
}
function visitor() {
  var v = get(LS, "ss_vid");
  if (!v || !/^[A-Za-z0-9-]{16,64}$/.test(v)) {
    v = window.crypto && crypto.randomUUID ? crypto.randomUUID()
      : "v" + Date.now().toString(16) + Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    set(LS, "ss_vid", v.slice(0, 64));
  }
  return v.slice(0, 64);
}
function scout() {
  try { var s = JSON.parse(get(LS, "ss_scout") || "null"); return s && HANDLE.test(s.h) && s.k ? s : null; } catch (e) { return null; }
}
function setScout(s) { set(LS, "ss_scout", s ? JSON.stringify(s) : null); }
function withRef(url, h) {
  if (!h || /[?&]ref=/.test(url)) return url;
  var at = url.indexOf("#"), hash = at >= 0 ? url.slice(at) : "", base = at >= 0 ? url.slice(0, at) : url;
  return base + (base.indexOf("?") >= 0 ? "&" : "?") + "ref=" + h + hash;
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
/* Only plain web addresses ever become links (the database checks too). */
function webUrl(u, httpsOnly) { u = String(u || ""); return (httpsOnly ? /^https:\/\/[^\s]+$/i : /^https?:\/\/[^\s]+$/i).test(u) ? u : ""; }
window.SSScouts = { rpc: rpc, visitor: visitor, scout: scout, setScout: setScout, withRef: withRef, esc: esc, webUrl: webUrl, HANDLE: HANDLE };

/* 1. Landings */
var m = location.search.match(/[?&]ref=([A-Za-z0-9_]{3,24})(?=&|$)/);
if (m) {
  var ref = m[1].toLowerCase(), me = scout();
  set(SS, "ss_ref", ref);
  if (!get(LS, "ss_ref_first")) set(LS, "ss_ref_first", ref);
  try {
    var clean = location.search.replace(/([?&])ref=[^&]*(&|$)/, function (x, a, b) { return b ? a : ""; }).replace(/[?&]$/, "");
    history.replaceState(history.state, "", location.pathname + clean + location.hash);
  } catch (e) {}
  if (HANDLE.test(ref) && !(me && me.h === ref) && !get(LS, "ss_landed_" + ref)) {
    var shown = 0, last = null, sent = false;
    var tick = function () {
      if (sent) return;
      var now = Date.now();
      if (last !== null) shown += now - last;
      last = document.visibilityState === "visible" ? now : null;
      if (shown >= 4000) {
        sent = true;
        rpc("scout_land", { p_handle: ref, p_visitor: visitor(), p_path: location.pathname.slice(0, 200) })
          .then(function (r) { if (r && r.ok) set(LS, "ss_landed_" + ref, "1"); }).catch(function () {});
      } else setTimeout(tick, 500);
    };
    if (document.visibilityState === "visible") last = Date.now();
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && last === null) last = Date.now(); });
    setTimeout(tick, 500);
  }
}

/* 2. Campus Food Lead on a campus page */
var cm = location.pathname.match(/^\/campus\/([a-z0-9-]{3,})$/);
if (cm) {
  var slug = cm[1], key = "ss_leads_" + slug, cached = null;
  try { cached = JSON.parse(get(SS, key) || "null"); } catch (e) {}
  var show = function (list) {
    if (!list || !list.length) return;
    var h1 = document.querySelector(".ss-hero h1"); if (!h1 || document.querySelector(".ss-lead")) return;
    var after = h1.nextElementSibling && h1.nextElementSibling.classList.contains("ss-sub") ? h1.nextElementSibling : h1;
    var el = document.createElement("div"); el.className = "ss-lead";
    el.innerHTML = list.map(function (l) {
      var who = '<a class="ss-lead__who" href="/scouts/' + esc(l.handle) + '">' + esc(l.name) + ' <span>@' + esc(l.handle) + '</span></a>';
      var clubUrl = webUrl(l.club_url, true);
      var club = clubUrl ? '<a class="ss-lead__club" href="' + esc(clubUrl) + '" rel="nofollow ugc noopener" target="_blank">'
        + esc(l.club_name || "Their group") + ' &rarr;</a>' : "";
      return '<p class="ss-lead__row"><span class="ss-lead__badge">Campus Food Lead</span>' + who + club + '</p>';
    }).join("");
    after.insertAdjacentElement("afterend", el);
  };
  if (cached && Date.now() - cached.t < 600000) show(cached.l);
  else rpc("campus_leads", { p_campus: slug }).then(function (l) { set(SS, key, JSON.stringify({ t: Date.now(), l: l })); show(l); }).catch(function () {});
}

/* 3. A scout's shares carry their link */
var sc = scout();
if (sc) {
  var boxes = document.querySelectorAll(".ss-share[data-url]");
  for (var i = 0; i < boxes.length; i++) {
    var b = boxes[i], u = b.getAttribute("data-url"), nu = withRef(u, sc.h);
    if (nu === u) continue;
    b.setAttribute("data-url", nu);
    var links = b.querySelectorAll("a[href]"), eu = encodeURIComponent(u), enu = encodeURIComponent(nu);
    for (var j = 0; j < links.length; j++) {
      var href = links[j].getAttribute("href");
      if (href.indexOf(eu) >= 0) links[j].setAttribute("href", href.split(eu).join(enu));
    }
    var top = b.querySelector(".ss-share__top");
    if (top) {
      var note = document.createElement("p"); note.className = "ss-share__as";
      note.innerHTML = 'Sharing as <b>@' + esc(sc.h) + '</b>. Every friend who opens it counts toward your <a href="/scouts">Scout perks</a>.';
      top.insertAdjacentElement("afterend", note);
    }
  }
}
})();
