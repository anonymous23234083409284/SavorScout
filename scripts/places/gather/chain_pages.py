"""The store pages of chain branches that are not on their chain's own list.

  python chain_pages.py targets TABLE REPORT WEB      REPORT is what "one_store.py TABLE DATA REPORT show" writes; makes WEB/t0.jsonl, t1.jsonl ...
  python web_check.py WEB 0 40 3   (then 1, 2 ... one after the other: each shard may hold more pages of the same site)
  python chain_pages.py read WEB OUT                  OUT: listing id -> "open" or "gone", for DATA/chain_pages.json

  python chain_pages.py lone TABLE WEB                the same for branches that only a map record speaks for, of chains with no store
  python chain_pages.py second TABLE WEB WEB2         list to be on (Jersey Mike's, Baskin-Robbins, Cracker Barrel). A dead link is no proof
  python web_check.py WEB2 0 40 5                     here: Corner Bakery renamed ten pages of open shops. So WEB2 asks the site's page for
  python chain_pages.py read WEB OUT strict WEB2 TABLE   the town and its list of shops as well; for DATA/lone_pages.json
  python chain_pages.py apply TABLE LONE OUT          takes those with a dead page off; an open one's own page is its proof from then on

A listed branch's page names its street. A closed one's is missing, says so, or leads to the directory: on Dec 29, 2026, 83% of the
listed branches read as a control showed their own door and 18% of the others did. Subway was the exception, with four of five
off-list branches still up, so its list has gaps. A site is only believed when the control branches show their door on it.
"""
import collections, glob, json, os, random, re, sys

host = lambda u: re.sub(r"^www\.", "", re.sub(r"^https?://", "", u).split("/")[0].split("?")[0].lower())
path = lambda u: re.sub(r"^https?://[^/]+/?", "", u or "").split("?")[0].strip("/")
clean = lambda u: re.sub(r"([?&])(utm_[^=&]+|y_source|fbclid|gclid|cid|olonwp)=[^&#]*", "", u).rstrip("?&")
# pages drawn in the browser, which say nothing to a reader, and sites that turn one away
SKIP = re.compile(r"facebook|instagram|youtube|google|yelp|doordash|ubereats|grubhub|opentable|^order\.|dunkindonuts|dutchbros|toasttab|linktr|starbucks|littlecaesars|burgerking|bk\.com|panerabread|"
                  r"redlobster|popeyes|wingstop|captainds|arbys|wafflehouse")
CONTROL, SHARD = 6, 80
WHOLE = ("/locations", "/locations/", "/locations/all", "/our-locations", "/store-locator", "/")      # where a site lists its shops


def targets(table, report, web):
    J = json.load(open(report, encoding="utf-8"))
    lone = {a[0] for a in J["alone"] + J["spared"]}
    not_sure = lone | set(J["off"]) | {a for a, _ in J["join"]}
    shard(table, web, lambda r: r[0] in lone and not r[7] & 5, lambda r: r[6] and r[0] not in not_sure)


def lone(table, web):
    """A name with five or more branches, and nothing but the map for this one. The control: branches an inspector, a store list
    or the reading of their own website speaks for."""
    import duckdb
    squash = lambda n: re.sub(r"[^a-z0-9]", "", n.lower())
    names = collections.Counter(squash(n) for n, in duckdb.connect().execute(f"select name from '{table}'").fetchall())
    shard(table, web, lambda r: r[7] == 8 and names[squash(r[1])] >= 5, lambda r: r[7] & 7 and names[squash(r[1])] >= 5)


