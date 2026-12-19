"""The weekly deals check: the website of every place to eat within a mile of
a campus (scripts/data/deal-sources.json), read for deals, stored in Supabase.

Runs from GitHub Actions every Monday (.github/workflows/deals-weekly.yml).

Kept cheap and polite:
  * one visit per website, however many campuses it is near;
  * robots.txt is read first and obeyed (user agent SavorScoutBot, and its
    Crawl-delay); a site that answers 401 or 403 for robots.txt is left alone;
  * the home page, plus at most two pages on the same site that it links to
    and that look like deals or specials pages, and nothing else;
  * pages are asked for with last week's ETag / Last-Modified, so an unchanged
    page costs a "304 Not Modified" and no download;
  * one request at a time per site, with a pause between its pages.

Environment
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   where results go (a GitHub secret)
  LIMIT=n          only the first n sites (a test run)
  CONCURRENCY=n    sites checked at once (default 96)
  MAX_MINUTES=n    stop starting new sites after n minutes (default 270)
  DRY_RUN=path     write each Supabase call to this JSON-lines file instead
  DRY_STATE=path   with DRY_RUN: a JSON file to use as last week's state
  SOURCES=path     another sites file (tests)
"""
import asyncio
import concurrent.futures
import json
import multiprocessing
import os
import random
import re
import sys
import time
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

import aiohttp

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from extract import scan_page  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCES = os.environ.get("SOURCES") or os.path.join(HERE, "..", "data", "deal-sources.json")
UA = "Mozilla/5.0 (compatible; SavorScoutBot/1.0; +https://savorscout.net/scouts)"
BOT = "SavorScoutBot"
MAX_BYTES = 1_500_000
BATCH = 200
KIND_ORDER = ["student", "bogo", "free", "off", "special"]
TIMEOUT = aiohttp.ClientTimeout(total=20, sock_connect=8, sock_read=10)
# Same list as the one that built deal-sources.json (scripts/fetch-nearby-places.py):
# a "website" that is really a social, ordering or listings page is not the place's own.
NOT_OWN_SITE = re.compile(r"(^|\.)(facebook|fb|instagram|twitter|x|tiktok|youtube|yelp|google|goo\.gl|g\.page|maps\.app|"
                          r"doordash|ubereats|grubhub|postmates|seamless|slicelife|toasttab|clover|chownow|menufy|"
                          r"beyondmenu|allmenus|menupages|zmenu|tripadvisor|opentable|resy|yellowpages|foursquare|"
                          r"linktr|bit|tinyurl|order\.online|orderonline|square\.online|business\.site|"
                          r"wikipedia|apple|bing|mapquest|nextdoor|groupon|"
                          r"aidaform|jotform|typeform|wufoo|formstack|cognitoforms|surveymonkey|forms\.gle)\.", re.I)
TRACKING = re.compile(r"(?i)^(utm_\w+|fbclid|gclid|gbraid|wbraid|msclkid|yclid|y_source|mc_cid|mc_eid|_hs\w+)$")
PRIVATE = re.compile(r"(?i)token|key|auth|session|sid|sig|secret|passw|jwt|code|access|login")
NOT_A_PAGE = re.compile(r"(?i)\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|mov)$")


def tidy(url):
    """The address with a scheme, a lower-case host, and no ad-tracking parameters. A link that
    carries a token or key keeps only its path, so nothing private is ever stored or shown."""
    url = url.strip()
    if not re.match(r"(?i)^https?://", url):
        url = "http://" + url
    p = urlsplit(url)
    pairs = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True) if not TRACKING.match(k)]
    if any(PRIVATE.search(k) or v.startswith("eyJ") or len(v) > 40 for k, v in pairs):
        pairs = []
    return urlunsplit((p.scheme.lower(), p.netloc.lower(), p.path or "/", urlencode(pairs), ""))


