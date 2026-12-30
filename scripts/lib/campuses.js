/* The filtered campus list, shared by every generator that needs it.
 *
 * The exclusion rule lives here rather than in make-campus-pages.js because two
 * generators now depend on knowing which campuses exist: the campus pages
 * themselves, and the city state-hubs, which link across to /campus/<state>.
 * When the rule lived in one script the other could not see it, and the two
 * disagreed about whether a state had any campuses — which is how /campus/pr
 * came to link to /eat/pr, a page that does not exist because Puerto Rico has
 * campuses in IPEDS and no cities in our 1,000-city dataset.
 */
const fs = require("fs");
const path = require("path");

/* Institutions with no single campus to eat near.
 *
 * IPEDS lists online divisions and multi-campus districts as institutions in
 * their own right, with a mailing address attached. That address is an
 * administrative office, so "where to eat near Penn State World Campus" would
 * be a page about the food near a building nobody studies in — and "near Austin
 * Community College District" points at a headquarters rather than at any of
 * the campuses students actually attend. Both are pages that would be wrong
 * rather than merely thin, which is worse. Excluded by name because IPEDS has
 * no flag that separates them. */
const NO_CAMPUS = /digital immersion|\bonline\b|global campus|world campus|\bdistrict\b|system office|\bvirtual\b/i;

/* IPEDS aliases, plus the handful of abbreviations people search by that IPEDS
   leaves blank — see data/campus-aliases.js. Merged here so every generator
   sees the same list. `a` is the one short name a page uses in running text:
   a genuine abbreviation when there is one ("FAU"), otherwise the first
   alias, otherwise nothing and the page uses the full name. */
const EXTRA = require("../data/campus-aliases");

/* How students actually search for a school, where that is not an all-caps
   abbreviation the rule below can find: "WashU", "Cal State LA", "Idaho State
   (ISU)". `short` replaces `a` in running text; `title` is how the school is
   named after "Restaurants Near" in a page title. */
const SEARCH_NAMES = require("../data/campus-search-names");

/* What people call the rest: "UNC", "Pitt", "Fresno State". */
const EVERYDAY = require("../data/campus-everyday-names");

/* Where a page measures from, where IPEDS has an office rather than a campus. */
const LOCATIONS = require("../data/campus-locations.json");

/* The survey's names as people write them, and the schools that have a new one. */
const { asWritten, RENAMED } = require("./campus-names");

/* Three files, one list. campuses.json is the original 637 four-year schools
   (IPEDS 2022); campuses-more.json is the second batch, community colleges
   included, written by fetch-campuses-more.js from IPEDS 2024; campuses-third.json
   is the four-year schools of 1,000-4,999 with at least 500 undergraduates and
   food around them to list, from fetch-campuses-third.py. A record with no
   `lv` is a four-year institution, which every original one is. */
const read = (f) => {
  const p = path.join(__dirname, "..", "data", f);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
};
/* IPEDS runs some schools' other names together in one field ("Regis/Regis College/RU/Jesuit/…"). Apart, they are aliases;
   together, they are nothing to call a school in a sentence. */
const apart = (s) => (/\/.*\/|;|\||\s{2,}/.test(s) || (s.match(/,/g) || []).length > 2 ? s.split(/\s*(?:[/;|,]|\s{2,})\s*/) : [s]).map((t) => t.replace(/^formerly\s+/i, "").trim()).filter((t) => t.length > 1);
/* Of a run-together list, only what is plainly this school: its initials, or a word of its own name ("Jesuit" is not). */
const firsts = (n) => n.split(/[^A-Za-z]+/).filter((w) => w && !/^(of|the|and|at|in|for)$/i.test(w)).map((w) => w[0].toUpperCase()).join("");
const within = (t, n) => { let i = 0; for (const ch of n) if (ch === t[i]) i++; return i === t.length; };
const plainly = (n) => (t, i, l) => l.length === 1 || (/^[A-Z][A-Z&. -]{1,6}$/.test(t) && within(t.replace(/[^A-Z]/g, ""), firsts(n))) || n.split(/[^A-Za-z]+/).some((w) => w.length > 3 && !/^(University|College|Community|Technical|State|Institute|School)$/.test(w) && t.includes(w));
const KIND = /\b(University|College|Institute|School|Seminary|Academy|Conservatory)\b/g;
const STATE = /^(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New (Hampshire|Jersey|Mexico|York)|(North|South) (Carolina|Dakota)|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)$/;
/* Short enough for a sentence, and not a former name ("Asbury College"), a state or the town. "DSC, Dalton State" is two. */
const callable = (t, c) => {
  const s = t && /^[^,]+,[^,]+$/.test(t) ? t.split(",").map((v) => v.trim()).sort((a, b) => b.length - a.length)[0] : t;
  return s && s.length <= 24 && s.length < c.n.length && !/[/;|,]|\s{2,}|^formerly/i.test(s) && !STATE.test(s) && s !== c.c && !(s.match(KIND) || []).some((w) => !c.n.includes(w)) ? s : "";
};
/* What people call it today, where the survey's alias is an old name, a misspelling, a mascot or somebody else's
   initials. Empty: the full name. */
