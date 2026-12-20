/* /about/data — where every number on this site comes from.
 *
 * WHY THIS PAGE EXISTS
 * Two reasons, and the second is the real one.
 *
 * The practical reason: the Census methodology note was being repeated in forty
 * words on all 1,000 city pages. That is boilerplate, it counts against every
 * page carrying it, and it belongs in one place that the others link to.
 *
 * The substantive reason: a site that publishes figures should say where they
 * came from and what they do not cover, in a place a skeptical reader can find.
 * Thousands of pages here name and count places to eat; this is the page that
 * says how, and the one to point at when somebody asks whether any of it is
 * made up.
 *
 * /about/ (Dec 20, 2026) says what Savor Scout is: the app, the guides around
 * it and how they are made. A site with thousands of data pages and no page
 * saying who made them or how reads as anonymous; this one has no personal
 * details in it, only what the site does.
 */
const fs = require("fs");
const path = require("path");
const {
  BUILD, ORIGIN, MANIFEST_DIR, esc, render, breadcrumb, crumbHtml, emit, shellOrDie, isParked, isNoindexed, dataMonth,
} = require("./lib/page");

const WHO = "make-about-pages";
const CITIES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "us-cities.json"), "utf8"));
const DINING = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "city-dining.json"), "utf8"));
const { CAMPUSES } = require("./lib/campuses");

const VENUES = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "near-points.json"), "utf8"));

const shell = shellOrDie(WHO);
const HOME = { name: "Savor Scout", url: `${ORIGIN}/` };
const ABOUT = { name: "About", url: `${ORIGIN}/about/` };
const url = `${ORIGIN}/about/data`;
const trail = [HOME, ABOUT, { name: "Where the data comes from", url }];
const fmt = (n) => n.toLocaleString("en-US");