def bare_host(url):
    host = (urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def decode(raw, charset):
    try:
        return raw.decode(charset or "utf-8", errors="replace")
    except LookupError:  # a charset Python doesn't know
        return raw.decode("utf-8", errors="replace")


def same_site_pages(final, hrefs, limit=2):
    base, pages = bare_host(final), []
    for href in hrefs:
        u = tidy(urljoin(final, href))
        p = urlsplit(u)
        if p.scheme not in ("http", "https") or bare_host(u) != base or NOT_A_PAGE.search(p.path):
            continue
        if u.rstrip("/") == final.rstrip("/") or u in pages:
            continue
        pages.append(u)
        if len(pages) == limit:
            break
    return pages


def best(found, limit=3):
    """Strongest kinds first (student, then bogo...), each wording once."""
    seen, out = set(), []
    for kind, text, url in sorted(found, key=lambda f: KIND_ORDER.index(f[0])):
        key = re.sub(r"[^a-z0-9]", "", text.lower())
        if key not in seen:
            seen.add(key)
            out.append({"t": text, "k": kind, "u": url})
    return out[:limit]


class Supabase:
    def __init__(self, session):
        self.url = os.environ.get("SUPABASE_URL", "").rstrip("/")
        self.key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
        self.dry = os.environ.get("DRY_RUN")
        self.session = session
        if not self.dry and not (self.url and self.key):
            sys.exit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (GitHub: Settings > Secrets and variables > Actions).")
        if self.dry:
            open(self.dry, "w").close()
        self.headers = {"apikey": self.key, "Content-Type": "application/json"}
        if self.key.startswith("eyJ"):  # a legacy JWT key; new sb_secret_ keys go in apikey alone
            self.headers["Authorization"] = f"Bearer {self.key}"

    async def rpc(self, name, args=None):
        if self.dry:
            with open(self.dry, "a") as f:
                f.write(json.dumps({"rpc": name, "args": args}) + "\n")
            if name == "deals_state" and os.environ.get("DRY_STATE"):
                return json.load(open(os.environ["DRY_STATE"]))
            return {"deals_run_start": 1}.get(name, {})
        for attempt in range(4):
            try:
                async with self.session.post(f"{self.url}/rest/v1/rpc/{name}", json=args or {}, headers=self.headers,
                                             timeout=aiohttp.ClientTimeout(total=120)) as r:
                    body = await r.text()
                    if r.status >= 400:
                        raise RuntimeError(f"{name}: HTTP {r.status} {body[:300]}")
                    return json.loads(body) if body else None
            except (aiohttp.ClientError, asyncio.TimeoutError, RuntimeError) as e:
                if attempt == 3:
                    raise
                print(f"retrying {name}: {e}", file=sys.stderr)
                await asyncio.sleep(10 * (attempt + 1))


class Crawler:
    def __init__(self, session, pool, campuses, state):
        self.session, self.pool, self.campuses, self.state = session, pool, campuses, state

    async def fetch(self, url, validators=None, page=True):
        """(status, final url, text or None, etag, last-modified). Status 0: no answer."""
        headers = {"User-Agent": UA, "Accept-Language": "en-US,en;q=0.8",
                   "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" if page else "text/plain,*/*;q=0.5"}
        etag, modified = (list(validators or []) + [None, None])[:2]
        if etag:
            headers["If-None-Match"] = etag
        if modified:
            headers["If-Modified-Since"] = modified
        for verify in (True, False):  # a few small sites have broken certificates; their public text is still readable
            try:
                async with self.session.get(url, headers=headers, max_redirects=5, ssl=verify, timeout=TIMEOUT) as r:
                    final, etag, modified = str(r.url), r.headers.get("ETag"), r.headers.get("Last-Modified")
                    if r.status != 200:
                        return r.status, final, None, etag, modified
                    ctype = r.headers.get("Content-Type", "").lower()
                    if page and ctype and "html" not in ctype:
                        return 415, final, None, None, None
                    buf = bytearray()
                    async for chunk in r.content.iter_chunked(1 << 16):
                        buf += chunk
                        if len(buf) >= MAX_BYTES:
                            break
                    return 200, final, decode(bytes(buf[:MAX_BYTES]), r.charset), etag, modified
            except aiohttp.ClientSSLError:
                continue
            except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, UnicodeError):
                return 0, url, None, None, None
        return 0, url, None, None, None

    async def robots(self, url):
        """(parser, status). The parser is None when the site didn't answer: try again next week."""
        status, _, text, _, _ = await self.fetch(urljoin(url, "/robots.txt"), page=False)
        rp = RobotFileParser()
        if status == 200:
            rp.parse((text or "").splitlines())
        elif status in (401, 403):
            rp.disallow_all = True  # robots are kept out of the whole site
        elif status == 0 or status == 429 or status >= 500:
            return None, status
        else:
            rp.parse([])  # no robots.txt: nothing is off limits
        return rp, status

    async def scan(self, html):
        """Reading a big page takes up to a tenth of a second, so it happens in worker processes."""
        if self.pool is None:
            return scan_page(html)
        return await asyncio.get_running_loop().run_in_executor(self.pool, scan_page, html)

    async def site(self, row):
        host, url, name, idx = row
        url = tidy(url)
        out = {"d": host, "u": url, "n": name, "c": [self.campuses[i] for i in idx],
               "st": 0, "p": {}, "b": False, "same": [], "deals": []}
        prev = (self.state.get(host) or {}).get("p") or {}
        rp, status = await self.robots(url)
        if rp is None:
            out["st"] = status
            return out
        if not rp.can_fetch(BOT, url):
            out["st"], out["b"] = status, True
            return out
        try:
            pause = min(max(float(rp.crawl_delay(BOT) or 1), 1.0), 10.0)
        except (TypeError, ValueError):
            pause = 1.0
        status, final, html, etag, modified = await self.fetch(url, prev.get(url))
        out["st"], found = status, []
        if status == 304:
            out["same"].append(url)
            out["p"][url] = prev[url]
            pages = [u for u in prev if u != url][:2]  # last week's deals pages: an unchanged home page still links them
        elif status == 200 and html is not None:
            if NOT_OWN_SITE.search(bare_host(final) + "."):
                return out  # the website now forwards to a social or ordering page: nothing of the place's own to read
            if etag or modified:
                out["p"][url] = [etag, modified]
            deals, links = await self.scan(html)
            found += [(k, t, url) for k, t in deals]
            pages = same_site_pages(final, links)
        else:
            return out
        for u in pages:
            if not rp.can_fetch(BOT, u):
                continue
            await asyncio.sleep(pause)
            status2, _, html2, etag2, modified2 = await self.fetch(u, prev.get(u))
            if status2 == 304:
                out["same"].append(u)
                out["p"][u] = prev[u]
            elif status2 == 200 and html2 is not None:
                out["p"][u] = [etag2, modified2]  # kept even without validators, for the next unchanged home page
                deals, _ = await self.scan(html2)
                found += [(k, t, u) for k, t in deals]
        out["deals"] = best(found)
        return out


