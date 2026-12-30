# Where the place lists come from

Every campus, venue, city, food and ranking page reads its places from data files in `scripts/data/`. This folder makes
those files. Nothing here runs when the site is built: run it when you want fresher places, about once a month.

A place is only listed when something shows it is open:

| Proof | Where it comes from | Bit in `ver` |
| --- | --- | --- |
| A recent health inspection or food license | the files nine city, county and state governments publish | 1 |
| The chain's own store list | AllThePlaces, two runs a couple of weeks apart | 2 |
| Its own website, up, with this address or phone number | read once, politely, by `gather/web_check.py`. A page somebody else put up about the place (a copy of the map, a menu collection, a city guide) is no proof and its hours are not used: `gather/directories.py` | 4 |
| A map record its owner keeps up | Overture Maps, confidence 0.985 or more, with a website or phone | 8 |

The rules a reader sees are on `/about/data` (`make-about-pages.js`). If you change a rule here, change it there too.

## What you need

- Python 3.11 or later with `duckdb pyarrow numpy scipy shapely aiohttp aiodns selectolax`, Node, and bash.
- About 6 GB of disk for the downloads (3 GB of it roads) and 12 GB of free memory.
- Two folders outside the repository, called DATA and CHECK below, and one each for WEB and ROADS.

## A full refresh

Run from `scripts/places/`. About two hours, most of it downloads. Set the release first, everywhere:

    export OVERTURE_RELEASE=2027-01-21.0        # the newest on https://docs.overturemaps.org/release/

1. **Listings.** `python gather/extract_overture.py DATA`, then `extract_coffee.py` and `extract_drinks.py` the same way.
2. **Chain store lists.** Pick two weekly runs from https://alltheplaces.xyz. For the newer one:
   `python gather/atp_list.py DATA <run>` and `python gather/atp_fetch.py DATA <run>`; for the older one add `2` at the end
   of both commands.
3. **Inspections.** `python gather/gov_fetch.py DATA`
4. **What to check.** `python gather/select_listings.py DATA CHECK`: everything within 3.45 miles of a page, or with one of
   our cities in its address. To check only what an earlier pass left out, name that pass's folder at the end.
5. **Check it.** `bash gather/check.sh DATA CHECK WEB`: matches the store lists and inspections, reads each restaurant's own
   site, decides, drops places whose map point is not at their address (`check-addresses.py`), gives chain branches their
   chain's name (`chain-names.py`), leaves one listing for each store on a chain's list (`gather/one_store.py`) and writes
   `DATA/verified_ok.parquet`, the table everything else reads. Then four things by hand:
   - **Branches their chain does not list.** `python gather/one_store.py DATA/verified_ok.parquet DATA report.json show`, then
     `gather/chain_pages.py` reads the store page of each one (its first lines say how) into `DATA/chain_pages.json`. Run
     `one_store.py` once more on the table: a page that is up keeps a branch, a dead one takes it off.
   - **Branches of chains that have no list to be on**, which only a map record speaks for (Jersey Mike's, Baskin-Robbins,
     Cracker Barrel, about 550 smaller ones): `chain_pages.py lone`, `second`, `read ... strict` and `apply`, as its first lines
     say, make `DATA/lone_pages.json`. Read a sample of what it calls gone before you apply it.
   - **Shops on a chain's list that are not open yet, or no longer.** `no_hours.py find`, `web_check.py`, `no_hours.py read` and
     `apply`, as its first lines say, make `DATA/no_hours.json`. They are the entries without opening hours.
   - **Places the public cannot walk into.** `python gather/closed_ground.py pull CHECK`, read what `show DATA CHECK` prints,
     and run `apply DATA CHECK`.
6. **Maps**, only when pages were added or moved, or for a new release: `outline_pull.py CHECK`, `term_pull.py CHECK`,
   `roads_list.py CHECK`, `roads_pull.py CHECK ROADS DATA/around_raw.pkl` (the file step 7 wrote last time: pages with little
   close by need roads as far out as their lists go), `roads_index.py ROADS` (all in `gather/`), and
   `python fetch-stations.py DATA/osm_stations.json`. Put `outlines.parquet` and `terminals.json` in DATA.
