# Situation cards

What each guide under `/what-to-eat/` shows besides its older text, one file per layout (the file name is the layout).
`scripts/lib/sit.js` reads them; `scripts/lib/sit-archetypes.js` decides the order for each layout.

    @slug                       a guide in data/situations*.js
    pick: question | button     the button above the fold
    h?: heading                 the decision list
    ? if this is you | then | guides
    h=: heading                 the comparison table
    cols: A | B | C | D | E     its columns, where "noise, getting in, the bill, order in seconds" do not fit
    = Place >guide | noise | getting a table | the bill | order in seconds
    note: sentence              something a reader has to know before trusting the page
    date: valentines            a holiday, so the page can say which day of the week it falls on

Counted from open listings, never written by hand:

    time: Sat 9:00 | heading | kinds       how many of each kind are open at that moment ("holiday 19:00" for the day in `date`)
    price: heading | low | kinds           which kinds call themselves $ (or "high", for $$$ and $$$$)
    seats: heading | kinds                 how many people the room holds, from Florida's inspection records
    book: heading | kinds                  how many say on their own site that they take bookings
    go: heading | sentence | what measure  pages with the most: `near:kind+kind w10`, `campus late`, `city sun`, `dish:pho`

Do not write amounts of money, statistics, medical promises, or claims about a real place here.
