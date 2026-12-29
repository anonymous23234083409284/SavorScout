"""Two slips that come with matching listings to a chain's own store list, put right in the table of places.

1. A chain's feed names each branch for where it is: "Ave Q" is a Dutch Bros, "State & Lake" a Potbelly and "Marietta 3, GA" an
   American Deli. On a page that says nothing, so a listing that came from the feed takes the chain's usual name.
2. The match also accepted a listing whose name begins with a branch's name: "Oxford Doughnut Shoppe" beside LaRosa's Oxford
   branch. The chain's list says nothing about that shop, so it loses the evidence, and the hours and features that came with
   it, and goes when nothing else shows it is open.

usage: chain-names.py <table.parquet> <folder with food, coffee and drinks.parquet> <out.parquet> [report only: 1]
"""
import collections, difflib, re, sys, unicodedata
import duckdb

TABLE, SRC, OUT = sys.argv[1:4]
DRY = len(sys.argv) > 4
c = duckdb.connect()
rows = c.execute(f"select id, name, brand, web, ver, street, city, reg from '{TABLE}' where onlist and brand is not null").fetchall()


def fold(s):
    if "Â" in (s or "") or "Ã" in (s or ""):
        try:
            s = s.encode("cp1252").decode("utf-8")
        except UnicodeError:
            pass
    s = (s or "").lower().replace("’", "'").replace("&", " and ")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


squash = lambda s: re.sub(r"[^a-z0-9]", "", fold(s))
site = lambda u: re.sub(r"^www\d?\.", "", re.sub(r"^https?://", "", (u or "").lower()).split("/")[0].split("?")[0])
# words that many places share, which do not make two names the same
PLAIN = set("""the and restaurant restaurants cafe coffee grill bar pizza company kitchen house of at in food foods inc llc express shop store
    cookies cookie pretzels pretzel noodles noodle american italian greek mexican hawaiian grilled sandwich sandwiches subs taco tacos burger burgers chicken
    bbq ice cream creamery donut donuts doughnut doughnuts bagel bagels street fish time frozen yogurt juice smoothie tea wings steak steakhouse seafood deli
    bakery one two city capital north south east west new old big little salad salads soup hot dogs dog drive fresh teriyaki sushi pub tap brass tavern
    world yard twin peaks square park plaza center centre mall town village""".split())
words = lambda s: {w for w in re.sub(r"[^a-z0-9 ]", " ", fold(s).replace("'", "")).split() if len(w) > 2 and w not in PLAIN}


def agrees(name, brand):
    """Whether a name is another way of writing the chain's."""
    a, z = squash(name), squash(brand)
    if not a or not z:
        return bool(re.search(r"[^\x00-\x7f]", name or ""))      # a name in another script says neither yes nor no
    if z in a or a in z or (z == "dairyqueen" and re.search(r"(?i)\bdq\b", name)) or words(name) & words(brand) or (len(z) >= 5 and a[:5] == z[:5]):
        return True
    return difflib.SequenceMatcher(None, a, z).ratio() >= 0.72


FOOD = re.compile(r"""(?ix)\b(?:pizz\w*|grille?|caf[eé]s?|coffee\w*|kitchen|restaurants?|bar|pub|tacos?|taqueria|burritos?|mexican|burgers?|bbq|barbe\w+|barbacoa|chicken|sushi|ramen|noodles?|thai|chinese|
    china|deli|delicatessen|baker(?:y|ies)|bagel\w*|donuts?|doughnuts?|sandwich\w*|subs?|cream(?:ery)?|yogurt|juice\w*|smoothies?|tea|boba|wings?|steaks?|steakhouse|seafood|fish|crabs?|oysters?|diner|bistro|
    brew\w*|tavern|cantina|pho|curry|indian|gyros?|greek|kabobs?|kebabs?|halal|pretzels?|cookies?|(?:cup)?cakes?|eatery|eats|cuisine|roast\w*|espresso|wine|taproom|lounge|saloon|cocina|pasta|trattoria|hibachi|
    teriyaki|poke|bowls?|salads?|soups?|waffles?|pancakes?|brunch|crepes?|creperie|gelato|candy|chocolate|shack|hot\ dogs?|wok|dumplings?|buffet|cocktails?|rotisserie|smokehouse|mocha|java|latte|snacks?|fries|
    fried|cheese|bread|toast|popcorn|menu)\b""")
