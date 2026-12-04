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

Then `scripts/fetch-nearby-places.py` builds `scripts/data/near-places.json` (the places around each venue)
and `scripts/make-near-pages.js` renders the pages. To add venues, add them to `venues.py` and run steps 3-5.

Dec 4, 2026 wave (college football stadiums, concert venues and theaters, and more airports, hospitals,
landmarks, malls, zoos, aquariums and museums: `venues.ALL4`): `python3 extract_venues4.py`, then
`python3 match.py wave4` (writes `matched-wave4.json`), then `python3 verify4.py` for the hand-entered points,
then `finalize.py`. Wallace Wade Stadium was dropped (Overture has no record of it to check a point against), and so
were the Gorge Amphitheatre and Alpine Valley Music Theatre (nothing, or 9 places, to eat within 4 miles).
