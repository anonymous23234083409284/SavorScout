# Venue points for the /near/ pages

How `scripts/data/near-points.json` was made (Nov 28, 2026). Run in order, from this folder:

1. `python3 extract_venues.py` downloads every US stadium, arena, airport, hospital and event venue from the
   Overture Maps places release (anonymous S3, about 225K rows) into `/tmp/overture-us-venues.parquet`.
   `python3 extract_venues2.py` adds theme parks (Overture's amusement_park category) and convention centers,
   which have no category of their own and are found by name, into `/tmp/overture-us-venues2.parquet`
   (about 77K rows, 90 seconds).
2. `venues.py` is the curated list: kind, current name, town, state, teams (or the airport code) and other
   names people search by. Names are current for the 2026-27 season.
3. `python3 match.py [kinds]` (e.g. `match.py convention,themepark`) finds each venue by the densest cluster of Overture records naming it and writes
   `matched.json` (or `matched-<kinds>.json`), printing a line per venue to review. A lone record far from its town is the usual error.
4. `python3 verify_manual.py` checks hand-entered points: each must have a record of the venue within about
   200 metres.
5. `python3 finalize.py` applies the hand-checked fixes, slugs and short names and writes
   `scripts/data/near-points.json`.

Then `python3 scripts/fetch-nearby-places.py --only near-places` builds `scripts/data/near-places.json` (the
places around each venue) and `scripts/make-near-pages.js` renders the pages. To add venues, add them to
`venues.py` and run steps 3-5. Always pass `--only near-places`: without it the script also rewrites the campus
and city data, which was built from an Overture release (2026-09-23.1) that is no longer online, so it could not be
rebuilt as it was. The places come from the cached `/tmp/overture-us-food.parquet` (release 2026-11-18.0).
After `npm run build`, run `node scripts/make-lastmod.js` and commit `scripts/data/lastmod.json` with the pages, so
the sitemap dates the new venues (the Dec 3 to Dec 8 waves went out without it and were dated on Dec 9).

Dec 4, 2026 wave (college football stadiums, concert venues and theaters, and more airports, hospitals,
landmarks, malls, zoos, aquariums and museums: `venues.ALL4`): `python3 extract_venues4.py`, then
`python3 match.py wave4` (writes `matched-wave4.json`), then `python3 verify4.py` for the hand-entered points,
then `finalize.py`. Wallace Wade Stadium was dropped (Overture has no record of it to check a point against), and so
were the Gorge Amphitheatre and Alpine Valley Music Theatre (nothing, or 9 places, to eat within 4 miles).

Dec 8, 2026 wave (four new kinds, race tracks, college basketball and hockey arenas, ski resorts and state
fairgrounds, and more of the earlier kinds, aimed at the states with the fewest pages: `venues.ALL5`):
`python3 extract_venues5.py`, then `python3 match.py wave5` (writes `matched-wave5.json`), then
`python3 verify5.py` for the 32 hand-entered points (each the Overture record of the venue itself), then
`finalize.py`. Daytona, the Indianapolis Motor Speedway and Churchill Downs moved from landmarks to the new
race track kind (same URLs; a race track is measured from its middle, like a theme park). Of 656 candidates,
200 went up and 371 are held for later days in `held.py` (at most 200 new pages a day; `venues.ALL` leaves
them out). Picked the venues the new hubs name, then one per state, then the states with the fewest pages,
with no kind over 20.
Dropped: 26 whose only Overture match was in the wrong town or misplaced (Turfway Park matched Churchill
Downs' street, the Alaska State Fair matched Haines); 23 with no record of the venue to check a point against
(The Fillmore, the Charleston Coliseum, five train stations among them); 19 within 0.3 miles of a page already
up (Pauley Pavilion, the Palestra, the Greek Theatre, J.W. Ruby Memorial Hospital at 0.297); 5 within 0.3 miles
of another new one (Hard Rock Biloxi by Beau Rivage, the Dena'ina Center by the Alaska Center for the
Performing Arts); and 12 with fewer than 10 places to eat around them (Big Sky, Taos, Sunday River, Mammoth,
Copper Mountain and four other ski resorts; Maui Ocean Center, Winterthur, Pima Air & Space).

Dec 9, 2026 wave: 200 of the 371 in `held.py` went up (no new matching was needed: each was already checked
against Overture, had at least 10 places to eat around it and no other page within 0.3 miles). Taken out of
`HELD`, then `finalize.py` and `fetch-nearby-places.py --only near-places`. Picked the states with the fewest
venue pages first, round-robin, at most 25 of a kind (the most of any kind was 15 fairgrounds), across 43 states.
The 0.3-mile rule was checked again against all 1,254 pages: no pair closer. 171 are still held. None of them is in
WY, DE, RI, WV, AK, ID, NE or DC, so those states need new candidates in a later wave.
The same day `fetch-nearby-places.py` began dropping 35 yearly festivals and shows that Overture files as
restaurants (`NOT_PLACES`; the Indiana State Fairgrounds page had listed a beer festival, the Akron Zoo page the
National Hamburger Festival). That changed 54 venue pages a little: a count one lower, a listing gone, or a
"more common here" ratio 0.1 different, since the national baseline moved.

Dec 12, 2026: the last 171 held venues went up (the Dec 10 and Dec 11 runs had not run), the same way as Dec 9:
taken out of `HELD`, then `finalize.py` and `fetch-nearby-places.py --only near-places`, 1,425 pages in all. They
cover 28 states (27 in CA, 19 each in NY and FL, 17 in TX); the most of one kind was 27 hospitals, then 22 airports,
21 malls, 20 museums and 19 race tracks. Each was checked again: none is within 0.3 miles of another page, and the
fewest places to eat around one is 20 (Martinsville Speedway). `held.py` is now empty, so the next run needs a new
wave, aimed first at the states with the fewest venue pages (WY 7, DE 8, RI 9, WV 9, AK, SD and MT 10 each).

Dec 12, 2026 wave (three new kinds, MLS and NWSL soccer stadiums, minor league ballparks and spring training
ballparks, and more of the earlier kinds in the states with the fewest pages: `venues.ALL6`):
`python3 extract_venues6.py`, then `python3 match.py wave6` (writes `matched-wave6.json`), then hand points in
`finalize.py`'s `FIX` for 16 venues whose best match was another building (Fifth Third Field matched the Dayton
ballpark of the same old name, Concord Hospital its Laconia campus; each point is the Overture record of the venue
itself), then `finalize.py` and
`fetch-nearby-places.py --only near-places`. Of 250 candidates, 200 went up across 44 states (12 each in FL and
SC, 10 in AZ; 4 to 7 in each of WY, DE, RI, WV, AK, SD, MT, ID and NE): 45 minor league ballparks, 38 hospitals,
31 attractions, 20 spring training ballparks, 20 malls, 19 soccer stadiums, 13 museums and 14 others, 1,625 pages
in all. Dropped: 20 with no Overture record of the venue itself (`venues.NOT6`; Harbor Park has only its light-rail
stop), 19 within 0.3 miles of another page (`NEAR6`; BMO Stadium beside the Coliseum), and 8 with fewer than 10
places to eat around them (`FEW6`; Wall Drug, Big Sky, Sugarbush, Winterthur). Three that passed every check, two in
FL and one in NY, the states with the most pages, wait in `held.py` for a later day.
The same day `fetch-nearby-places.py` began dropping schools, police offices, a heliport, a post office and a bank
branch that Overture files as restaurants (`BAD_NAME` and `NOT_PLACES`; the Dick's Sporting Goods Park page had named
the Bulk Mail Center Heliport in its description). Venue data was rebuilt with it, and the three such rows in the
September campus files (Arkansas Elementary School twice, near two Aurora campuses, and the Gettysburg Borough Police
Department) were removed by hand with their counts lowered.

Dec 13, 2026 wave (two new kinds, minor league hockey arenas where AHL and ECHL teams play and botanical gardens,
plus more of the earlier kinds in the states with the fewest pages: `venues.ALL7`): `python3 extract_venues7.py`,
then `python3 extract_venues7b.py`, a looser second pass for names the first one missed by punctuation or wording
(the C. M. Russell Museum, the Modell Performing Arts Center at the Lyric), then `python3 match.py wave7` (writes
`matched-wave7.json`), then hand points in `finalize.py`'s `FIX` for 88 venues whose best match was a lone record in
another town or another building of the same name (the Franklin Park Zoo matched the Stone Zoo's street in Stoneham,
Van Andel Arena matched DeVos Place's, Marshfield Medical Center its Beaver Dam clinic), each checked with
`python3 verify7.py` (a record of the venue itself within 0.2 km of the point: 88 of 88), then `finalize.py` and
`fetch-nearby-places.py --only near-places`. Of 509 candidates (after taking out the ones that already had a page),
411 passed every check and 200 went up across 34 states and DC (MD 12, MT 11, UT 10; WV, NM and LA 9 each; none in
CA, FL or TX): 25 hospitals, 23 each of museums, concert venues and malls, 20 botanical gardens, 19 airports, 13
college stadiums, 11 zoos, 10 hockey arenas and 33 others, 1,825 pages in all, and every state now has at least 19.
New hubs: `/near/minor-league-hockey-arenas` and `/near/botanical-gardens`. Picked the six venues the new hubs name,
then the states with the fewest venue pages, round-robin, each time the kind with the fewest picks, at most 25 of a
kind. Dropped: 40 with no Overture record of the venue itself to check a point against (`venues.NOT7`; several
hospitals have only a department, an emergency room or a pharmacy on file, and the Alaska State Museum matched only
in Sitka), 56 within 0.3 miles of another page or of one another (`NEAR7`; the Idaho Central Arena beside the Boise
Centre, the Brooklyn Botanic Garden beside the Brooklyn Museum, the Natural History Museum of Utah beside Red Butte
Garden), and 2 with fewer than 10 places to eat around them (`FEW7`; the Ark Encounter and Alyeska). The other 211
that passed wait in `held.py`, most in states that already have many pages (23 in MI, 11 in PA, 10 in WA). Short
names for 32 long ones went into `SHORT` so titles fit (Bergan Mercy, Fort McHenry, the Truman Library). Some akas
in `venues.py` that named a neighbor rather than the venue (the Carter Center for the Carter Library, the National
Portrait Gallery for the American Art Museum) were taken out, since a page lists its akas as "Other names".

Dec 14, 2026 wave (more of the earlier kinds, aimed at the states with the fewest venue pages: `venues.ALL8`):
`python3 extract_venues8.py`, then `python3 match.py wave8` (writes `matched-wave8.json`), then hand points in
`finalize.py`'s `FIX` for 11 venues whose best match was the wrong building or town (the Maine State House matched a
campaign office in Topsham, Mammoth Cave a Bowling Green record, United Hospital Center records in Lewisburg), each
checked with `python3 verify8.py` (a record of the venue itself within 0.2 km of the point: 23 of 23, with the twelve
below), then `finalize.py` and `fetch-nearby-places.py --only near-places`. Of 169 candidates (after taking out 14
that already had a page or had been dropped before), 143 passed every check. Dropped: 10 with no Overture record of
the venue itself to check a point against (`venues.NOT8`; Mendenhall Glacier's records sit a mile or more off, the
Perrine Bridge has only realtors on file), 8 within 0.3 miles of a page already up (`NEAR8`; the Rhode Island State
House beside Providence Place, Bally's Dover inside Dover Motor Speedway), and 8 with fewer than 10 places to eat
around them (`FEW8`; Glacier, Attitash, the Kentucky Horse Park, Bear Country USA, Reptile Gardens, Custer State Park,
Denali, and the North Carolina Aquarium at Fort Fisher, whose 10 listings hold one place twice: count distinct places,
not listings, when a venue is near the line). 200 went up across 40 states and DC, 117 from this wave and 83 held
from Dec 13 (VT 11; NE and KY 10 each; WY, AK, MI, SC and WA 9 each): 25 landmarks, 25 hospitals, 23 museums, 21
malls, 13 race tracks, 13 botanical gardens, 12 parks, 11 concert venues and 57 others, 2,025 pages in all, and every
state now has at least 24. Picked the states with the fewest venue pages first, round-robin, each time the kind with
the fewest picks, at most 25 of a kind; the other 26 wait in `held.py`. Short names for 16 long ones went into
`SHORT` so titles fit (Hildene, Mammoth Cave, Wyoming Territorial Prison). The same run moved twelve live pages to
the record of the venue itself, found by comparing each published point with the strongest same-name record in its
town (Harvard Stadium, E.A. Diddle Arena, the Arizona State Fairgrounds, Sanford USD Medical Center, CAMC General
Hospital, Renown Regional Medical Center, Augusta University Medical Center, the Spokane Convention Center, Goodyear
Ballpark, the Delaware Art Museum, Hagley and Garvan Woodland Gardens): same URLs, new nearby lists.

Dec 15, 2026 wave (more of the earlier kinds, aimed first at the 30 states with the fewest venue pages:
`venues.ALL9`): `python3 extract_venues9.py`, plus `extract_venues9b.py`, a looser name pass for venues whose record
goes by another name (the MAX in Meridian, the Chester Fritz, the Ameristar casinos, Kalahari, Queens' MarketPlace),
then `python3 match.py wave9` (writes `matched-wave9.json`), then hand points in `finalize.py`'s `FIX` for 43 venues
whose best match was something else or whose record came from the second pass, each checked with
`python3 verify9.py` (a record of the venue itself within 0.2 km of the point: 43 of 43; three Overture spellings that
are no name people use, such as Tupelo's arena under its old sponsor, sit in `verify9.py`'s `RECORD_NAMES` so they
stay off the page's "Other names"). Two venues took their current names (Mill Falls at the Lake, the Mercedes-Benz
Amphitheater in Tuscaloosa). Of 284 candidates (after taking out the ones that already had a page, were held or had
been dropped before), 229 passed every check. Dropped: 15 with no Overture record of the venue itself to check a
point against (`venues.NOT9`; Toomer's Corner has only Toomer's Drugs, Stamford Town Center's record sits 1.1 km
from the mall), 25 within 0.3 miles of a page already up or of a held venue (`NEAR9`; Bob Carpenter Center beside
Delaware Stadium, Merrill Auditorium beside the Old Port), and 15 with fewer than 10 places to eat around them
(`FEW9`; Yellowstone's Old Faithful, Devils Tower, Multnomah Falls, Carlsbad Caverns, Maui Ocean Center, and Crater
of Diamonds, whose 11 listings hold one address under two names). 200 went up across 42 states and DC, 154 from this
wave and 46 held from earlier days (MS 11, KS 10, IA and NJ 9 each): 25 landmarks, 25 museums, 25 hospitals, 23
concert venues, 22 malls, 22 casinos, 10 theme parks and 48 others, 2,225 pages in all, and every state now has at
least 27. Picked the states with the fewest venue pages first, round-robin, each time the kind with the fewest
picks, at most 25 of a kind; the other 75 wait in `held.py` with 111 from earlier days. Short names for 33 long ones
went into `SHORT` (NJPAC, the MAX, Sam Noble Museum) and town-suffixed slugs for 31 names other towns share
(`legion-field-birmingham`, `drake-stadium-des-moines`). The same run made `fetch-nearby-places.py` drop bread
makers' thrift stores ("Franz Bakery Outlet", 78 names in the data, all checked) and three snack and chocolate plants
filed as bakeries; 20 pages already up, and a few of the new ones, lost such listings.