async def main():
    src = json.load(open(SOURCES))
    rows, campuses = src["sites"], src["campuses"]
    limit = int(os.environ.get("LIMIT") or 0)
    if limit:
        rows = rows[:limit]
    random.Random(int(time.time() // 86400)).shuffle(rows)  # a different order each week spreads any slow patch around
    workers = int(os.environ.get("CONCURRENCY") or 96)
    deadline = time.time() + 60 * float(os.environ.get("MAX_MINUTES") or 270)
    loop = asyncio.get_running_loop()
    loop.set_default_executor(concurrent.futures.ThreadPoolExecutor(64))  # DNS lookups run here
    cpus = os.cpu_count() or 1
    # Workers come from a fork server, never forked from this process once its DNS threads are running.
    pool = concurrent.futures.ProcessPoolExecutor(cpus, mp_context=multiprocessing.get_context("forkserver")) if cpus > 1 else None
    stats = {"sites": len(rows), "checked": 0, "reached": 0, "unchanged_pages": 0, "blocked": 0,
             "with_deals": 0, "deals": 0, "no_answer": 0, "errors": 0, "stopped_early": 0}
    t0, batch = time.time(), []
    conn = aiohttp.TCPConnector(limit=workers * 2, limit_per_host=2, ttl_dns_cache=600, keepalive_timeout=10)
    async with aiohttp.ClientSession(connector=conn, cookie_jar=aiohttp.DummyCookieJar()) as session:
        db = Supabase(session)
        state = await db.rpc("deals_state") or {}
        run = await db.rpc("deals_run_start")
        crawler = Crawler(session, pool, campuses, state)
        todo = iter(rows)

        async def flush():
            chunk = batch[:]
            batch.clear()
            if chunk:
                await db.rpc("deals_ingest", {"p_run": run, "p_sites": chunk})

        async def worker():
            for row in todo:
                if time.time() > deadline:
                    stats["stopped_early"] += 1
                    continue
                try:
                    res = await crawler.site(row)
                except Exception as e:  # one broken site must not stop the run
                    print(f"{row[0]}: {e!r}"[:300], file=sys.stderr)
                    stats["errors"] += 1
                    continue
                stats["checked"] += 1
                stats["reached" if res["st"] else "no_answer"] += 1
                stats["blocked"] += res["b"]
                stats["unchanged_pages"] += len(res["same"])
                stats["with_deals"] += bool(res["deals"])
                stats["deals"] += len(res["deals"])
                batch.append(res)
                if len(batch) >= BATCH:
                    await flush()
                if stats["checked"] % 2000 == 0:
                    print(f"{stats['checked']}/{len(rows)} sites, {stats['deals']} deals, {time.time() - t0:.0f}s", flush=True)

        await asyncio.gather(*(worker() for _ in range(workers)))
        await flush()
        stats["seconds"] = round(time.time() - t0)
        summary = await db.rpc("deals_run_finish", {"p_run": run, "p_stats": stats})
    if pool:
        pool.shutdown()
    print(json.dumps(summary or stats, indent=1))


if __name__ == "__main__":
    asyncio.run(main())