def shard(table, web, asked, known):
    import duckdb
    random.seed(1)
    os.makedirs(web, exist_ok=True)
    by = collections.defaultdict(lambda: ([], []))
    for r in duckdb.connect().execute(f"select id,name,street,phone,web,zip,onlist,ver from '{table}' where web<>'' order by id").fetchall():
        if len(path(r[4])) >= 6 and not SKIP.search(host(r[4])):
            if asked(r):
                by[host(r[4])][0].append(r)
            elif known(r):
                by[host(r[4])][1].append(r)
    shards, control = collections.defaultdict(list), []
    for h, (a, b) in by.items():
        if not a:
            continue
        b = random.sample(b, min(CONTROL, len(b)))
        control += [r[0] for r in b]
        for n in range(0, len(a) + len(b), SHARD):
            u = {}
            for r in (b + a)[n:n + SHARD]:
                num = re.match(r"\s*(\d+)", r[2] or "")
                u.setdefault(clean(r[4]), []).append([r[0], r[1], re.sub(r"\D", "", r[3] or "")[-10:], num[1] if num else "", re.sub(r"^\s*\d+[A-Za-z]?(-\d+)?\s+", "", (r[2] or "").lower())[:40], r[5]])
            shards[n // SHARD].append({"h": h, "d": 0, "u": sorted(u.items())})
    for k, L in shards.items():
        with open(f"{web}/t{k}.jsonl", "w", encoding="utf-8") as f:
            f.writelines(json.dumps(x, ensure_ascii=False) + "\n" for x in L)
    json.dump(control, open(f"{web}/control.json", "w"))
    print("sites", sum(1 for a, _ in by.values() if a), "pages", {k: sum(len(x["u"]) for x in L) for k, L in shards.items()}, "of listed branches", len(control))


# where a link leads to a page that is not the chain's own
NOT_OWN = re.compile(r"ezcater|city-data|smorefood|chowbus|hungerrush|olo\.com|groupon|yahoo\.|twitter|tiktok|^x\.com|^bit\.ly|tripadvisor|foursquare|mapquest|pinterest|linkedin|clover\.com|seamless|postmates|\.menu|menupix|allmenus|beyondmenu|slicelife|yellowpages|loc8")


GENERAL = re.compile(r"(?i)^(?:|[a-z]{2}|index.*|default.*|home|menus?|order(?:-online)?|unnamed|contact(?:-us)?|about(?:-us)?|.*\b(?:our-)?(?:locations?|stores?|restaurants?|locator|directory|find-(?:a-)?\w+|find-us|us|usa|united-states))(?:\.\w+)?$")
slug = lambda p: {w for w in re.split(r"[^a-z0-9]+", p.lower()) if len(w) >= 4 and not re.fullmatch(r"locations?|stores?|restaurants?|html|menus?", w)}


def left(u, fu):
    """A link to one branch's page that ends at the front page, a directory or another branch: the branch is off the site.
    "san-diego-ca-convoy" that became "convoy-san-diego-ca" is not."""
    a, b = path(u).split("#")[0].strip("/"), path(fu).split("#")[0].strip("/")
    if GENERAL.match(a.split("/")[-1]) or a.lower() == b.lower():
        return False
    return a.lower().startswith(b.lower() + "/") or GENERAL.match(b.split("/")[-1]) is not None or not slug(a) & slug(b)


def lines(table):
    """Every listing with a website: id, name, street, phone, link, ZIP, town, state, evidence, on a store list."""
    import duckdb
    return {r[0]: r for r in duckdb.connect().execute(f"select id,name,street,phone,web,zip,lower(city),reg,ver,coalesce(onlist,false) from '{table}' where web<>'' order by hash(id)").fetchall()}


def above(u):
    """The pages above a branch's page: its town's, its state's."""
    out, end = [], ".html" if u.endswith(".html") else "/"
    while u.count("/") > 3:
        u = u.rsplit("/", 1)[0]
        out.append(u + end)
    return out


def second(table, web, web2):
    """For each dead link: the pages above it and the site's list of shops. Known branches of the same site go along, those of the
    same town and state first: a page that shows none of them is no list. The town pages of five known branches show whether the
    site has such pages at all."""
    os.makedirs(web2, exist_ok=True)
    seen, verdict, control = read(web, os.devnull, "strict")
    R, link = lines(table), lambda r: clean(r[4]).split("?")[0].split("#")[0].rstrip("/")
    refused = {r["h"] for p in glob.glob(f"{web}/r*.jsonl") for r in map(json.loads, open(p, encoding="utf-8")) if r.get("st") in (401, 403, 429) or r.get("e") == "norobots"}
    dead = sorted(i for i, v in verdict.items() if v == "gone" and seen[i][0] not in refused)      # a site that turned the reader away is left alone
    known = collections.defaultdict(list)
    for r in R.values():
        if r[0] not in verdict and r[8] & 7 or verdict.get(r[0]) == "open":
            known[host(r[4])].append(r)

    def line(r):
        num = re.match(r"\s*(\d+)", r[2] or "")
        return [r[0], r[1], re.sub(r"\D", "", r[3] or "")[-10:], num[1] if num else "", re.sub(r"^\s*\d+[A-Za-z]?(-\d+)?\s+", "", (r[2] or "").lower())[:40], r[5]]
    out, ask = collections.defaultdict(lambda: collections.defaultdict(dict)), {}
    for i in dead:
        r = R[i]
        h, up = host(r[4]), above(link(r))
        near = [k for k in known[h] if k[6:8] == r[6:8]][:6] + [k for k in known[h] if k[7] == r[7]][:12]
        whole = [re.match(r"https?://[^/]+", r[4])[0] + x for x in WHOLE]
        ask[i] = [up, whole]
        for a in up + whole:
            out[h][a].update({k[0]: line(k) for k in near + [r]})
    town = collections.defaultdict(list)
    for h in list(out):
        deep = collections.Counter(link(R[i]).count("/") for i in dead if host(R[i][4]) == h).most_common(1)[0][0]
        for k in [k for k in known[h] if link(k).count("/") == deep and deep > 4][:5]:
            town[h].append([k[0], above(link(k))[0]])
            out[h][above(link(k))[0]][k[0]] = line(k)
        for L in out[h].values():
            L.update({k[0]: line(k) for k in known[h][:25]})
    for k in range(max((len(U) - 1) // SHARD + 1 for U in out.values())):
        with open(f"{web2}/t{k}.jsonl", "w", encoding="utf-8") as f:
            for h, U in out.items():
                part = [[u, list(L.values())] for u, L in U.items()][k * SHARD:(k + 1) * SHARD]
                if part:
                    f.write(json.dumps({"h": h, "d": 0, "u": part}, ensure_ascii=False) + "\n")
    to = {i: r["fu"] for p in glob.glob(f"{web}/r*.jsonl") for r in map(json.loads, open(p, encoding="utf-8")) if r.get("st") == 200 for i in r["ids"] if i in ask and path(r["fu"]).lower() != path(r["u"]).lower()}
    json.dump({"ask": ask, "town": town, "to": to}, open(f"{web2}/ask.json", "w"))
    print("dead links", len(dead), "sites", len(out), "pages to ask", sum(map(len, out.values())))


def listed(table, web2):
    """What is to be believed of the dead links: listing -> ("open" | "gone", why). Those it leaves out need a pair of eyes: look
    at the chain's site and put them into WEB2/by_eye.json, listing -> "open" or "gone". One nothing speaks for is "gone"."""
    J, R, page = json.load(open(f"{web2}/ask.json")), lines(table), {}
    for p in glob.glob(f"{web2}/r*.jsonl"):
        for ln in open(p, encoding="utf-8"):
            r = json.loads(ln)
            if "u" in r:
                page[r["u"]] = r
    here = lambda r: r is not None and r.get("st") == 200 and r.get("e") is None
    stays = lambda r: here(r) and path(r["fu"]).lower() == path(r["u"]).lower()
    shown = lambda r: {x[0] for x in r.get("ok") or [] if x[1] or x[2]}
    on = collections.defaultdict(lambda: [0, 0])
    for r in R.values():
        on[host(r[4])][0] += r[9]
        on[host(r[4])][1] += 1
    towns = {h: sum(stays(page.get(u)) and i in shown(page[u]) for i, u in L) for h, L in J["town"].items()}
    says = {}
    for i, (up, whole) in J["ask"].items():
        r, h = R[i], host(R[i][4])
        P = [(u, page[u]) for u in up + whole if here(page.get(u))]
        to = J["to"].get(i, "")
        if any(i in {x[0] for x in q.get("ok") or [] if x[2]} for _, q in P):
            says[i] = "open", "on the site's list"
        elif on[h][0] >= 15 and on[h][0] >= .8 * on[h][1]:
            says[i] = "gone", "nor on the chain's store list"
        elif to and not GENERAL.match(path(to).split("/")[-1]) and path(to).count("/") == path(r[4]).count("/") and path(to).split("/")[:-1] == path(r[4]).split("/")[:-1]:
            says[i] = "gone", "forwards to another branch, " + path(to)
        elif towns.get(h, 0) >= 3 and up and not stays(page.get(up[0])) and page.get(up[0]) is not None and page[up[0]].get("e") is None:
            says[i] = "gone", "no page for the town"
        else:
            for u, q in P:
                K = [R[x[0]] for x in q.get("ok") or [] if x[0] != i and x[0] not in J["ask"]]
                got = shown(q)
                part = lambda L: (sum(k[0] in got for k in L), len(L))
                town, state, every = part([k for k in K if k[6:8] == r[6:8]]), part([k for k in K if k[7] == r[7]]), part(K)
                full = lambda n, least: n[0] >= least and n[0] >= .6 * n[1]
                if stays(q) and u in up and (full(town, 1) or full(state, 1)) or every[0] >= 3 and every[0] >= .8 * every[1]:
                    says[i] = "gone", f"not among {every[0]} of {every[1]} on {u}"
                    break
    if os.path.exists(f"{web2}/by_eye.json"):
        says.update({i: (v, "read by eye") for i, v in json.load(open(f"{web2}/by_eye.json")).items() if i in J["ask"]})
    return says


def read(web, out, strict="", web2="", table=""):
    """strict: with no list to say a branch is missing, a page counts as gone when it is dead or leads back to the front page, and
    only on a site whose pages do show their doors: two or more of the control's and 60 in 100 of them, or 60 in 100 of ten pages
    or more. One that stays up without the address (Kura's in San Diego) says nothing."""
    control, num, seen = set(json.load(open(f"{web}/control.json"))), {}, {}
    for p in glob.glob(f"{web}/t*.jsonl"):
        for ln in open(p, encoding="utf-8"):
            num.update({x[0]: x[3] for _, L in json.loads(ln)["u"] for x in L})
    for p in glob.glob(f"{web}/r*.jsonl"):
        for ln in open(p, encoding="utf-8"):
            r = json.loads(ln)
            title, ok = str(r.get("title") or ""), {x[0]: x for x in (r.get("ok") or [])}
            for i in r.get("ids") or []:
                i = i if isinstance(i, str) else i[0]
                q, there = ok.get(i), r.get("st") == 200 and r.get("e") is None
                moved = there and path(r.get("fu")).lower() != path(r.get("u")).lower() and num.get(i) and not re.search(rf"(?<!\d){num[i]}(?!\d)", path(r["fu"]))
                if r.get("st") in (404, 410) or r.get("e") in (404, 410):
                    v = "gone" if not strict or not GENERAL.match(path(r.get("u")).split("#")[0].strip("/").split("/")[-1]) else "elsewhere"
                elif not there:
                    v = "unread"
                elif re.search(r"(?i)\bclosed\b", title) or re.search(r"in\s+at\s+\|", title):       # "Five Guys - CLOSED USC", "Fast Food in  at  | McDonald's"
                    v = "gone"
                elif r["h"] == "mcdonalds.com" and re.search(r" at \S+.*\|", title) or q and (q[1] or q[2]) and not moved or strict and q and q[2]:
                    v = "open"
                else:
                    v = "moved" if moved and (not strict or left(r["u"], r["fu"])) else "elsewhere"
                seen[i] = (r["h"], v if strict or v != "moved" else "elsewhere")
    sure = collections.defaultdict(collections.Counter)
    for i in control & set(seen):
        sure[seen[i][0]][seen[i][1]] += 1
    good = {h for h, c in sure.items() if c["open"] >= 2 and c["open"] >= .6 * (c["open"] + c["elsewhere"] + c["gone"])}
    verdict = {i: "gone" if v == "elsewhere" else v for i, (h, v) in seen.items() if i not in control and v != "unread" and (v != "elsewhere" or h in good)}
    if strict:
        every = collections.defaultdict(collections.Counter)
        for h, v in seen.values():
            every[h][v] += v != "unread"
        rate = lambda c: c["open"] / max(1, c["open"] + c["elsewhere"] + c["moved"] + c["gone"])
        def shows(h, share):
            return sure[h]["open"] >= 2 and rate(sure[h]) >= share or sum(every[h].values()) >= 10 and rate(every[h]) >= share
        verdict = {i: "gone" if v == "moved" else v for i, (h, v) in seen.items() if i not in control and v in ("open", "gone", "moved") and not NOT_OWN.search(h) and (v == "open" or shows(h, .6))}
    if web2:
        says = {i: v for i, (v, _) in listed(table, web2).items()}
        left_out = [i for i, v in verdict.items() if v == "gone" and i not in says]
        verdict = {i: says.get(i, v) for i, v in verdict.items() if v == "open" or i in says}
        print("dead links with no answer yet, for by_eye.json:", len(left_out))
    if out != os.devnull:
        json.dump({"verdict": verdict, **posted(web)} if strict else verdict, open(out, "w"), indent=0)
    print("read", len(seen), "control", dict(collections.Counter(seen[i][1] for i in control & set(seen))), "| off the list", dict(collections.Counter(verdict.values())), "| nothing to go by", sum(1 for i in seen if i not in control and i not in verdict))
    return seen, verdict, control


def posted(web):
    """The hours, price range and bookings the pages post, for branches whose door or phone number they show. Of 404 branches with
    hours on file, 381 had the same week here. A page that says round the clock is not believed (Baskin-Robbins inside a Dunkin')."""
    import hours as H, web_read
    week, price, book = {}, {}, []
    for p in sorted(glob.glob(f"{web}/t*.jsonl")):
        k = re.search(r"t(\d+)\.jsonl$", p)[1]
        own = {x[0] for ln in open(p, encoding="utf-8") for t in [json.loads(ln)] if not NOT_OWN.search(t["h"]) for _, L in t["u"] for x in L}
        for i, o in (web_read.job((web, k)).items() if os.path.exists(f"{web}/r{k}.jsonl") else ()):
            if i in own and o.get("ok"):
                w = H.enc(o.get("w")) if o.get("w") else ""
                if w and "0-96" not in w.split(","):
                    week[i] = w
                if o.get("price"):
                    price[i] = o["price"]
                if o.get("book"):
                    book.append(i)
    return {"hours": week, "price": price, "book": book}


def apply(table, lone, out):
    import duckdb
    c = duckdb.connect()
    J = json.load(open(lone, encoding="utf-8"))
    for k in ("open", "gone"):
        c.execute(f'create table "{k}" as select unnest(?::varchar[]) id', [[i for i, x in J["verdict"].items() if x == k]])
    for k, t in (("hours", "varchar"), ("price", "int")):
        c.execute(f"create table p_{k} as select unnest(?::varchar[]) id, unnest(?::{t}[]) x", [list(J[k]), list(J[k].values())])
    c.execute("create table book as select unnest(?::varchar[]) id", [J["book"]])
    has = lambda f: c.execute(f"select count(*), count(distinct id), sum((hours<>'')::int), sum((price>0)::int), sum((flags&8>0)::int) from '{f}'").fetchone()
    a = has(table)
    n = c.execute(f"select sum((ver=8 and id in (select id from gone))::int), sum((ver=8 and id in (select id from open))::int) from '{table}'").fetchone()
    c.execute(f"""copy (select f.* replace (case when ver=8 and f.id in (select id from open) then ver|4 else ver end as ver, case when f.hours='' then coalesce(h.x,'') else f.hours end as hours,
                               case when f.price=0 then coalesce(p.x,0) else f.price end as price, case when f.id in (select id from book) then f.flags|8 else f.flags end as flags)
                        from '{table}' f left join p_hours h on h.id=f.id left join p_price p on p.id=f.id where not (ver=8 and f.id in (select id from gone))) to '{out}' (format parquet, compression zstd)""")
    b = has(out)
    assert b[0] == b[1] == a[0] - n[0], (a, b, n)
    print("table", a[0], "->", b[0], "| page gone", n[0], "| page up", n[1], "| with hours", a[2], "->", b[2], "| price", a[3], "->", b[3], "| bookings", a[4], "->", b[4])


if __name__ == "__main__":
    dict(targets=targets, lone=lone, read=read, second=second, apply=apply)[sys.argv[1]](*sys.argv[2:])