7. **Build the data files.** `bash build.sh DATA ROADS`. It must end in `BUILT`. In order it runs
   `../fetch-nearby-places.py` (names, kinds, doubles, which places belong to which page), `travel-times.py` (minutes on foot
   and by car), `city-stats.py`, `dish-stats.py`, `block-maps.py` and `gate.js` (thin pages get a noindex tag).
8. **Build the site** (`npm run build`) and look at a few pages. Then `node make-answer-links.js`, which reads from the build which page
   answers what and settles the links between those answers (`data/answer-links.json`), and build once more. Then
   `node make-lastmod.js`, commit, and only then deploy.

## What people search for

Few people type "restaurants near Fenway Park" and stop. `data/searches.json` holds what they add (bars, a food, breakfast, "open now",
the town), in per cent of the searches that name a place, for each kind of page. It was read in December 2026 from what Google and
Bing suggest after 9,246 questions about 642 of our places. It is an estimate of shares, not a count of searches. `fits` in the same
file is the usual share of a page's places that fit each need.

`lib/longtail.js` uses it to decide what a page answers: a section only where the page's own places fill it, the most asked for and
the least usual first, three at most besides the foods. It also writes the plain headings, the titles and the descriptions.
`lib/now.js` and `public/open-now.js` are the "open now" table and list, and `lib/answers.js` the links between answers.
`data/needs.json` says which kinds of place make up each food and need. Step 7 counts them:

- `data/around.json`: `nd` is, for each food and need, how many places within the page's reach fit, how many of those are not chains
  and how many are open late; `x` holds rows for places past the page's list that a section needs.
- `data/city-stats.json`: `nd` is the same over the whole city, with a few places of each; `gr` places that book tables or seat a
  hundred; `ni` sit-down places for a nice dinner.

Five more files answer searches the place lists cannot:

| File | What it holds | Made by |
| --- | --- | --- |
| `data/bars.json` | Bars around every campus, venue and city, by kind (sports bars, breweries, pubs, cocktail and wine bars), with or without food. "Bars near X" is the search most often added. | `bars-sure.py` takes out what is filed as a bar and is none, then `bars-near.py`; run `gather/check.sh` on the bars first |
| `data/downtown.json` | The cities whose center, the point the page measures from, is downtown. Only those pages say "downtown". | `downtown.py` |
| `data/known.json` | Places on our lists that have an encyclopedia article of their own, and the year each dates from (Wikidata, CC0). Facts only, none of the article's words. | `known.py` |
| `data/says.json` | What places say on their own websites that no listing tells: brunch and its days, outdoor seating, halal food, vegan or vegetarian dishes, a buffet, a happy hour. Read from the sites `gather/web_check.py` had already opened. `lib/says.js` gives a page a list only where two or more places around it say so. | `says.py` |
| `data/food-answers.js` | Short answers for the food pages: is it spicy, gluten-free, halal, what it is made of. Written by hand; no health claims and no promise about a kitchen. | by hand |

`lib/best.js` picks the "best bets": each needs a reason a reader can check (open latest, dates from 1925, the only one of its kind close
by), and the section says that nobody here has rated the food. `data/campus-everyday-names.js` and `data/venue-everyday-names.js` say what
people call a place: "UNC", "Pitt", "MSG", and the name a renamed arena had until lately. Letters and old names stand in brackets in the
title and heading; an old name only where Google still completes "restaurants near ..." with it. Look both files over once a year.

When this changes, check three things over the whole site, before and after: how many searches a page answers in its title or under a
heading, how alike two pages of a kind are with names and numbers taken out (it must not go up), and how many sentences stand on most
pages of a kind (cut or vary those).

## Smaller jobs

- **A campus, venue or city was added or moved.** Steps 4, 5 (with the last CHECK folder named, so only the new ground is
  read), 6 and 7.
- **City centers.** `fetch-centers.py`, then `center-cities.py`: moves a city's point to where its restaurants are when the
  list's point is out in a field.