# a company, a clinic or a shop next door, not a branch
FIRM = re.compile(r"(?i)\b(?:llc|inc|partners|lp|holdings|corp\w*|arnp|md|fragrances|candles|liquor|support center|ssc)\b")
# a chain's own addresses that serve nobody at the door
OFFICE = re.compile(r"(?i)\b(?:headquarters|corporate|training|test kitchen|catering kitchen|warehouse|distribution|commissary)\b")
SAY = {"capitalone": "Capital One Café", "potbelly": "Potbelly", "littlecaesars": "Little Caesars", "mooyah": "MOOYAH", "worldofbeer": "World of Beer", "rubios": "Rubio's Coastal Grill"}

src = {}
for f in ("food", "coffee", "drinks"):
    for i, feed in c.execute(f"select id, list_contains(list_transform(src, lambda e: e.dataset), 'AllThePlaces') from '{SRC}/{f}.parquet' where id in (select id from '{TABLE}' where onlist)").fetchall():
        src[i] = bool(feed)

seen = collections.Counter(squash(n) for n, in c.execute(f"select name from '{TABLE}'").fetchall())
usual, sites = collections.defaultdict(collections.Counter), collections.defaultdict(collections.Counter)
odd = []
for r in rows:
    b = squash(r[2])
    if agrees(r[1], r[2]):
        usual[b][r[1].strip()] += 1
        if r[3]:
            sites[b][site(r[3])] += 1
    else:
        odd.append(r)


def chain(brand):
    """The name most of the chain's own listings go by; the brand itself when the feed only gives places."""
    b = squash(brand)
    top = [n for n, k in usual[b].most_common(1) if k >= 3]
    return SAY.get(b) or (top[0] if top else re.sub(r"\s+(?:Singapore|Kuwait|USA|Vancouver)$", "", brand.strip()))


def own(r):
    s, b = site(r[3]), squash(r[2])
    return bool(s) and (sites[b][s] >= 3 or b[:7] in re.sub(r"[^a-z0-9]", "", s))


rename, unproven, left, office = {}, [], [], []
for r in odd:
    i, name, brand = r[:3]
    if OFFICE.search(name) and src.get(i):
        office.append(r)
    elif not squash(name) or re.fullmatch(r"(?i)pizza takeout.*", name.strip()):
        rename[i] = chain(brand)
    elif seen[squash(name)] >= 12:       # another chain, sharing the counter
        left.append(r)
    elif src.get(i):
        rename[i] = chain(brand)
    elif own(r) and not FIRM.search(name):
        if FOOD.search(name):
            left.append(r)
        else:
            rename[i] = chain(brand)
    else:
        unproven.append(r)

# "Starbucks - 471 Broadway", "Cookout Alpharetta, GA", "Carrabba's Italian Grill - Airport": the chain, then which branch
trim = {}
for r in rows:
    if r[0] in rename or not agrees(r[1], r[2]):
        continue
    n, short = (r[1] or "").strip(), chain(r[2])
    if re.search(r"(?i)\b(?:coming|opening)\b", n):      # not open yet, which the name still has to say
        continue
    if len(squash(short)) < 4 or squash(n) == squash(short) or not fold(n).startswith(fold(short)):
        continue
    rest = n[len(short):] if len(fold(n)) == len(n) else ""
    town, st = (r[6] or "").strip().lower(), re.sub(r"^US-", "", r[7] or "")
    if not re.match(r"[\s,–—|:@(-]", rest) or re.search(r"(?i)\b(?:express|catering|kiosk|cantina|kitchen|bar|grill|bakery|creamery|fresh|market|to go|now|reserve|roastery|juice|coffee|cafe|pizza|tap|house|food truck|& |and )", rest.split(" - ")[0] if rest.startswith(" ") and not rest.startswith(" -") else ""):
        continue
    if re.match(r"\s*[-–—|:@(,]", rest) or (len(town) > 3 and town in rest.lower()) or re.search(r",\s*" + (st or "ZZ") + r"\b", rest) or re.match(r"(?i)\s+(?:at|in|of|on|near)\s", rest) or re.match(r"\s+#?\d+\b", rest):
        trim[r[0]] = short

