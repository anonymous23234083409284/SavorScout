"""Which of the places filed as bars are bars? The open check says a place is there and open, not what it is.

  python bars-sure.py BARS_OK DRINKS OTHER WEB_DIRS OUT

A place stays when its name says bar, pub, brewery and so on; or when a map record or an inspection vouches for it and its name is
not one that belongs to other businesses (a jeweler, a gas station, a state liquor store); or when only its own website vouches
for it and that site calls itself a bar or a restaurant. Writes OUT, the ids to leave out, which bars-near.py reads.
"""
import collections, glob, json, re, sys
import duckdb

SAYS = re.compile(r"(?i)\b(?:bars?|pubs?|tavern\w*|taps?|tap ?rooms?|tap ?house|brew\w*|ales?|ale ?house|beers?|bier\w*|biergarten|lounge|saloon|cantina|cocktails?|speakeasy|wines?|winery|vino|inn|sports? ?bar|grille?|cellars?|draft ?house|"
                  r"draught|public house|publick house|distiller\w*|whisk\w*|bourbon|tequila|mezcal\w*|gin|cider\w*|mead\w*|tiki|roadhouse|ice ?house|honky\w*|juke|hofbr\w*|gastropub|barrel ?house|keg|pint|martini|barcade|barroom|bar ?room|rathskeller|vineyards?|rooftop|billiards)\b")
FOOD = re.compile(r"(?i)\b(?:restaurants?|kitchen|bistro|eatery|cafe|café|steakhouse|wings|burgers?|pizza|bbq|menu|drinks|happy hour|nightclub|nightlife|live music)\b")
LD = {"BarOrPub", "Brewery", "Winery", "Distillery", "NightClub", "Restaurant", "FoodEstablishment", "CafeOrCoffeeShop"}
NOT = re.compile(r"(?i)\b(?:catering|mobile (?:bar|mixology)|dj|liquors?|wine (?:&|and) spirits|abc store|party rentals?|bartend\w*|academy|school|supply|plasma|recruiting|dance|yoga|salon|spa|church|hotel & suites)\b")


def main():
    ok, drinks, other, webs, out = sys.argv[1:6]; q = duckdb.connect(); q.execute("SET threads=6"); q.execute("SET memory_limit='4GB'")
    key = "lower(regexp_replace(name,'[^A-Za-z0-9]','','g'))"
    rows = q.execute(f"select id, name, ver, tax, {key}, onlist from '{ok}'").fetchall()
    q.execute("create table n(k varchar)"); q.executemany("insert into n values (?)", [(k,) for k in {r[4] for r in rows}])
    count = lambda f, more: dict(q.execute(f"select n.k, count(*) from n join (select {key} k from '{f}' where true {more}) p on p.k=n.k group by n.k").fetchall())
    elsewhere, bars = count(other, "and coalesce(status,'') not like '%closed'"), count(drinks, "")
    site = {}
    for d in webs.split(";"):
        for f in glob.glob(d + "/r*.jsonl"):
            for l in open(f, encoding="utf-8"):
                o = json.loads(l)
                if o.get("title") is None: continue
                kinds = {t for e in o.get("ld") or [] if isinstance(e, dict) for t in (e.get("@type") if isinstance(e.get("@type"), list) else [e.get("@type")]) if isinstance(t, str)}
                for i in o["ids"]: site[i] = (o["title"] or "", kinds)
    leave, why = [], collections.Counter()
    for i, n, ver, tax, k, onlist in rows:
        if onlist: continue
        says = SAYS.search(n)
        if NOT.search(n): leave.append(i); why["another kind of business by its name"] += 1; continue
        if says: continue
        a, b = elsewhere.get(k, 0), bars.get(k, 0)
        if a >= 20 and b < a * 0.03: leave.append(i); why["a name that belongs to other businesses"] += 1; continue
        if ver & 9: continue
        t, kinds = site.get(i, ("", set()))
        if not (kinds & LD or SAYS.search(t) or FOOD.search(t)): leave.append(i); why["nothing says it is a bar"] += 1
    json.dump(leave, open(out, "w", encoding="utf-8")); print(len(rows), "bars;", len(leave), "left out:", dict(why))
    name = {r[0]: r[1] for r in rows}; print(" | ".join(name[i] for i in leave[:: max(1, len(leave) // 60)]))


if __name__ == "__main__":
    main()
