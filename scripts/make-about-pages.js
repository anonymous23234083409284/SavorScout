/* /about/ and /about/data: what Savor Scout is, how it knows a place is open,
 * and where every number on the site comes from.
 *
 * WHY THESE PAGES EXIST
 * A site that names places and publishes counts should say how it checked
 * them and what they do not cover, in a place a skeptical reader can find.
 * Thousands of pages here do both; /about/data is the page that says how, and
 * the one to point at when somebody asks whether any of it is made up. It also
 * keeps the method out of every other page, which can then say what it has to
 * say and link here.
 *
 * /about/ says what Savor Scout is: the app, the guides around it and how they
 * are made. It has no personal details in it, only what the site does.
 *
 * Every figure on both pages is counted at build time from the same files the
 * other generators read, so none can go stale on its own.
 */
const fs = require("fs");
const path = require("path");
const {
  BUILD, ORIGIN, MANIFEST_DIR, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, isParked, isNoindexed,
} = require("./lib/page");
const { PLACES, MONTH } = require("./lib/around");

const WHO = "make-about-pages";
const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "data", f), "utf8"));
const CITIES = read("us-cities.json"), DINING = read("city-dining.json"), VENUES = read("near-points.json");
const { CAMPUSES } = require("./lib/campuses");

const shell = shellOrDie(WHO);
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const ABOUT = { name: "About", url: `${ORIGIN}/about/` };
const url = `${ORIGIN}/about/data`;
const trail = [HOME, ABOUT, { name: "Where the data comes from", url }];
const fmt = (n) => n.toLocaleString("en-US");

/* Columns of data/places.json (places/travel-times.py): 10 is what shows the place open, 12 its hours, 13 its $ sign. */
const ROWS = PLACES.rows, total = ROWS.length, with_ = (bit) => ROWS.filter((p) => p[10] & bit).length, share = (n) => `${Math.round((100 * n) / total)}%`;
const PROOF = { insp: with_(1), brand: with_(2), own: with_(4), owner: with_(8), hours: ROWS.filter((p) => p[12]).length, price: ROWS.filter((p) => p[13]).length };
const cluster = CITIES.filter((c) => c.by === "cluster").length;