const CALLED = {
  "lone-star-college-system": "Lone Star", "college-of-our-lady-of-the-elms": "Elms College",
  "aquinas-college": "Aquinas", "arcadia-university": "Arcadia", "asbury-university": "Asbury", "bristol-community-college": "Bristol CC",
  "chipola-college": "Chipola", "columbia-university-in-the-city-of-new-york": "Columbia", "culver-stockton-college": "Culver-Stockton",
  "cuny-brooklyn-college": "Brooklyn College", "cuny-laguardia-community-college": "LaGuardia CC", "cuny-queens-college": "Queens College",
  "cuny-york-college": "York College", "eastern-kentucky-university": "EKU", "edison-state-community-college": "Edison State",
  "emporia-state-university": "Emporia State", "essex-county-college": "", "fairmont-state-university": "Fairmont State",
  "george-mason-university": "George Mason", "heidelberg-university": "Heidelberg", "indiana-university-southeast": "IU Southeast",
  "kentucky-state-university": "Kentucky State", "king-s-college": "King's", "linfield-university": "Linfield", "luther-college": "Luther",
  "mcmurry-university": "McMurry", "minnesota-state-university-moorhead": "MSU Moorhead", "mount-mercy-university": "Mount Mercy",
  "nelson-university": "", "north-carolina-state-university-at-raleigh": "NC State", "nevada-state-college": "Nevada State", "north-seattle-college": "", "northeast-community-college": "",
  "northwest-missouri-state-university": "Northwest Missouri", "pennsylvania-western-university": "PennWest", "pitzer-college": "Pitzer",
  "purdue-university-fort-wayne": "Purdue Fort Wayne", "purdue-university-main-campus": "Purdue",
  "queens-university-of-charlotte": "Queens University", "rio-hondo-college": "Rio Hondo",
  "rowan-college-of-south-jersey-gloucester-campus": "RCSJ Gloucester", "san-joaquin-delta-college": "Delta College",
  "shippensburg-university-of-pennsylvania": "", "south-seattle-college": "", "southeastern-louisiana-university": "Southeastern Louisiana",
  "southwest-tennessee-community-college": "Southwest Tennessee", "suny-at-albany": "UAlbany", "susquehanna-university": "Susquehanna",
  "swarthmore-college": "", "texas-a-and-m-university-college-station": "Texas A&M", "texas-state-university": "Texas State", "troy-university": "",
  "tulane-university-of-louisiana": "Tulane", "university-of-california-san-diego": "UC San Diego", "university-of-central-missouri": "UCM",
  "university-of-colorado-boulder": "CU Boulder", "university-of-hartford": "UHart", "university-of-illinois-urbana-champaign": "UIUC",
  "university-of-jamestown": "", "university-of-mary-washington": "Mary Washington", "university-of-notre-dame": "Notre Dame",
  "university-of-the-cumberlands": "", "university-of-tulsa": "", "university-of-utah": "U of U", "utah-tech-university": "Utah Tech",
  "walla-walla-university": "", "western-carolina-university": "Western Carolina", "western-colorado-university": "Western Colorado",
  "western-connecticut-state-university": "WCSU", "whitworth-university": "Whitworth", "young-harris-college": "Young Harris",
};
/* Last, the name itself. `ipeds` keeps the survey's, for what reads it. A school's former name joins its other names; the
   survey's own way of writing one ("Ohio State University-Main Campus") does not, being nobody's name for it. */