- **A region page** like Oyster Bay: `add-region.py`, then step 7.
- **Are the venues still there, and where we say?** `venues/`, with one work folder WORK for all of them:
  `wikidata.py`, `compare.py`, `doubts.js`, `osm_search.py`, `verdict.js` for the points; `closed_wikidata.py`,
  `wikipedia_read.py` and `wikipedia_closed.js` for the ones that closed or moved; `names_read.py` and `names_check.js` for
  names that lead somewhere else. They only make lists to read. Decide each one yourself, with a news story or the venue's own
  site, before changing `data/near-points.json`. A closed venue goes into `data/merged.json` with a redirect in `vercel.json`;
  a renamed one keeps its address, and its old name goes into `FORMER` in `make-near-pages.js`, and into `ab` in
  `data/venue-everyday-names.js` while people still search by it.

## Pages that are finished but not live

`data/parked.json` holds them. `pages` were taken down in December 2026. `held` are new and wait until after Google's January
2027 core update: take a few dozen paths out of `held.pages` at a time, build and deploy. `data/noindex.json` is written by
`gate.js`; do not edit it by hand.

## Things that went wrong once

- **A count that stops short.** Until Dec 28, 2026 a page's circle stopped growing once it held 40 places, so "within a
  10-minute drive" came out low, and cities were only checked two miles from the center, which missed half of Houston. The
  circle is now always 3.4 miles, and up to 12 where little is close. Change one and you must change the others:
  `MILES` in `select_listings.py`, `candidates()` in `fetch-nearby-places.py`, the 3.4 in `roads_pull.py` and in `work()` in
  `travel-times.py`.
- **A guess that read like a time.** Until Dec 29, 2026 the roads stopped at 3.4 miles, and a place farther out was counted at
  2.4 minutes a mile. That put a town across a river mouth "within a 15-minute drive". Now a place no road reaches has no time and
  is in no count. After a run, few rows in `data/around.json` should have a -1 for the drive.
- **An airport's own food is not a place to drive to.** `at_airport()` in `travel-times.py` finds it by the address (a terminal, a
  gate, the airport's own roads in `OWN_ROADS`), the walk from the curb, or a shared door. It is listed in a part of its own on that
  airport's page, and is in no count, on no other page and in no city's figures.
- **A step that ran out of memory looked finished.** Check for `BUILT` and the times on the data files. Do not build pages
  while `build.sh` runs. numpy and scipy each set memory aside for every core of the machine, 1.6 GB in each worker, unless
  `OPENBLAS_NUM_THREADS=1` is set; the scripts set it.
- **Government files make some cities look bigger.** Only nine places publish inspections. Anything that compares cities or
  campuses counts `ver & 14`, never `ver & 1` alone.
- **A chain's store list is not a review.** It says a branch is open. It does not say the listing next to it is that chain:
  `chain-names.py` takes the evidence away from an "Oxford Doughnut Shoppe" that was matched to LaRosa's Oxford branch.
- **One store vouched for two listings.** Every listing used to take the nearest store of its chain as its proof, so a shop and
  its old address across the street were both "on the chain's list", and a shop recorded twice was printed twice (8,800 times).
  `gather/one_store.py` gives each store to the one listing that fits it best.
- **A list that came back short is not a wave of closings.** One run of McDonald's lacked 586 stores that were open. `gone()`
  in `gather/stores.py` only believes that a store has left the list when the list is all but complete and has the shops around
  it. Dunkin' and Little Caesars list about half their shops, and Subway misses some, so a branch of theirs that is not on the list
  stays (`GAPS` in `one_store.py`).
- **A store list holds more than shops:** "Coming Soon", "CLOSED", food trucks, and thirty pretzel carts at "100 Main St.", each
  in another town. `NOT_A_SHOP` in `gather/stores.py` leaves them out.