const body = `      ${crumbHtml(trail)}
      <h1>How we check that a place is open, and where the data comes from</h1>
      <p class="lede">The pages here name ${fmt(total)} places to eat. Each is there because something shows it is still open. This page says what counts as proof, how the numbers are made, and what they do not tell you.</p>

      <h2>What it takes to be listed</h2>
      <p>We start from open map data, which is good at knowing a restaurant was there and poor at noticing it has gone. So being on the map is not enough. A place is listed only if at least one of these says it is open:</p>
      <ul>
        <li><strong>A health inspection or food license</strong> from July 2025 or later, in the files that Florida, Delaware, New York State, New York City, Chicago, Boston, Austin, King County (Seattle) and Prince George's County publish: ${fmt(PROOF.insp)} places.</li>
        <li><strong>The brand's own store list.</strong> A chain that has closed a branch takes it off its store finder: ${fmt(PROOF.brand)} places.</li>
        <li><strong>Its own website</strong>, up now, showing this address or phone number and not saying the place has closed: ${fmt(PROOF.own)} places. A page somebody else made about it, such as a directory or a menu collection, does not count, and we do not use the hours on one.</li>
        <li><strong>A map record its owner keeps up</strong>, with a website or phone number on it and close to the highest confidence the map gives: ${fmt(PROOF.owner)} places.</li>
      </ul>
      <p>A place can have more than one, so these add up to more than the total. Coffee shops, juice and bubble tea shops, bakeries and ice cream shops go through the same check. A bar is listed only if it serves food. Food trucks and stands that move around are left out, because an address for one is a guess. So are places on a military base or inside a company's own building, where most visitors would be stopped at the gate.</p>

      <h2>What we take off</h2>
      <ul>
        <li><strong>Closed places.</strong> A listing goes when an inspection file, the brand or its own site says it has closed, however sure the map is. A branch that is missing from its brand's list goes too, unless its own page is still up or that list is known to have gaps. Where a brand has no list we can read, a branch goes when its page on the brand's site is gone and the brand's directory leaves it out. Brands that have shut or been sold come off by hand, because a store list can outlive the stores. So does a branch whose entry has no opening hours when the rest of its brand's shops do: most of those are not open yet, or have closed.</li>
        <li><strong>The same place twice.</strong> Two listings of one name at one address count once, and each store on a brand's list stands for one listing.</li>
        <li><strong>Old names at a new restaurant's door.</strong> When one place takes over from another, the map often keeps both. If two names share a phone number or an address, we keep the one with the better proof. If the proof is equal, we list neither.</li>
        <li><strong>Pins in the wrong place.</strong> If the point on the map is not where the street address is, the listing goes.</li>
        <li><strong>Things that are not restaurants:</strong> caterers and event halls, private clubs, school cafeterias, grocery and convenience stores, gas stations, smoke shops.</li>
      </ul>
      <p>We will still be wrong sometimes. A restaurant can close the week after its inspection, and a website can outlive the kitchen. Call ahead if the trip is long.</p>

      <h2>Walking and driving times</h2>
      <p>A walk is timed along real streets and paths at 3 miles an hour, slower on stairs, and never along a freeway. A drive follows one-way streets at the speed each kind of road usually moves, <strong>without traffic</strong>. If a river or a highway is in the way, the time goes around it, and if the map shows no way through, we say so. A count of places within a 10-minute drive takes in every place up to 3.4 miles from the start. Where a freeway is close by, there can be more just past that.</p>
      <p>Where the clock starts matters as much. A campus, hospital or stadium is timed from the nearest edge of its grounds, where the map has them, and an airport from its terminal buildings. What is inside an airport is listed apart and is in none of the counts, since most of it takes a boarding pass to reach.</p>
      <p>City pages start from the center of the city. For ${fmt(cluster)} cities the middle of the map is nowhere near where people eat, so we start where the city's own restaurants gather, and say so on the page.</p>

      <h2>Opening hours, dollar signs and the rest</h2>
      <ul>
        <li><strong>Hours</strong> are the ones a restaurant posts on its own website or its brand's store list. ${share(PROOF.hours)} of listed places post them in a form we can read. A place that does not is still listed, without hours, and never counted as open late or early. An independent restaurant that says "24 hours" every day is believed if it is a diner, a deli, a donut shop or something close to that. Elsewhere those are usually the hours a website starts out with, so we show none.</li>
        <li><strong>"Open late"</strong> means posted hours to 11 PM or later on at least four nights a week. "Open early" means by 7 AM on at least five mornings. Kitchens can stop before the door closes.</li>
        <li><strong>Holiday weeks</strong> are not in them. We read the hours in the last two weeks of 2026, and left out any that only applied to a holiday.</li>
        <li><strong>$ signs</strong> are the restaurant's own label for itself, and only ${share(PROOF.price)} give one. We never turn them into dollar amounts.</li>
        <li><strong>Seats, reservations, drive-thru, delivery</strong> are shown only where the restaurant, the brand or, for seats, Florida's license file says so. A blank means we do not know.</li>
      </ul>

      <h2>How things are counted</h2>
      <ul>
        <li><strong>A chain</strong> is a place on a brand's store list, or one whose name turns up at 15 or more addresses in the US. A name many unrelated restaurants share, like China One or Golden Dragon, is not one.</li>
        <li><strong>What kind of food</strong> a place serves comes from its map listing, or from its name where the listing does not say. Every branch of a chain gets the type most of its branches have.</li>
        <li><strong>In the <a href="/food/">dish guides</a></strong>, a dish is counted by the kind of restaurant that specializes in it or, where there is no such kind, by the restaurants that put it in their name. Plenty of others serve it.</li>
        <li><strong>A city's places</strong> are those with that city in their mailing address, which can reach a little past the city limits. New York is all five boroughs.</li>
        <li><strong>When we compare</strong> cities or campuses, in the rankings and the open dataset, places known only from a health inspection are left out. Most places do not publish those files, and one that does should not rank higher for it.</li>
        <li><strong>Order.</strong> Lists run closest first, or by the hour, street or kind of food their heading names. Nobody pays to be listed or to be listed higher. The <a href="/rankings/">rankings</a> count things; none of them says a restaurant is good.</li>
      </ul>

      <h2>County and campus figures</h2>
      <p>Some city pages give restaurant counts for the whole <em>county</em>. Those are from the Census Bureau's County Business Patterns (${DINING.year}), which is not published for anything smaller, so we never pass one off as a city figure. They cover full-service restaurants, counter service, snack and coffee bars, and bars. County population is from the American Community Survey (${DINING.year}).</p>
      <p>A campus's name, place, size and setting are from IPEDS, the US Department of Education's annual survey. Schools that teach only online, and district offices, have no page: food near an office is no use to a student.</p>

      <h2>Diet and allergy guides</h2>
      <p>The <a href="/diet/">diet guides</a> are written from public guidance and from how restaurant kitchens work. They are not medical advice, and no listing here is a promise that a kitchen is safe for you. Call and ask, every time.</p>

      <h2>The app is separate</h2>
      <p>These pages are built from the data above and rebuilt as it is updated. <a href="/">The app</a> looks places up when you search, reads what menus and reviews say about the thing you asked for, and gives you one pick with its reasons.</p>

      <h2>Sources and licenses</h2>
      <ul>
        <li>Places: <a href="https://overturemaps.org/" rel="nofollow noopener">Overture Maps Foundation</a>, ${esc(MONTH)} release (CDLA-Permissive-2.0).</li>
        <li>Brands' store lists: <a href="https://www.alltheplaces.xyz/" rel="nofollow noopener">All the Places</a> (CC0).</li>
        <li>Streets, paths, building and campus outlines, stations and terminals: &copy; <a href="https://www.openstreetmap.org/copyright" rel="nofollow noopener">OpenStreetMap contributors</a> (ODbL), partly by way of Overture.</li>
        <li>Inspections and licenses: the open data sites of the states, counties and cities named above.</li>
        <li>Airports, ports and stations: US Bureau of Transportation Statistics. Fast chargers: the US Department of Energy's Alternative Fuels Data Center.</li>
        <li>Campuses: <a href="https://nces.ed.gov/ipeds/" rel="nofollow noopener">IPEDS</a>. Counties: <a href="https://www.census.gov/programs-surveys/cbp.html" rel="nofollow noopener">US Census Bureau</a>. All public domain.</li>
      </ul>
      <p>Our own counts are free to reuse with credit: see the <a href="/data/">open dataset</a>.</p>
      <hr>
      <p><a href="/about/">About Savor Scout</a> &middot;
         <a href="/eat/">Cities</a> &middot;
         <a href="/campus/">Campuses</a> &middot;
         <a href="/near/">Venues</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

const outDir = path.join(BUILD, "about");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "data.html"), render(shell, {
  title: "How We Check Restaurants Are Open, and Our Data Sources",
  desc: "What it takes for a restaurant to be listed on Savor Scout, how walking times, hours and chains are worked out, what the numbers miss, and every source.",
  url,
  body,
  who: WHO,
  ld: JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: "How we check that a place is open, and where the data comes from",
    url,
    author: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/` },
    publisher: { "@type": "Organization", name: "Savor Scout", url: `${ORIGIN}/`, logo: { "@type": "ImageObject", url: `${ORIGIN}/icon-512.png` } },
    mainEntityOfPage: url,
    breadcrumb: breadcrumb(trail),
  }),
}));