const body = `      ${crumbHtml(trail)}
      <h1>Where the data comes from</h1>
      <p class="lede">
        Savor Scout publishes figures about ${fmt(CITIES.length)} US cities and ${CAMPUSES.length}
        university campuses. Every one of them comes from a public dataset, and this page says which,
        for which year, and what they do not tell you.
      </p>

      <h2>Restaurant counts</h2>
      <p>
        The counts on the city pages come from <strong>County Business Patterns</strong>, an annual
        US Census Bureau series that counts business establishments by industry code. We use the
        ${DINING.year} release and four NAICS codes:
      </p>
      <ul>
        <li><strong>722511</strong> — full-service restaurants, where you sit down and someone takes
            an order.</li>
        <li><strong>722513</strong> — limited-service: counter service, fast food, takeout.</li>
        <li><strong>722515</strong> — snack and non-alcoholic beverage bars: coffee shops, juice
            counters, ice cream.</li>
        <li><strong>722410</strong> — drinking places, many of which serve food.</li>
      </ul>
      <p>
        County Business Patterns is published at county level, which is the finest geography the
        Census releases it for. So when a page says a number, it is describing the <em>county</em>
        the city sits in, and it says so. We do not present a county figure as a city figure, because
        that would be untrue and because anybody who lives there would know it.
      </p>
      <p>
        Cities are matched to counties with the Census Geocoder, using the city's own coordinates.
        Where the Census suppresses a figure for disclosure reasons the category is left out rather
        than recorded as zero — reporting no restaurants in a county that has some would be worse
        than saying nothing.
      </p>

      <h2>Population and income</h2>
      <p>
        County population and median household income are from the <strong>American Community
        Survey</strong> 5-year estimates (${DINING.year}). City populations come from a separate
        Census places dataset. The national comparison figure — currently
        <strong>${DINING.national.per10k} food businesses per 10,000 residents</strong> — is the
        median across the ${DINING.national.counties} counties our covered cities actually sit in,
        not across all ~3,100 US counties. A median dominated by rural counties with four restaurants
        would be technically accurate and useless as a comparison.
      </p>

      <h2>Campus data</h2>
      <p>
        Campus name, city, state, coordinates, size bracket and setting all come from
        <strong>IPEDS</strong>, the US Department of Education's annual survey of institutions,
        accessed through the Urban Institute's open Education Data API. Public domain.
      </p>
      <p>
        Student numbers are given as the IPEDS size bracket rather than an exact headcount, because
        the bracket is what the public dataset provides. We would rather quote the survey than
        estimate around it. Online divisions and multi-campus districts are excluded: their listed
        address is an administrative office, so a page about the food near it would be misleading.
      </p>

      <h2>Places to eat</h2>
      <p>
        The restaurants, cafés and fast-food places listed on city, campus and venue pages, and the
        counts made from them, come from the places data of the
        <a href="https://overturemaps.org/" rel="nofollow noopener">Overture Maps Foundation</a>, open data
        under the CDLA-Permissive-2.0 license. A listing stays in only if Overture does not mark it closed,
        its confidence score is at least 0.7 (0.85 when its status is unknown), its address starts with a
        street number, and its map pin is close to the ZIP code it gives.
      </p>
      <p>
        Each list names the month of the release it comes from. Since December 17, 2026 every page uses the
        November 2026 release, and so does our <a href="/data/">open dataset</a>. The data carries no prices, ratings or opening hours, and a place
        that closed after its release can still be listed, so check before you go.
      </p>

      <h2>How the lists are counted</h2>
      <ul>
        <li><strong>Distances</strong> are straight lines from the campus, venue or city-center point, not
            walking routes. Half a mile is about a ten-minute walk; a real walk is longer where streets don't
            run straight. Airports, theme parks, national parks and race tracks are measured from their middle,
            so few places sit within a short walk of them.</li>
        <li><strong>Duplicates.</strong> Two sources often describe the same door. Two listings of one name
            within about 350 feet of each other, or at the same street address, are counted once, keeping the
            map pin the data is surest of.</li>
        <li><strong>Chains</strong> are places whose name, or brand in the data, turns up 15 or more times
            across the US. A name that many unrelated restaurants share, such as China One or Golden Dragon,
            is not a chain: their listings almost never give the same website.</li>
        <li><strong>Order.</strong> Lists run closest first. Nobody pays to be listed or to be listed higher,
            and no page calls a place the best anything.</li>
      </ul>

      <h2>What these numbers are not</h2>
      <p>
        They count businesses, not quality. A county with 400 restaurants is not necessarily a better
        place to eat than one with 120 — it is a bigger one. Nothing here is a ranking, and no page on
        this site claims a particular restaurant is the best anything.
      </p>
      <p>
        The lists on these pages and the app's search are separate things. The pages are built from the
        Overture release each one names. The app looks places up when you search, reads what menus and
        reviews say about the thing you asked for, and returns one pick with its reasoning.
      </p>
      <p>
        Government data also lags. County Business Patterns for ${DINING.year} was collected in
        ${DINING.year} and published later, so a restaurant that opened last month is not in it, and
        one that closed last year may still be.
      </p>

      <h2>Dietary and allergy information</h2>
      <p>
        The <a href="/diet/">dietary guides</a> are written from public guidance and from how
        restaurant kitchens actually work. They are not medical advice, and the matching in the app
        reads what restaurants and reviewers have written — it is a way to find places worth calling,
        not a safety check. Every allergy page says so in its own words.
      </p>

      <h2>Corrections</h2>
      <p>
        If a figure here is wrong, it is because we have reproduced a public dataset incorrectly or
        because the dataset itself is out of date — both worth knowing about. The underlying sources
        are linked above so anything on this site can be checked against them.
      </p>
      <hr>
      <p><a href="/about/">About Savor Scout</a> &middot;
         <a href="/eat/">Cities</a> &middot;
         <a href="/campus/">Campuses</a> &middot;
         <a href="/data/">Open dataset</a> &middot;
         <a href="/">Savor Scout home</a></p>`;