if __name__ == "__main__":
    by = collections.Counter((rename[r[0]], r[2]) for r in odd if r[0] in rename)
    print("on a chain's list", len(rows), "under another name", len(odd), "| renamed", len(rename), "| not that chain", len(unproven), "of which nothing else shows open", sum(1 for r in unproven if not r[4] & ~2), "| left", len(left), "| offices", len(office), "| branch cut off the name", len(trim))
    if DRY:
        print("RENAMED TO:", by.most_common(90))
        print("LEFT:", collections.Counter((r[1], r[2]) for r in left).most_common(70))
        print("NOT THAT CHAIN:"); print("\n".join(f"  {r[2]} | {r[1]} | {r[5]} | {r[6]} | {site(r[3])} | {r[4]}" for r in unproven[::max(1, len(unproven) // 60)][:60]))
        print("RENAMED, with a food word:"); L = [r for r in odd if r[0] in rename and FOOD.search(r[1]) and not r[1].startswith("Pizza Takeout")]
        print(len(L)); print("\n".join(f"  {rename[r[0]]} <- {r[1]} | {r[5]} | {r[6]} | {site(r[3])} | {r[4]} feed {src.get(r[0])}" for r in L[::max(1, len(L) // 60)][:60]))
        print("OFFICES:", [(r[2], r[1], r[5]) for r in office])
        name = {r[0]: r for r in rows}; T = list(trim.items())
        print("BRANCH CUT OFF:", collections.Counter(v for v in trim.values()).most_common(25)); print("\n".join(f"  {v} <- {name[k][1]} | {name[k][6]}" for k, v in T[::max(1, len(T) // 90)][:90]))
        print("LEFT WITH MORE AFTER THE NAME:"); L = [r for r in rows if r[0] not in trim and r[0] not in rename and agrees(r[1], r[2]) and len(squash(chain(r[2]))) > 3 and squash(r[1]).startswith(squash(chain(r[2]))) and squash(r[1]) != squash(chain(r[2]))]
        print(len(L)); print(collections.Counter(r[1] for r in L).most_common(60)); print([r[1] for r in L[::max(1, len(L) // 60)][:60]])
        print("RENAMED, not from the feed:"); print("\n".join(f"  {rename[r[0]]} <- {r[1]} | {r[5]} | {r[6]} | {site(r[3])} | {r[4]}" for r in odd if r[0] in rename and not src.get(r[0])))
        sys.exit()
    c.execute("create table n(id varchar, name varchar)"); c.executemany("insert into n values(?, ?)", list({**trim, **rename}.items()))
    c.execute("create table x(id varchar)"); c.executemany("insert into x values(?)", [(r[0],) for r in unproven])
    c.execute("create table o(id varchar)"); c.executemany("insert into o values(?)", [(r[0],) for r in office] or [("",)])
    c.execute(f"""copy (select t.* replace (coalesce(n.name, t.name) as name, case when x.id is null then t.brand end as brand, case when x.id is null then t.ver else t.ver & ~2 end as ver,
        case when x.id is null then t.hours else '' end as hours, case when x.id is null then t.flags else t.flags & 40 end as flags, t.onlist and x.id is null as onlist)
        from '{TABLE}' t left join n using(id) left join x on x.id = t.id where (x.id is null or (t.ver & ~2) <> 0) and t.id not in (select id from o)) to '{OUT}' (format parquet, compression zstd)""")
    print("rows", c.execute(f"select count(*), count(distinct id) from '{OUT}'").fetchone(), "of", c.execute(f"select count(*) from '{TABLE}'").fetchone()[0])