/* ---- /about/ ---------------------------------------------------------
   What is on the site, counted from what the generators before this one
   built (the venue pages come after, so they are counted from their own
   list). Parked pages are not on the site and are not counted. */
const live = (loc) => !isParked(loc) && !isNoindexed(loc);
const manifest = (name) => {
  const p = path.join(MANIFEST_DIR, `${name}.json`);
  if (!fs.existsSync(p)) {
    console.error(`${WHO}: no ${name} manifest. This script runs after the page generators.`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(p, "utf8")).map((u) => u.loc.replace(ORIGIN, "")).filter(live);
};
const campusN = CAMPUSES.filter((c) => live(`/campus/${c.s}`)).length;
const nicheN = manifest("campus").filter((l) => /^\/campus\/[^/]+\/[^/]+$/.test(l)).length;
const venueN = VENUES.filter((v) => live(`/near/${v.s}`)).length;
const cityN = CITIES.filter((c) => live(`/eat/${c.s}`)).length;
const guideN = manifest("guides").filter((l) => /^\/(food|what-to-eat|diet)\/[^/]+$/.test(l)).length;
const rankN = manifest("rankings").length - 1;
const CITY_RANKS = !isParked("/rankings/most-independent-cities");
const aboutUrl = ABOUT.url;
const aboutTrail = [HOME, ABOUT];
const aboutDesc = `Savor Scout answers a craving with one place to eat and its reasons. Free guides cover the food ` +
  `near ${fmt(campusN)} campuses, ${fmt(venueN)} venues and ${fmt(cityN)} cities.`;
const aboutBody = `      ${crumbHtml(aboutTrail)}
      <h1>About Savor Scout</h1>
      <p class="lede">Savor Scout is a free web app for the moment nobody can decide where to eat. You say what you're craving and it comes back with one place nearby and its reasons, not a list of thirty to sift through.</p>

      <h2>How the app picks</h2>
      <p>Type a craving, a dish or an occasion. Savor Scout looks at the places near you, reads what menus and reviews say about the thing you asked for rather than a place's overall star average, and returns one pick with its match score, what it beat and the evidence behind it. It keeps your dietary restrictions and allergies in mind, and afterwards it asks whether you went and whether it was any good. Searching is free, there is nothing to download, and you can run one search without an account.</p>
      <p>The <a href="/type/">taste quiz</a> asks five questions a day for six days about heat, sweetness, value, adventure, late nights and discovery, then names your food personality. Every answer weights what the app suggests to you.</p>

      <h2>What the guides are for</h2>
      <p>Some questions about food are really about a place or a clock: 20 minutes until the doors open, a flight at six, a waiting room at 2 AM. The guides start from those.</p>
      <ul>
        <li><a href="/near/">Near a venue</a>: ${fmt(venueN)} stadiums, theaters, airports, hospitals, museums, national parks and other places people get hungry, each planned around what you are there for.</li>
        <li><a href="/campus/">Near a campus</a>: ${fmt(campusN)} US colleges, from commuter schools to college towns, and ${fmt(nicheN)} pages for one kind of food near one of them.</li>
        <li><a href="/eat/">Cities</a>: ${fmt(cityN)} of them, with the streets where the food is, who is open late and what each has more of than other places.</li>
        <li><a href="/food/">Dishes</a>, <a href="/what-to-eat/">situations</a> and <a href="/diet/">diets</a>: ${fmt(guideN)} guides to ordering well, deciding fast and asking the right question.</li>
        <li><a href="/rankings/">Rankings</a>: ${fmt(rankN)} of them, ${CITY_RANKS ? "from the cities with the fewest chains to the train stops with the most food outside" : "college conferences and states by how much food is a walk from campus"}, and the <a href="/data/">open dataset</a> behind ${CITY_RANKS ? "the campus ones" : "them"}.</li>
      </ul>

      <h2>How the guides are made</h2>
      <p>A program builds the lists, tables and counts from public data, by the same rules for every page. The advice around them is written for each kind of page and each dish. A place is listed only when a health inspection, its brand's store list, its own website or an owner-kept map record shows it is open: ${fmt(total)} places pass today.</p>
      <p>Nobody pays to be listed, and no page calls a restaurant the best anything. We do not claim to have eaten at them. <a href="/about/data">How we check, and every source</a>.</p>
      <hr>
      <p><a href="/about/data">Where the data comes from</a> &middot;
         <a href="/data/">Open dataset</a> &middot;
         <a href="/rankings/">Rankings</a> &middot;
         <a href="/">Find a place to eat</a></p>`;
fs.writeFileSync(path.join(outDir, "index.html"), render(shell, {
  title: "About Savor Scout: One Pick, and Guides Built From Open Data",
  desc: aboutDesc,
  url: aboutUrl,
  body: aboutBody,
  who: WHO,
  ld: JSON.stringify({
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: "About Savor Scout",
    url: aboutUrl,
    description: aboutDesc,
    breadcrumb: breadcrumb(aboutTrail),
    mainEntity: {
      "@type": "Organization",
      "@id": `${ORIGIN}/#organization`,
      name: "Savor Scout",
      alternateName: "SavorScout",
      url: `${ORIGIN}/`,
      logo: { "@type": "ImageObject", url: `${ORIGIN}/icon-512.png`, width: 512, height: 512 },
    },
  }),
}));

emit("about", [
  { loc: aboutUrl, pri: "0.6", freq: "monthly" },
  { loc: url, pri: "0.6", freq: "monthly" },
]);
console.log(`${WHO}: /about/ (${fmt(campusN)} campuses, ${fmt(nicheN)} campus food pages, ${fmt(venueN)} venues, ` +
  `${fmt(cityN)} cities, ${fmt(guideN)} guides, ${fmt(rankN)} rankings) and /about/data (${fmt(total)} places)`);
