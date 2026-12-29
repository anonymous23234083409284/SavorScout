# Dish cards

The judging table, the style comparison and the ordering mistakes for each guide under /food/ and /diet/, one file per
layout (the file name is the layout). `scripts/lib/dish-cards.js` reads them; `scripts/places/dish-stats.py` reads the
name patterns to find real places for each row.

    @slug ~names            a guide, and the words in a restaurant's name that mean it specializes in this
    ? check | good | bad    one row of "how to judge it": what to look at, a good sign, a reason to leave
    = style | what | when | names      one row of the comparison; `Style >slug` links to that guide; names is optional
    ! sentence              an ordering mistake
    & text                  what the sign may say instead (rare cuisines)

Names are matched as whole words, ignoring case and accents, with commas between alternatives. A name with a minus in
front (`-chicken wing`) rules a place out: use it where a common word would let in the wrong places.
