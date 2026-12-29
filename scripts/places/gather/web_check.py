"""Reads each listed restaurant's own website once and records what it says:
is it up, does it carry this address or phone number, does it say it has
closed, and which opening hours and price range it publishes.

Polite by design: robots.txt is read first and obeyed, one request at a time
per site with a pause between them, a plain honest client name, no retries
against a site that refuses, and nothing is done to get round a block.

  python web_check.py <folder> <shard> <concurrency> <minutes>
"""
import asyncio, json, os, re, socket, sys, time
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import aiohttp
import aiodns
from aiohttp.abc import AbstractResolver
from selectolax.lexbor import LexborHTMLParser as HTMLParser

DIR, SHARD, CONC, MINUTES = sys.argv[1], sys.argv[2], int(sys.argv[3]), float(sys.argv[4])
UA = "Mozilla/5.0 (compatible; open-data-reader/1.0)"
HEAD = {"User-Agent": UA, "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "Accept-Language": "en-US,en;q=0.8"}
MAX = 700_000
SRC, OUT = f"{DIR}/t{SHARD}.jsonl", f"{DIR}/r{SHARD}.jsonl"
T0 = time.time()

CLOSED = re.compile(r"(?i)(permanently closed|closed permanently|closed (?:our|its|their) doors|(?:we have|we've|has|have) (?:now )?(?:permanently )?closed"
                    r"(?: down| for good| after| our)|closed for good|no longer (?:open|in business|operating)|out of business|last day of (?:service|business|operation)"
                    r"|(?:is|are) now closed(?: permanently|\.|!| after)|thank you for \d+ (?:wonderful |great |amazing )?years)")
PARKED = re.compile(r"(?i)(domain (?:name )?(?:is|may be) for sale|buy this domain|this domain (?:is|has been) (?:parked|registered|expired)|domain (?:has )?expired|"
                    r"parked (?:free|domain)|hugedomains|sedoparking|afternic|dan\.com|website (?:is )?(?:coming soon|no longer available)|account (?:has been )?suspended|"
                    r"site (?:is )?not (?:published|found|available)|future home of|default web ?(?:site )?page|welcome to nginx|index of /)")
GAMBLE = re.compile(r"(?i)(slot gacor|situs (?:judi|slot)|togel|casino online|bandar (?:slot|judi)|viagra|essay writing)")
DAY = r"(?:mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?s?\b|\bdaily\b|every ?day|7 days|weekdays?|weekends?|open 24|24 hours|24/7"
TIME = r"\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\bnoon\b|\bmidnight\b|\d{1,2}:\d{2}"
KEEP = re.compile(rf"(?i)({DAY}|{TIME}|\bclosed\b|\b(?:coming|opening) soon\b|\bhours\b|happy hour|\breserv|\bwalk[- ]?ins?\b|kitchen)")
NEXT = re.compile(r"(?i)(hours|location|contact|visit|find[- ]us|directions|about)")
LD_TYPES = re.compile(r"(?i)(restaurant|food|cafe|coffee|bakery|bar|brewery|winery|icecream|localbusiness|store|organization|place)")
LD_KEEP = ("@type", "name", "address", "telephone", "openingHours", "openingHoursSpecification", "priceRange", "servesCuisine",
           "acceptsReservations", "geo", "permanentlyClosed", "specialOpeningHoursSpecification")


def nodes(x, depth=0):
    if depth > 6:
        return
    if isinstance(x, list):
        for y in x[:80]:
            yield from nodes(y, depth + 1)
    elif isinstance(x, dict):
        if "@type" in x or "openingHours" in x or "openingHoursSpecification" in x:
            yield x
        for k in ("@graph", "department", "location", "subOrganization", "mainEntity", "itemListElement", "item", "containsPlace", "branchOf", "about", "provider"):
            if k in x and isinstance(x[k], (dict, list)):
                yield from nodes(x[k], depth + 1)


def digest(html, listings):
    tree = HTMLParser(html)
    lds = []
    for s in tree.css('script[type="application/ld+json"]')[:25]:
        t = (s.text(deep=True) or "").strip()
        try:
            data = json.loads(t, strict=False)
        except Exception:
            try:
                data = json.loads(re.sub(r",\s*([}\]])", r"\1", re.sub(r"[\x00-\x1f]", " ", t)), strict=False)
            except Exception:
                continue
        for n in nodes(data):
            ty = " ".join(n["@type"]) if isinstance(n.get("@type"), list) else str(n.get("@type", ""))
            if LD_TYPES.search(ty) and any(k in n for k in ("address", "openingHours", "openingHoursSpecification", "telephone", "priceRange")):
                lds.append({k: n[k] for k in LD_KEEP if k in n})
    title = tree.css_first("title")
    title = (title.text() or "").strip()[:160] if title else ""
    tels = {re.sub(r"\D", "", a.attributes.get("href") or "")[-10:] for a in tree.css('a[href^="tel:"]')}
    links = []
    for a in tree.css("a[href]")[:400]:
        href, tx = a.attributes.get("href") or "", (a.text() or "").strip()[:60]
        if NEXT.search(href) or NEXT.search(tx):
            links.append((href, tx))
    for n in tree.css("script,style,noscript,svg,template"):
        n.decompose()
    text = tree.body.text(separator="\n", strip=True) if tree.body else ""
    text = text[:160_000]
    low = text.lower()
    digits = re.sub(r"\D", "", low)
    flat = re.sub(r"[^a-z0-9]", "", low + title.lower())
    lines, size, prev = [], 0, ""
    for ln in low.split("\n"):
        ln = ln.strip()
        if ln and ln != prev and len(ln) < 260 and KEEP.search(ln):
            lines.append(ln)
            size += len(ln) + 1
            if size > 5000:
                break
        prev = ln
    ok = []
    for i, name, phone, house, street, zp in listings:
        ph = bool(phone) and len(phone) == 10 and (phone in tels or phone in digits)
        w = re.split(r"\s+", re.sub(r"^(n|s|e|w|north|south|east|west|ne|nw|se|sw)\.?\s+", "", street or ""))[0]
        ad = bool(house and w) and re.search(rf"\b{re.escape(house)}\b.{{0,24}}?\b{re.escape(w[:12])}", low, re.S) is not None
        nm = re.sub(r"[^a-z0-9]", "", name.lower())
        ok.append([i, int(ph), int(ad), int(bool(zp) and zp in low), int(len(nm) >= 4 and nm in flat)])
    m = CLOSED.search(low)
    return {"title": title, "ld": lds[:30], "tx": "\n".join(lines), "ok": ok, "len": len(low),
            "closed": low[max(0, m.start() - 90):m.end() + 90].replace("\n", " ") if m else "",
            "parked": bool(len(low) < 6000 and (PARKED.search(low) or PARKED.search(title))), "spam": bool(GAMBLE.search(low[:20000] + title))}, links


async def fetch(ses, url):
    async with ses.get(url, headers=HEAD, allow_redirects=True, max_redirects=6) as r:
        ct = r.headers.get("Content-Type", "")
        buf = b""
        if r.status < 400 and ("html" in ct or "text" in ct or "json" in ct or not ct):
            async for ch in r.content.iter_chunked(65536):
                buf += ch
                if len(buf) >= MAX:
                    break
        enc = "utf-8"
        m = re.search(r"charset=([\w-]+)", ct)
        if m:
            enc = m.group(1)
        try:
            body = buf.decode(enc, "replace")
        except LookupError:
            body = buf.decode("utf-8", "replace")
        return r.status, str(r.url), body


async def robots(ses, url):
    p = urlsplit(url)
    rp = RobotFileParser()
    try:
        async with ses.get(f"{p.scheme}://{p.netloc}/robots.txt", headers=HEAD, max_redirects=4) as r:
            if r.status in (401, 403):
                return None
            if r.status >= 500 or r.status == 429:
                return None
            rp.parse((await r.content.read(100_000)).decode("utf-8", "replace").splitlines() if r.status == 200 else [])
    except (aiohttp.TooManyRedirects, aiohttp.ClientPayloadError, ValueError):
        rp.parse([])
    return rp


class NoSuchDomain(OSError):
    pass


class Names(AbstractResolver):
    """Name lookups: few at a time, remembered, retried; only a clear "no such
    name" from two different servers counts as a domain that is gone."""
    def __init__(self):
        self.a = aiodns.DNSResolver(nameservers=["1.1.1.1", "1.0.0.1"], timeout=4, tries=2)
        self.b = aiodns.DNSResolver(nameservers=["8.8.8.8", "8.8.4.4"], timeout=4, tries=2)
        self.sem, self.seen = asyncio.Semaphore(12), {}

    async def look(self, host):
        gone = 0
        for k in range(4):
            r = (self.a, self.b)[k % 2]
            try:
                async with self.sem:
                    got = await asyncio.wait_for(r.getaddrinfo(host, family=socket.AF_INET, type=socket.SOCK_STREAM), 12)
                ips = [n.addr[0].decode() if isinstance(n.addr[0], bytes) else n.addr[0] for n in got.nodes]
                if ips:
                    return ips
                gone += 1
            except aiodns.error.DNSError as e:
                if e.args and e.args[0] in (1, 4):
                    gone += 1
                else:
                    await asyncio.sleep(1.5 * (k + 1))
            except Exception:
                await asyncio.sleep(1.5 * (k + 1))
            if gone >= 2:
                raise NoSuchDomain(4, f"no such name {host}")
        raise OSError(5, f"lookup failed {host}")

    async def resolve(self, host, port=0, family=socket.AF_INET):
        if host not in self.seen:
            if len(self.seen) > 20000:
                self.seen.clear()
            self.seen[host] = asyncio.ensure_future(self.look(host))
            self.seen[host].add_done_callback(lambda f: None if f.cancelled() else f.exception())
        try:
            ips = await asyncio.shield(self.seen[host])
        except Exception:
            self.seen.pop(host, None)
            raise
        return [{"hostname": host, "host": i, "port": port, "family": socket.AF_INET, "proto": 0, "flags": socket.AI_NUMERICHOST} for i in ips]

    async def close(self):
        pass


def why(e):
    s = f"{type(e).__name__}: {e} {getattr(e, 'os_error', '')} {e.__cause__}"
    if "no such name" in s:
        return "gone"
    if isinstance(e, aiohttp.ClientConnectorDNSError) or "lookup failed" in s or "getaddrinfo" in s or "DNS" in s:
        return "lookup"
    if isinstance(e, (aiohttp.ClientConnectorCertificateError, aiohttp.ClientConnectorSSLError)):
        return "cert"
    if isinstance(e, (asyncio.TimeoutError, TimeoutError)):
        return "timeout"
    if "refused" in s.lower():
        return "refused"
    return type(e).__name__


RECENT = __import__('collections').deque(maxlen=120)


async def site(ses, t, out):
    first, rp = t["u"][0][0], None
    try:
        rp = await robots(ses, first)
    except Exception as e:
        w = why(e)
        if w in ("gone", "lookup", "cert", "refused", "timeout"):
            RECENT.append(w in ("lookup", "timeout"))
            out.write(json.dumps({"h": t["h"], "e": w, "ids": [x[0] for _, ls in t["u"] for x in ls]}) + "\n")
            return
        rp = RobotFileParser(); rp.parse([])
    if rp is None:
        out.write(json.dumps({"h": t["h"], "e": "norobots", "ids": [x[0] for _, ls in t["u"] for x in ls]}) + "\n")
        return
    delay = min(float(rp.crawl_delay("open-data-reader") or 1.2), 10)
    for url, listings in t["u"]:
        if time.time() - T0 > MINUTES * 60:
            return
        rec = {"h": t["h"], "u": url, "ids": [x[0] for x in listings]}
        if not rp.can_fetch("open-data-reader", url):
            rec["e"] = "robots"
            out.write(json.dumps(rec) + "\n")
            continue
        try:
            await asyncio.sleep(delay)
            st, fu, body = await fetch(ses, url)
            rec["st"], rec["fu"] = st, fu
            RECENT.append(False)
            if st < 400 and body:
                d, links = digest(body, listings)
                rec.update(d)
                sure = any(x[1] or x[2] for x in d["ok"])
                timed = any("openingHours" in n or "openingHoursSpecification" in n for n in d["ld"]) or len(re.findall(TIME, d["tx"])) >= 4
                if not (sure and timed) and not d["parked"] and not d["closed"] and len(t["u"]) <= 3:
                    base = urlsplit(fu)
                    best = None
                    for href, tx in links:
                        full = urljoin(fu, href.strip()).split("#")[0]
                        q = urlsplit(full)
                        if q.scheme not in ("http", "https") or q.netloc.replace("www.", "") != base.netloc.replace("www.", "") or full.rstrip("/") == fu.rstrip("/") or full.rstrip("/") == url.rstrip("/"):
                            continue
                        if re.search(r"(?i)\.(pdf|jpe?g|png|docx?)$", q.path):
                            continue
                        s = href.lower() + " " + tx.lower()
                        rank = 0 if "hour" in s else 1 if "location" in s else 2 if "contact" in s or "visit" in s or "find" in s else 3
                        if best is None or rank < best[0]:
                            best = (rank, full)
                    if best and rp.can_fetch("open-data-reader", best[1]):
                        await asyncio.sleep(delay)
                        try:
                            st2, fu2, body2 = await fetch(ses, best[1])
                            if st2 < 400 and body2:
                                d2, _ = digest(body2, listings)
                                rec["fu2"] = fu2
                                rec["ld"] = (rec["ld"] + d2["ld"])[:40]
                                rec["tx2"] = d2["tx"]
                                rec["ok"] = [[a[0]] + [max(p, q) for p, q in zip(a[1:], b[1:])] for a, b in zip(rec["ok"], d2["ok"])]
                                rec["closed"] = rec["closed"] or d2["closed"]
                        except Exception:
                            pass
        except Exception as e:
            rec["e"] = why(e)
        out.write(json.dumps(rec, ensure_ascii=False) + "\n")


async def main():
    done = set()
    if os.path.exists(OUT):
        with open(OUT, encoding="utf8") as f:
            for ln in f:
                try:
                    done.add(json.loads(ln)["h"])
                except Exception:
                    pass
    with open(SRC, encoding="utf8") as f:
        todo = [json.loads(x) for x in f]
    todo = [t for t in todo if t["h"] not in done]
    con = aiohttp.TCPConnector(limit=CONC * 2, limit_per_host=2, ttl_dns_cache=600, family=socket.AF_INET, resolver=Names())
    tmo = aiohttp.ClientTimeout(total=22, connect=9, sock_read=12)
    it, n = iter(todo), [0]
    with open(OUT, "a", encoding="utf8") as out:
        async with aiohttp.ClientSession(connector=con, timeout=tmo, cookie_jar=aiohttp.DummyCookieJar(), max_line_size=32768, max_field_size=32768) as ses:
            async def worker():
                for t in it:
                    if time.time() - T0 > MINUTES * 60:
                        return
                    while len(RECENT) >= 100 and sum(RECENT) > 0.45 * len(RECENT):
                        print(SHARD, "too many failures, pausing", f"{time.time() - T0:.0f}s", flush=True)
                        RECENT.clear()
                        await asyncio.sleep(25)
                    try:
                        await asyncio.wait_for(site(ses, t, out), 150)
                    except Exception:
                        pass
                    n[0] += 1
                    if n[0] % 500 == 0:
                        out.flush()
                        print(SHARD, n[0], len(todo), f"{time.time() - T0:.0f}s", flush=True)
            await asyncio.gather(*[worker() for _ in range(CONC)])
    print(SHARD, "finished", n[0], len(todo), f"{time.time() - T0:.0f}s", flush=True)


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy()) if os.environ.get("SEL") else None
    asyncio.run(main())