const outDir = path.join(BUILD, "about");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "data.html"), render(shell, {
  title: "Where Our Data Comes From | Savor Scout",
  desc: `Where every figure on Savor Scout comes from: Overture Maps for places to eat, US Census for ` +
    `restaurant counts and population, IPEDS for campuses.`,
  url,
  body,
  who: WHO,
  ld: JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: "Where the data comes from",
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
const MONTH = dataMonth(JSON.parse(fs.readFileSync(path.join(__dirname, "data", "campus-places.json"), "utf8")).source);
const aboutUrl = ABOUT.url;
const aboutTrail = [HOME, ABOUT];
const aboutDesc = `Savor Scout answers a craving with one place to eat and its reasons. Free guides cover the food ` +
  `near ${fmt(campusN)} campuses, ${fmt(venueN)} venues and ${fmt(cityN)} cities.`;
const aboutBody = `      ${crumbHtml(aboutTrail)}
      <h1>About Savor Scout</h1>
      <p class="lede">
        Savor Scout is a free web app for the moment nobody can decide where to eat. You say what you're
        craving and it comes back with one place nearby and its reasons, not a list of thirty to sift
        through. Around the app sit free guides to the places to eat near ${fmt(campusN)} college campuses,
        ${fmt(venueN)} stadiums, airports, hospitals and other venues, and ${fmt(cityN)} US cities.
      </p>

      <h2>How the app picks</h2>
      <p>
        Type a craving, a dish or an occasion. Savor Scout looks at the places near you, reads what menus
        and reviews say about the thing you asked for rather than a place's overall star average, and
        returns one pick with its match score, what it beat and the evidence behind it. It keeps your
        dietary restrictions and allergies in mind, and afterwards it asks whether you went and whether
        it was any good. Searching is free, there is nothing to download, and you can run one search
        without an account.
      </p>
      <p>
        The <a href="/type/">taste quiz</a> asks five questions a day for six days about heat, sweetness,
        value, adventure, late nights and discovery, then names your food personality. Every answer
        weights what the app suggests to you.
      </p>

      <h2>What the guides cover</h2>
      <ul>
        <li><a href="/campus/">Near campus</a>: ${fmt(campusN)} US college campuses, each with the places
            to eat around it, closest first and on a map, and ${fmt(nicheN)} pages for one kind of food
            near a campus.</li>
        <li><a href="/near/">Venues</a>: ${fmt(venueN)} stadiums, ballparks, arenas, airports, hospitals,
            theme parks, museums, national parks and other places people go, with the food around each.</li>
        <li><a href="/eat/">Cities</a>: ${fmt(cityN)} US cities, with the places to eat near the center
            by distance and the county's restaurant counts from the US Census.</li>
        <li><a href="/food/">Food guides</a>, <a href="/what-to-eat/">what to eat when&hellip;</a> and
            <a href="/diet/">dietary guides</a>: ${fmt(guideN)} guides to dishes, occasions and diets.</li>
        <li><a href="/rankings/">College food rankings</a> and the <a href="/data/">open dataset</a>
            behind them, free to reuse with credit.</li>
      </ul>

      <h2>How the guides are made</h2>
      <p>
        Every place named on these pages comes from the open places data of the Overture Maps Foundation
        (${esc(MONTH)} release), and every count is made the same way for every page, so one campus can
        be set against another. Distances are straight lines from the campus, venue or city-center point;
        half a mile is about a ten-minute walk. Lists run closest first and nothing else decides the
        order: nobody pays to be listed, and no page calls a place the best anything.
      </p>
      <p>
        The data has no prices, ratings or opening hours, and a place that has closed since the release
        can still be listed, so check before you go. <a href="/about/data">Where the data comes from</a>
        sets out every source, what counts as a chain, how a place listed twice is caught, and what the
        numbers do not tell you.
      </p>
      <hr>
      <p><a href="/about/data">Where the data comes from</a> &middot;
         <a href="/data/">Open dataset</a> &middot;
         <a href="/campus/">Campuses</a> &middot;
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
  `${fmt(cityN)} cities, ${fmt(guideN)} guides) and /about/data`);