const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
function named(r) {
  const was = r.ipeds || r.n, now = RENAMED[was];
  if (now) return { ...r, n: now.n, ipeds: was, al: [...new Set([now.was || was, ...(now.as || []), ...r.al])].filter((t) => t !== now.n && t !== now.a && !(now.not || []).includes(t)), a: now.a || "", t: now.t || "" };
  if (r.ipeds) return r;
  const n = asWritten(was);
  return n === was ? r : { ...r, n, ipeds: was, al: r.al.filter((t) => t !== n), a: letters(r.a) === letters(n) ? "" : r.a };
}
/* The other names fit to print (`aka`). The survey's field also holds mascots, misspellings kept for searching, departments, notes
   to itself ("(old name:…)") and names cut short ("University of"). Those stay in `al`, which only the map builder's search reads. */
const MASCOT = /\b(rattlers|panthers|jimmies|dolphins|norse|irish|aces|griffins|jayhawks|marlins|noles|seminoles|spartans|texans|cardinals|buffs|buffalo(e)?s|mean gre(en|an)|big green|big red|hilltoppers)\b/i;
/* Shortened by hand for a form ("Fla. State", "Univ of CO"), or the survey's own way of writing a branch. */
const CLIPPED = /\b(?:Fla?|FL|Univ|Inc|Jr|MI|AZ|CO|KS|PA|RI|R\.I|TN|Mich|Tenn|Coll|Colo|Okla|Pk)\b|\bDistrict$|^Pennsylvania State University-|-[A-Z][\w ]* Campus$/;
const UNSAID = /^(?:College of (?:Arts and Sciences|Business and Management|Education|Psychology and Counseling)|Pacific Christian of Ministry.*|Wentworth (?:School of .*|ABET|NAAB|Fenway|Boston)|Otis\/Parsons|Eastern EKU|ESU E-State|Gri|Fullerton|Orange County|California|O Trip(?:le C)?|L Triple C\.?|Mount|Uni of LA-Monroe|Troc|Linfeld Un|PTZ|PZ|University Park\/Houston North|The David Ranken|Community Based Education and Development|Central Wyoming Community College|Ilinios|University of Illinoi|(?:Hiedelburg|Heidleburg) .*|Spring Arber|Regis Nursing|Regis in Colorado|State|The State University|SUNY|University of Naperville|Naperville University|McM .*|U Michigan Ann Arbor|U\. (?:of )?Pacific|(?:University of )?Nebraska - Kearney|Mount Mary College MMU MMC|Southeast Community College SCC|CHC--.*|Southern Nevada Educational Services.*|St Louis Community|University of St\. Mary, University of St Mary|St\. Edward's University, St\. Edward's|.*--.*|Carroll Montana|Pennsylvania University|Wharton.*|Incarnate|William College)$/;
/* Another school's name by now: Pacific University is in Oregon, North Central University in Minneapolis, K-State in Kansas. */
const ANOTHERS = { "university-of-the-pacific": ["Pacific University"], "north-central-college": ["North Central University"], "kentucky-state-university": ["K-State"] };
const KINDS = ["university", "college", "institute", "community", "technical", "school"], RIGHT = /^U(?:Arizona|THealth)$/, HAS_KIND = /\b(?:University|College|Institute|School|Seminary)\b/;
const wordsOf = (s) => s.normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
function off(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const now = [i]; for (let j = 1; j <= b.length; j++) now[j] = Math.min(row[j] + 1, now[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = now; }
  return row[b.length];
}
/* A word that is nearly, not quite, one of the school's own: "Susquehana", "Unviversity". */
const misspelt = (t, n) => { const own = [...new Set([...wordsOf(n), ...KINDS])]; return !RIGHT.test(t) && wordsOf(t).some((w) => w.length > 5 && !own.includes(w) && own.some((o) => o.length > 5 && Math.abs(o.length - w.length) < 3 && !o.startsWith(w) && !w.startsWith(o) && off(w, o) <= 2)); };
const plain = (s) => wordsOf(s).filter((w) => !/^(the|of|at|campus|and)$/.test(w)).map((w) => (w === "st" ? "saint" : w)).join("");
/* Two names in one: "Kapiolani CC / KapCC", "HSU, Hardin-Simmons", "MSU Moorhead or MSUM", "YHC Young Harris". */
const parts = (t) => (/\s\/\s|^St\. Bona\/|^The Mount\//.test(t) ? t.split(/\s*\/\s*/) : / or [A-Z]{3}/.test(t) ? t.split(" or ") : /^(?:UCSD|YHC) /.test(t) ? [t.split(" ")[0], t.slice(t.indexOf(" ") + 1)]
  : /,/.test(t) && !/, D\.C/.test(t) && (/,.*,/.test(t) || t.split(/\s*,\s*/).some((v) => /^[A-Z&-]{2,6}$/.test(v))) ? t.split(/\s*,\s*/) : [t]);
function said(c) {
  const l = [...new Set((c.al || []).flatMap(parts))].filter((t) => t.length > 1 && !/[():]/.test(t.replace(/\(MN\)$/, "")) && !/\b(?:of|the|at|and|in|for)$/i.test(t)
    && t !== c.c && !STATE.test(t) && !MASCOT.test(t) && !CLIPPED.test(t) && !UNSAID.test(t) && !(ANOTHERS[c.s] || []).includes(t) && !misspelt(t, c.n)
    /* "Bates" says nothing about Bates College, nor "St Mary's College" about Saint Mary's. */
    && plain(t) !== plain(c.n) && (HAS_KIND.test(t) || !plain(c.n).startsWith(plain(t))));
  /* Of "St. Cloud State University" and "St. Cloud State", one. */
  return l.filter((t) => !l.some((o) => o !== t && (o.startsWith(`${t} `) ? HAS_KIND.test(o) && !HAS_KIND.test(t) : t.startsWith(`${o} `) && HAS_KIND.test(o))));
}
const CAMPUSES = [...read("campuses.json"), ...read("campuses-more.json"), ...read("campuses-third.json")]
.filter((c) => !NO_CAMPUS.test(c.n)).map((c) => (LOCATIONS[c.s] ? { ...c, ...LOCATIONS[c.s] } : c)).map((c) => {
  const as = [...new Set([...(c.al || []), ...(EXTRA[c.s] || [])])], al = [...new Set(as.flatMap((s) => apart(s).filter(plainly(c.n))))].filter((t) => t !== c.n);
  const abbr = as.find((s) => /^[A-Z&]{2,6}$/.test(s));
  const sn = SEARCH_NAMES[c.s];
  /* A settled search name wins outright. With no common short form it is the
     plain name, so an ambiguous abbreviation never reaches the page. */
  if (sn) {
    const n = sn.name || c.n;
    /* `ipeds` keeps the survey's name for what reads it, such as grouping a
       system's campuses ("Pennsylvania State University-Penn State Altoona"). */
    return { ...c, n, ...(sn.name ? { ipeds: c.n } : {}), al: sn.name ? [...new Set([c.n, ...al])] : al,
      a: sn.short || sn.title.replace(/\s*\(.*\)$/, ""), t: sn.title, d: sn.desc || "" };
  }
  return { ...c, al, a: CALLED[c.s] ?? (abbr || callable(c.a, c) || callable(as[0], c)), t: "" };
}).map(named).map((c) => {
  const e = EVERYDAY[c.s], was = (RENAMED[c.ipeds || ""] || {}).was || (RENAMED[c.ipeds || ""] ? c.ipeds : "");
  if (!e) return { ...c, aka: said(c), ...(was ? { was } : {}) };
  const own = e.as || [], a = e.a || c.a;
  return { ...c, a, ab: e.ab || "", t: e.t || c.t, al: [...new Set([...own, a, e.ab, ...c.al])].filter(Boolean), aka: [...new Set([...own, ...said(c)])].filter((t) => t !== a && t !== e.ab), ...(e.was || was ? { was: e.was || was } : {}) };
});

const BY_STATE = {};
CAMPUSES.forEach((c) => { (BY_STATE[c.r] = BY_STATE[c.r] || []).push(c); });
Object.values(BY_STATE).forEach((l) => l.sort((a, b) => a.n.localeCompare(b.n)));

module.exports = { CAMPUSES, BY_STATE, NO_CAMPUS };
