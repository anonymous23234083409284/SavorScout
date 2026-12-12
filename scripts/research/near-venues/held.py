"""Venues from venues.ALL5 and venues.ALL6 that were matched and checked (a point on the venue's own Overture record,
at least 10 places to eat around it, no other venue page within 0.3 miles) but held back for a later day, since at
most 200 new venue pages go up a day. To ship some, take their names out of HELD, re-run finalize.py and
fetch-nearby-places.py, and re-check the 0.3-mile rule against the pages that went up since.

Dec 9: 200 of the 371 went up (the states with the fewest venue pages first, round-robin, at most 25 of a kind).
Dec 12: the last 171 of ALL5 went up (28 states; the most of one kind was 27 hospitals). Of the 203 ALL6 venues that
passed every check, 200 went up; three from the states that already had the most venue pages wait for a later day.
"""
HELD = {"VyStar Ballpark", "Hammond Stadium", "NBT Bank Stadium"}
