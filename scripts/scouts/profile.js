/* /scouts/<handle>: a verified Campus Food Lead's profile. Needs ref.js. */
(function () {
var S = window.SSScouts, el = document.getElementById("sc-profile");
if (!S || !el) return;
var esc = S.esc, m = location.pathname.match(/^\/scouts\/([A-Za-z0-9_]{3,24})\/?$/);
var h = m ? m[1].toLowerCase() : "";
function fmt(n) { return Number(n || 0).toLocaleString("en-US"); }
function show(html) { el.innerHTML = html; el.classList.add("on"); }
if (!S.HANDLE.test(h)) { show("<p>There's no Scout at this address.</p>"); return; }
S.rpc("scout_public", { p_handle: h }).then(function (p) {
  if (!p || !p.found) { show("<p>There's no Scout called @" + esc(h) + '.</p><p><a class="sc-btn sc-btn--hot" href="/scouts">Become a Food Scout</a></p>'); return; }
  if (!p.verified) {
    show("<p><b>@" + esc(h) + "</b> is a SavorScout Food Scout. Profiles appear here once a Scout becomes a verified Campus Food Lead.</p>"
      + '<p><a class="sc-btn sc-btn--hot" href="/scouts">Become a Food Scout</a></p>');
    return;
  }
  return fetch("/card/d/" + p.campus + ".json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
    var campus = d ? d.n : p.campus, since = "";
    try { since = new Date(p.lead_since).toLocaleDateString("en-US", { month: "long", year: "numeric" }); } catch (e) {}
    document.title = p.name + " (@" + p.handle + "), Campus Food Lead | Savor Scout";
    var h1 = document.querySelector(".ss-hero h1"); if (h1) h1.textContent = p.name;
    show('<p class="sc-prof__badge"><span class="sc-badge sc-badge--t3">Verified Campus Food Lead</span></p>'
      + '<p class="sc-prof__who">@' + esc(p.handle) + ' \u00b7 <a href="/campus/' + esc(p.campus) + '">' + esc(campus) + "</a></p>"
      + '<ul class="sc-prof__stats"><li><b>' + fmt(p.landings) + "</b> friends sent to SavorScout</li>"
      + (p.backlinks ? "<li><b>" + fmt(p.backlinks) + "</b> campus link" + (p.backlinks > 1 ? "s" : "") + " verified</li>" : "")
      + (since ? "<li>Campus Food Lead since <b>" + esc(since) + "</b></li>" : "") + "</ul>"
      + (S.webUrl(p.club_url, true) ? '<p><a class="sc-btn sc-btn--hot" href="' + esc(p.club_url) + '" rel="nofollow ugc noopener" target="_blank">' + esc(p.club_name || "Their group") + " &rarr;</a></p>" : "")
      + '<p class="sc-fine">Campus Food Leads share what there is to eat around their campus. <a href="/scouts">Be one for yours</a>.</p>');
  });
}).catch(function () { show("<p>We couldn't load this profile right now. Refresh to try again.</p>"); });
})();
