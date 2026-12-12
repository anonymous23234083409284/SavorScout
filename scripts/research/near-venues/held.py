"""Venues from venues.ALL5 that were matched and checked (a point on the venue's own Overture record, at least
10 places to eat around it, no other venue page within 0.3 miles) but held back for a later day, since at most
200 new venue pages go up a day. To ship some, take their names out of HELD, re-run finalize.py and
fetch-nearby-places.py, and re-check the 0.3-mile rule against the pages that went up since.

Dec 9: 200 of the 371 went up (the states with the fewest venue pages first, round-robin, at most 25 of a kind).
Dec 12: the last 171 went up (28 states; the most of one kind was 27 hospitals). None are held now.
"""
HELD = set()