- **A chain that shut can still be on its own list.** Salad and Go closed its last 70 shops in the fall of 2026 and every one was
  still listed; so were 14 Bahama Breeze restaurants that had shut in April, with holiday hours. Map records are two or three
  months behind the news as well. So before each refresh, search the news for chains that closed, went bankrupt or were bought
  (Caffè Nero took over Compass Coffee's cafes), and add them to `SHUT` in `../fetch-nearby-places.py` with the month they closed.
  An inspection after that month keeps a place.
- **A school inside a bigger outline.** Simmons was timed from the edge of Boston's whole medical district, SUNY ESF from Syracuse
  University's. `outline()` now takes the outline with the page's own name before a bigger one around it: 27 pages changed.
- **An entry without hours is not an open shop.** On a list where nearly every shop has them, the ones that do not were still being
  built, had shut, or stood inside a stadium: 479 of ours, among them counters in malls that closed years ago. Campus Starbucks lose
  their hours over winter break, so `no_hours.py` looks at both runs and asks the store page.
- **A dead link is not a closed shop.** Corner Bakery renamed ten store pages, and Sonic dropped its whole old site.
  `chain_pages.py second` asks the chain's own page for the town and its list of shops before it believes a dead link.
- **A chain can go by two names.** Dairy Queen's list calls every shop "DQ Grill & Chill", so 870 Dairy Queens were never
  matched. `ck` in `gather/stores.py` gives such a chain one key. After a refresh, look for chains with many branches and few
  matches.
- **Hours typed wrong are common:** noon as midnight, a happy hour as the whole day, "24 hours" for "not stated". The rules are
  in `sane_hours()` in `../fetch-nearby-places.py` and `sane()` in `../lib/around.js`. When in doubt a day is "not listed".
  "24 hours" seven days a week from a ramen shop or a steakhouse is what a website starts out with: `whole_days()` believes a
  diner, a deli, a donut shop, a bar in Nevada, or a name that says so.
- **A ZIP code is not a circle.** A listing far from the others in its ZIP looked like a bad map point, and hundreds of real
  restaurants at the edge of a big ZIP were thrown out. `pinned_right()` now asks first whether the places next to it are on
  the same street with house numbers close to its own.
- **The map files other things under "restaurant"**: freight firms, kitchen dealers, a roofer, subway stations (under Subway),
  a hotel's breakfast room, food trucks at their owner's address. The words that give them away are in `BAD_NAME`,
  `NOT_EATERY`, `NO_KITCHEN` and `TRUCK` in `../fetch-nearby-places.py`. After a refresh, read the new names that end in a word
  you would not expect on a restaurant.
- **Street names are read twice**, in `travel-times.py` and in `../lib/modules.js`. Both must give the same answer. They join
  spellings of one street ("Rangeline Rd" and "Range Line Rd", "Fm 620" and "FM 620") town by town. Road initials and post
  office short forms ("34 Th St", "Howell Ml Rd") are put right earlier, by `spell_out()` in `../fetch-nearby-places.py`.
  Roads that go by a number and a name (US 183 is Research Blvd in Austin) are in `../data/road-names.json`, which both read.
- **A web page about a restaurant is not the restaurant's page.** Sites that copy the map and print a page for every listing
  were counted as "its own website", 1,595 times, and lent their hours to 2,453 more. `gather/directories.py` lists them.
  After a refresh, sort the web addresses by how many listings share a host and read the new ones near the top. Site builders,
  ordering services, hotels, malls and colleges host real restaurants' pages and stay out of that list.
- **A booking page is not a chain.** Independents whose website field was their OpenTable page were called branches of one
  chain. Shared hosts like that belong in `PLATFORM`.
- **A name that looks like a brand is not a branch.** The map ties Kebab King to Burger King and Coneflower Creamery to Cold
  Stone. `look_alikes()` lets a place go when its name shares no whole word with the brand. A real chain that writes the town
  into every name goes into `IN_FULL`, with its plain name, or it is let go as well.
- **Two brands can share a website.** Every Yum Yum Donuts was once renamed Winchell's, because both use one site and only
  Winchell's was on the list of settled names. A settled name now has to start with the word the site's places start with.
  After a refresh, compare the names with the run before and read every change, one line for each pair of old and new name.
- **One restaurant, two spellings, one phone.** Where two listings share a door and a phone and nothing says which is open,
  both go. "Nak Won" and "Nakwon" are one place, so `two_spellings()` keeps the better listing. Words that say little
  ("pizza", "grill", a town) do not make two names one; they are in `SAYS_LITTLE`. Without a shared phone the test is stricter
  (`same_spelled()`): Zingerman's Delicatessen and Zingerman's Next Door Cafe have one address and are two places.
- **One line, two addresses.** "2 Cattano Ave, 32 Speedwell Ave" is what the city's file and the map say about one restaurant.
  `first_door()` keeps the first when it is a full address and the last when it is not.
- **157-52 is one house number** in Queens, in Hawaii and in Fair Lawn, New Jersey, and 1601-11 is a unit elsewhere. `house()`
  tells them apart by the ZIP code.
- **A dozen map points no rule can catch.** The pin of the Tim Hortons at 4200 Genesee St is in another city, among places that
  look like neighbors, and a Papa Johns in Illinois has the address of one in Ohio. They are listed by hand in `WRONG_PIN` and
  `OFF_BY_ID`; take one out when the map has moved it.
- **The map's kind of food is often wrong.** It has one drawer for noodles and calls it ramen, and it filed 900 Chili's under
  nothing at all. A chain's branches all take the kind most of them have (`CHAIN_KIND` for the ones the map gets wrong). For
  an independent, a name that says what it cooks beats the map's label (`NAME_WINS`), unless the name says two things.
- **Open, and not to you.** Chains list their branch in the exchange at Fort Bliss, in Gulfstream's cafeteria or at a car plant
  like any other. `gather/closed_ground.py` takes out what stands inside a military outline, has an address on a base, or is in
  its `BY_HAND` list. The museums at Pearl Harbor and Pensacola and the hotel at West Point are open to anyone and stay (`OPEN`).
- **One meal is not the whole day.** A hotel's breakfast, a happy hour or the weekday lunch of a dinner restaurant was printed as
  its hours. `one_meal()` and `tidy_week()` in `../fetch-nearby-places.py` drop those: no hours are better than wrong ones.
- **A list and a count must mean the same walk.** The rankings named the busiest street within 20 minutes beside the number of
  places within 10. Each campus now carries the busiest street of each walk (`top` in `data/around.json`).
- **A listing can be taken over.** A diner in Steamboat Springs was called "Mua bán xe toàn quốc", somebody's car trade; a food
  factory, a shoe store and an insurance agent were filed as cafes. Sort the names against the website each listing gives, and put
  what is not a place to eat into `NOT_PLACES`.
- **A bar is not a family restaurant.** Every chain filed under bar and grill counted as good for children, so Hooters and Twin Peaks
  were on those lists. `FAMILY` and `ADULT` in `../lib/around.js` say which chains count; an independent bar and grill never does.
- **"Just outside" can be 77 miles.** A heading that says how far something is has to look at the distance first (`nextTowns()` in
  `../lib/city.js`).
- **Not everything filed as a bar is one.** Jewelers, gas stations and state liquor stores were. `bars-sure.py` keeps a place whose name
  says bar, that an inspection or a careful map record vouches for, or whose own website calls itself one: 930 left the lists.
- **Not every station is a train stop.** OpenStreetMap has Hogsmeade in Orlando, Main Street in Anaheim and every airport's
  terminal train. `public()` in `city-stats.py` leaves out rides, airport trains and closed stations.

## Licences and manners

Overture places are CDLA-Permissive-2.0; AllThePlaces and Wikidata are CC0; the government files are public. Roads, outlines
and stations are OpenStreetMap data (ODbL): pages that draw a map say "© OpenStreetMap contributors". Wikipedia is only read to
flag a venue for a look, and nothing is copied from it. Every script calls itself `open-data-reader/1.0`, obeys robots.txt,
waits as long as a site asks and never works round a block. Put no name, email address or key in any of them: this repository
is public.
