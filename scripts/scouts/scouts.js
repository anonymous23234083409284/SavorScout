/* The /scouts page: sign up, then the scout's own dashboard.
 * Needs ref.js (window.SSScouts) and card.js (window.SSCard), both loaded first. */
(function () {
var S = window.SSScouts, app = document.getElementById("sc-app");
if (!S || !app) return;
var esc = S.esc, ORIGIN = location.origin.indexOf("savorscout") >= 0 ? "https://savorscout.net" : location.origin;
var form = document.getElementById("sc-form"), dash = document.getElementById("sc-dash"), err = document.getElementById("sc-err");
var btn = form.querySelector("button[type=submit]");
var nameIn = form.elements.name, handleIn = form.elements.handle, campusIn = form.elements.campus;
var preview = document.getElementById("sc-preview");
var BY_NAME = {}, BY_SLUG = {}, handleTouched = false;
var ME = null, CARD = null, MSGS = [], pick = 0, slide = 0, lastLoad = 0;

var MSG = {
  handle: "Handles are 3 to 24 letters, numbers or underscores, starting with a letter or number.",
  handle_reserved: "That handle is reserved. Try another one.",
  handle_taken: "That handle is taken. Try another one.",
  email_taken: "That email already has a Scout link. Open your private link on the device you signed up on, or use another email.",
  name: "Add your name (no links).", email: "That email doesn't look right.",
  campus: "Pick your school from the list as you type.",
  club_name: "Keep the club name under 60 characters.", club_url: "That club link doesn't look right. Paste the full address, like discord.gg/yourgroup.",
  slow_down: "Too many sign-ups from this network today. Try again tomorrow.",
};
var KIND = { student: "Student deal", bogo: "2 for 1", free: "Freebie", off: "Discount", special: "Special" };

function fmt(n) { return Number(n || 0).toLocaleString("en-US"); }
function day(t) { try { return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }); } catch (e) { return ""; } }
function fail(m) { err.textContent = m; err.hidden = false; }
function copy(text, el) {
  var done = function () { if (el) { var o = el.textContent; el.textContent = "Copied"; setTimeout(function () { el.textContent = o; }, 1600); } };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt("Copy this", text); });
  else prompt("Copy this", text);
}

/* ---------- sign-up form ---------- */
function suggest(n) {
  var h = n.toLowerCase();
  try { h = h.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
  h = h.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  return h.length >= 3 ? h : h ? (h + "_eats").slice(0, 24) : "";
}
function slugOf(v) { return BY_NAME[(v || "").trim().toLowerCase()] || ""; }
function updatePreview() {
  var slug = slugOf(campusIn.value), h = (handleIn.value || "").trim().toLowerCase();
  preview.innerHTML = "savorscout.net/campus/<b>" + esc(slug || "your-campus") + "</b>?ref=<b>" + esc(h || "you") + "</b>";
}
nameIn.addEventListener("input", function () { if (!handleTouched) { handleIn.value = suggest(nameIn.value); updatePreview(); } });
handleIn.addEventListener("input", function () { handleTouched = true; handleIn.value = handleIn.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24); updatePreview(); });
campusIn.addEventListener("input", updatePreview);
campusIn.addEventListener("change", updatePreview);
form.addEventListener("input", function () { err.hidden = true; });

var campusesReady = fetch("/embed/index.json").then(function (r) { return r.json(); }).then(function (rows) {
  var html = [];
  rows.forEach(function (r) {
    if (r[0] !== "campus") return;
    BY_NAME[r[2].toLowerCase()] = r[1]; BY_SLUG[r[1]] = { n: r[2], city: r[3] };
    html.push('<option value="' + esc(r[2]) + '">' + esc(r[3]) + "</option>");
  });
  document.getElementById("sc-campuses").innerHTML = html.join("");
  var cm = location.hash.match(/[#&]campus=([a-z0-9-]{3,})/);
  if (cm && BY_SLUG[cm[1]] && !campusIn.value) { campusIn.value = BY_SLUG[cm[1]].n; updatePreview(); }
}).catch(function () {});

form.addEventListener("submit", function (e) {
  e.preventDefault(); err.hidden = true;
  var slug = slugOf(campusIn.value), h = (handleIn.value || "").trim().toLowerCase();
  if (!nameIn.value.trim()) return fail(MSG.name);
  if (!S.HANDLE.test(h)) return fail(MSG.handle);
  if (!slug) return fail(MSG.campus);
  btn.disabled = true; btn.textContent = "Making your link\u2026";
  var ref = null; try { ref = sessionStorage.getItem("ss_ref") || localStorage.getItem("ss_ref_first"); } catch (x) {}
  S.rpc("scout_signup", {
    p_handle: h, p_name: nameIn.value, p_email: form.elements.email.value, p_campus: slug,
    p_club_name: form.elements.club_name.value || null, p_club_url: form.elements.club_url.value || null,
    p_visitor: S.visitor(), p_ref: ref,
  }).then(function (r) {
    if (!r || r.error) return fail(MSG[r && r.error] || "Something went wrong. Try again.");
    S.setScout({ h: r.handle, k: r.key, c: r.campus });
    if (window.gtag) try { gtag("event", "scout_signup", { campus: r.campus }); } catch (x) {}
    showDash(true);
    app.scrollIntoView({ behavior: "smooth", block: "start" });
  }).catch(function () { fail("We couldn't reach the Scouts server. Check your connection and try again."); })
    .then(function () { btn.disabled = false; btn.textContent = "Get my link"; });
});

/* ---------- dashboard ---------- */
function messages(d, name, link) {
  var out = [];
  if (d && d.facts && d.facts[0]) out.push("Fun fact about " + name + ": " + d.facts[0].t + " Places to eat near campus, mapped: " + link);
  if (d && d.h) out.push(fmt(d.h) + " places to eat within a 10-minute walk of " + name + ". Here's the list: " + link);
  if (d && d.tv && d.tv[0]) out.push("Scout Fact #" + d.tv[0][0] + ": " + d.tv[0][1] + " Also, the places to eat near " + name + ": " + link);
  out.push("Deciding where to eat? The places near " + name + ", on one page: " + link);
  return out.slice(0, 3);
}
function bar(n, goal, label, done) {
  var pc = Math.min(100, Math.round((100 * n) / goal));
  return '<div class="sc-bar' + (done ? " sc-bar--done" : "") + '"><div class="sc-bar__top"><span>' + label + "</span><b>" + (done ? "Unlocked" : fmt(Math.min(n, goal)) + " / " + goal) + "</b></div>"
    + '<div class="sc-bar__track"><i style="width:' + pc + '%"></i></div></div>';
}
function render(fresh) {
  var me = ME, d = CARD, link = ORIGIN + "/campus/" + me.campus + "?ref=" + me.handle;
  var campusName = d ? d.a || d.n : (BY_SLUG[me.campus] || {}).n || me.campus;
  MSGS = messages(d, campusName, link);
  var tierName = me.tier === 3 ? "Campus Food Lead" : "Food Scout";
  var priv = ORIGIN + "/scouts#h=" + me.handle + "&k=" + S.scout().k;
  var h = [];
  h.push('<div class="sc-dash__head"><span class="sc-badge sc-badge--t' + me.tier + '">' + tierName + (me.tier === 2 ? " \u00b7 Tier 2" : "") + "</span>"
    + '<p class="sc-dash__h">' + (fresh ? "You're in, " : "Welcome back, ") + "@" + esc(me.handle) + "</p>"
    + '<p class="sc-dash__s">' + esc(campusName) + (me.campus_scouts > 1 ? " \u00b7 " + fmt(me.campus_scouts) + " Scouts on this campus" : " \u00b7 the first Scout on this campus") + "</p></div>");
  h.push('<div class="sc-box"><p class="sc-box__h">Your link</p><div class="sc-link"><input readonly value="' + esc(link) + '" aria-label="Your Scout link">'
    + '<button type="button" class="sc-btn" data-act="copy-link">Copy</button></div>'
    + '<p class="sc-fine">A share counts once someone opens your link and stays a few seconds. Opening it yourself doesn\'t count.</p></div>');
  h.push('<div class="sc-box"><p class="sc-box__h">Send it to a group chat</p><div class="sc-msgs" role="radiogroup" aria-label="Pick a message">'
    + MSGS.map(function (m, k) { return '<button type="button" role="radio" class="sc-msg" data-msg="' + k + '" aria-checked="' + (k === pick) + '">' + esc(m) + "</button>"; }).join("")
    + '</div><div class="sc-actions"><button type="button" class="sc-btn sc-btn--hot" data-act="share">Share</button>'
    + '<a class="sc-btn" data-act="sms" href="#">Text</a><a class="sc-btn" data-act="wa" href="#" target="_blank" rel="noopener">WhatsApp</a>'
    + '<button type="button" class="sc-btn" data-act="copy-msg">Copy message</button></div></div>');
  h.push('<div class="sc-box sc-cardbox"><canvas class="sc-story" width="1080" height="1920" aria-label="Your campus card"></canvas><div>'
    + '<p class="sc-box__h">' + (me.tier >= 2 ? "Your Scout card" : "Your campus card") + "</p>"
    + '<p class="sc-fine">' + (me.tier >= 2 ? "Your handle is on it. Post it to your story and add your link as a link sticker." : "Post it to your story and add your link as a link sticker. At 5 shares it becomes your own Scout card, with your handle on it.") + "</p>"
    + '<div class="sc-actions">' + (d && d.facts && d.facts.length > 1 ? '<button type="button" class="sc-btn" data-act="next-card">Next fact</button>' : "")
    + '<button type="button" class="sc-btn sc-btn--hot" data-act="share-card">Share image</button><button type="button" class="sc-btn" data-act="save-card">Save image</button></div></div></div>');
  h.push('<div class="sc-box"><p class="sc-box__h">Verified shares: <b class="sc-big">' + fmt(me.landings) + "</b>"
    + (me.week ? ' <span class="sc-fine">' + fmt(me.week) + " this week</span>" : "") + "</p>"
    + bar(me.landings, 5, "Tier 2: deals feed + your Scout card", me.tier >= 2)
    + bar(me.landings, 25, "Tier 3: Campus Food Lead (or one campus link, below)", me.tier >= 3)
    + (me.recruits ? '<p class="sc-fine">Scouts who joined from your link: ' + fmt(me.recruits) + "</p>" : "") + "</div>");
  h.push('<div class="sc-box" id="sc-deals"><p class="sc-box__h">Deals near campus</p><p class="sc-fine">Loading\u2026</p></div>');
  if (me.tier === 3) {
    h.push('<div class="sc-box sc-lead"><p class="sc-box__h">Campus Food Lead</p>' + (me.approved
      ? '<p>You\'re verified. Your name and your club link are on the <a href="/campus/' + esc(me.campus) + '">' + esc(campusName) + ' page</a>, and your profile is <a href="/scouts/' + esc(me.handle) + '">savorscout.net/scouts/' + esc(me.handle) + "</a>. You see new deals two days before everyone else.</p>"
      : "<p>You made it. We look over every new Campus Food Lead by hand, usually within a few days. Once you're verified, your name and club link go on your campus page and you get your own profile page. You already see new deals two days before everyone else.</p>") + "</div>");
  }
  h.push('<div class="sc-box"><p class="sc-box__h">Got a campus link?</p><p class="sc-fine">If a campus paper, newsletter or club website links to SavorScout, paste that page\'s address. We check it within a day, and one verified link makes you a Campus Food Lead.</p>'
    + '<form class="sc-inline" data-form="backlink"><input name="url" type="url" inputmode="url" placeholder="https://yourpaper.com/food-guide" aria-label="Page that links to SavorScout" required>'
    + '<button class="sc-btn" type="submit">Submit</button></form><p class="sc-note" data-note="backlink" role="status"></p>'
    + (me.backlinks && me.backlinks.length ? '<ul class="sc-links">' + me.backlinks.map(function (b) {
      return "<li><span class=\"sc-chip sc-chip--" + b.status + '">' + (b.status === "verified" ? "Verified" : b.status === "failed" ? "Not verified" : "Checking") + "</span> " + esc(b.url)
        + (b.note && b.status !== "verified" ? '<span class="sc-links__why">' + esc(b.note) + "</span>" : "") + "</li>";
    }).join("") + "</ul>" : "") + "</div>");
  h.push('<details class="sc-box sc-more"><summary>Your club or group link</summary><p class="sc-fine">Campus Food Leads get it featured on their campus page. Changing it later sends it back for a quick look.</p>'
    + '<form class="sc-inline sc-inline--2" data-form="club"><input name="club_name" maxlength="60" placeholder="Club name" value="' + esc(me.club_name || "") + '" aria-label="Club name">'
    + '<input name="club_url" placeholder="discord.gg/yourgroup" value="' + esc(me.club_url || "") + '" aria-label="Club link"><button class="sc-btn" type="submit">Save</button></form>'
    + '<p class="sc-note" data-note="club" role="status"></p></details>');
  h.push('<details class="sc-box sc-more"><summary>Your private link and account</summary><p class="sc-fine">Open this on another phone or laptop to get back here. Anyone with it can see your dashboard, so keep it to yourself.</p>'
    + '<div class="sc-link"><input readonly value="' + esc(priv) + '" aria-label="Private dashboard link"><button type="button" class="sc-btn" data-act="copy-priv">Copy</button></div>'
    + '<p><button type="button" class="sc-linkbtn" data-act="signout">Forget me on this device</button> \u00b7 '
    + '<button type="button" class="sc-linkbtn" data-act="delete">Delete my Scout account</button></p></details>');
  dash.innerHTML = h.join("");
  dash.querySelector('[data-act="copy-priv"]').dataset.v = priv;
  syncMsg(); drawCard(); loadDeals();
}
function syncMsg() {
  var m = MSGS[pick] || "", e = encodeURIComponent(m);
  dash.querySelectorAll("[data-msg]").forEach(function (b) { b.setAttribute("aria-checked", String(+b.dataset.msg === pick)); });
  var sms = dash.querySelector('[data-act="sms"]'), wa = dash.querySelector('[data-act="wa"]');
  if (sms) sms.href = "sms:?&body=" + e;
  if (wa) wa.href = "https://wa.me/?text=" + e;
}
function cardOpts() { return ME.tier >= 2 ? { by: ME.handle, title: ME.tier === 3 ? "CAMPUS FOOD LEAD" : "FOOD SCOUT" } : null; }
function drawCard() {
  var cv = dash.querySelector(".sc-story");
  if (!cv) return;
  if (!CARD || !window.SSCard) { cv.closest(".sc-cardbox").remove(); return; }
  SSCard.drawStory(cv, CARD, slide, cardOpts());
}
function cardBlob() { return SSCard.storyBlob(CARD, slide, cardOpts()); }
function loadDeals() {
  var el = document.getElementById("sc-deals"), sc = S.scout();
  if (!el || !sc) return;
  if (ME.tier < 2) {
    S.rpc("deals_teaser", { p_campus: ME.campus }).then(function (t) {
      var k = t.kinds || {}, parts = [];
      Object.keys(KIND).forEach(function (x) { if (k[x]) parts.push(fmt(k[x]) + " " + KIND[x].toLowerCase() + (k[x] > 1 && x !== "bogo" ? "s" : "")); });
      el.innerHTML = '<p class="sc-box__h">Deals near campus <span class="sc-lock">Unlocks at 5 shares</span></p>' + (t.count
        ? "<p>This week we found <b>" + fmt(t.count) + " deal" + (t.count > 1 ? "s" : "") + "</b> on the websites of places near your campus" + (parts.length ? ": " + esc(parts.join(", ")) : "") + ". They unlock when 5 friends open your link.</p>"
        : "<p>Every week we check the website of every place to eat near your campus for student discounts, 2-for-1s, freebies and specials. Your deals feed unlocks when 5 friends open your link.</p>");
    }).catch(function () { el.innerHTML = '<p class="sc-box__h">Deals near campus</p><p class="sc-fine">Unlocks when 5 friends open your link.</p>'; });
    return;
  }
  S.rpc("scout_deals", { p_handle: sc.h, p_key: sc.k }).then(function (r) {
    var list = (r && r.deals) || [];
    el.innerHTML = '<p class="sc-box__h">Deals near campus</p>' + (list.length ? '<ul class="sc-deals">' + list.map(function (x) {
      return '<li><div class="sc-deal__top"><span class="sc-chip sc-chip--' + esc(x.kind) + '">' + esc(KIND[x.kind] || "Deal") + "</span>"
        + (x.new ? '<span class="sc-chip sc-chip--new">New</span>' : "") + "<b>" + esc(x.place || "") + "</b></div>"
        + "<q>" + esc(x.text) + "</q>"
        + '<p class="sc-fine">From their website, checked ' + esc(day(x.checked))
        + (S.webUrl(x.url) ? ' \u00b7 <a href="' + esc(x.url) + '" rel="nofollow noopener" target="_blank">see it there</a>' : "") + "</p></li>";
    }).join("") + "</ul>" : "<p>No deals posted on the websites near your campus this week. We check every week, so look again soon.</p>")
      + '<p class="sc-fine">These are the restaurants\' own words, from their own websites. Deals change, so check with the place before you go.</p>';
  }).catch(function () { el.innerHTML = '<p class="sc-box__h">Deals near campus</p><p class="sc-fine">Couldn\'t load deals right now.</p>'; });
}
function showDash(fresh) {
  var sc = S.scout();
  if (!sc) { form.hidden = false; dash.hidden = true; app.classList.remove("sc-app--in"); return; }
  form.hidden = true; dash.hidden = false; app.classList.add("sc-app--in");
  if (!ME) dash.innerHTML = '<p class="sc-fine">Loading your dashboard\u2026</p>';
  lastLoad = Date.now();
  S.rpc("scout_me", { p_handle: sc.h, p_key: sc.k, p_visitor: S.visitor() }).then(function (me) {
    if (!me || me.error) {
      if (me && me.error === "auth") { S.setScout(null); ME = null; showDash(); fail("That private link doesn't work anymore. Sign up again below."); }
      else dash.innerHTML = '<p class="sc-fine">We couldn\'t load your dashboard. Refresh to try again.</p>';
      return;
    }
    if (sc.c !== me.campus) S.setScout({ h: sc.h, k: sc.k, c: me.campus });
    ME = me;
    var cardReady = window.SSCard ? Promise.all([SSCard.load(me.campus).catch(function () { return null; }), SSCard.fontReady()]) : Promise.resolve([null]);
    return cardReady.then(function (r) { CARD = r[0]; render(fresh); });
  }).catch(function () { dash.innerHTML = '<p class="sc-fine">We couldn\'t reach the Scouts server. Refresh to try again.</p>'; });
}

dash.addEventListener("click", function (e) {
  var t = e.target.closest("[data-act],[data-msg]");
  if (!t) return;
  if (t.dataset.msg) { pick = +t.dataset.msg; syncMsg(); return; }
  var act = t.dataset.act, msg = MSGS[pick] || "";
  if (act === "copy-link") copy(dash.querySelector(".sc-link input").value, t);
  else if (act === "copy-msg") copy(msg, t);
  else if (act === "copy-priv") copy(t.dataset.v, t);
  else if (act === "share") { e.preventDefault(); if (navigator.share) navigator.share({ text: msg }).catch(function () {}); else copy(msg, t); }
  else if (act === "next-card") { slide = (slide + 1) % Math.max(1, (CARD.facts || []).length); drawCard(); }
  else if (act === "save-card") cardBlob().then(function (b) { SSCard.save(b, ME.campus); });
  else if (act === "share-card") cardBlob().then(function (b) {
    var f = new File([b], ME.campus.slice(0, 60) + "-food-card.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], text: msg }).catch(function () {});
    else { SSCard.save(b, ME.campus); copy(dash.querySelector(".sc-link input").value, null); }
  });
  else if (act === "delete") {
    if (!confirm("Delete your Scout account? Your link stops counting, and your shares and links are erased. This can't be undone.")) return;
    var sc = S.scout();
    S.rpc("scout_delete", { p_handle: sc.h, p_key: sc.k }).then(function (r) {
      if (r && r.ok) { S.setScout(null); location.hash = ""; location.reload(); } else alert("That didn't work. Try again.");
    }).catch(function () { alert("We couldn't reach the server. Try again."); });
  }
  else if (act === "signout") { if (confirm("Forget your Scout account on this device? You can get back in with your private link.")) { S.setScout(null); location.hash = ""; location.reload(); } }
});
dash.addEventListener("submit", function (e) {
  var f = e.target, kind = f.dataset.form, sc = S.scout();
  if (!kind || !sc) return;
  e.preventDefault();
  var note = dash.querySelector('[data-note="' + kind + '"]'), b = f.querySelector("button");
  b.disabled = true;
  var call = kind === "backlink"
    ? S.rpc("scout_add_backlink", { p_handle: sc.h, p_key: sc.k, p_url: f.elements.url.value })
    : S.rpc("scout_update", { p_handle: sc.h, p_key: sc.k, p_club_name: f.elements.club_name.value || null, p_club_url: f.elements.club_url.value || null });
  call.then(function (r) {
    if (!r || r.error) {
      note.textContent = r && r.error === "url" ? "That address won't work: paste the page itself (not a social media post)."
        : r && r.error === "too_many" ? "You have 5 links waiting to be checked. Give us a day."
        : MSG[r && r.error] || "That didn't work. Try again.";
      return;
    }
    if (kind === "backlink") { note.textContent = "Got it. We'll check it within a day."; f.reset(); setTimeout(function () { showDash(); }, 900); }
    else note.textContent = ME.tier === 3 && !r.approved && ME.approved ? "Saved. Your new link shows on your campus page after a quick look." : "Saved.";
  }).catch(function () { note.textContent = "We couldn't reach the server. Try again."; })
    .then(function () { b.disabled = false; });
});
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible" && ME && Date.now() - lastLoad > 30000) showDash();
});

/* A private dashboard link: #h=handle&k=key */
var pm = location.hash.match(/[#&]h=([a-z0-9_]{3,24})&k=([a-f0-9]{32,128})/);
if (pm) {
  S.setScout({ h: pm[1], k: pm[2], c: null });
  try { history.replaceState(null, "", location.pathname); } catch (e) {}
}
updatePreview();
if (S.scout()) campusesReady.then(function () { showDash(false); });
})();
