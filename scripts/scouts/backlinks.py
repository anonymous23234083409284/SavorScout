"""The daily backlink check for the Scouts program.

One link to savorscout.net from a campus paper, newsletter or club website
makes a scout a Campus Food Lead. Scouts paste the page's address on their
dashboard; this reads each new page once a day (five tries at most) and
re-reads verified ones every 30 days, so a link that is taken down stops
counting. The note it saves is shown to the scout under their link.

Runs from GitHub Actions (.github/workflows/scouts-daily.yml) with the
Python standard library only.

Environment
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (a GitHub secret)
  DRY_RUN=1        print the results instead of saving them
  BACKLINKS=path   read the list from a JSON file instead (tests)
"""
import concurrent.futures
import html as htmllib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

UA = "Mozilla/5.0 (compatible; SavorScoutBot/1.0; +https://savorscout.net/scouts)"
BOT = "SavorScoutBot"
MAX_BYTES = 3_000_000
OURS = re.compile(r"(?i)^https?://([a-z0-9-]+\.)*savorscout\.net(?=[/:?#]|$)")
HREF = re.compile(r"""(?is)<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))""")


def bare_host(url):
    host = (urlsplit(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def get(url, accept="text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"):
    """(status, final url, body, charset, content type). Status 0: no answer."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept, "Accept-Language": "en-US,en;q=0.8"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, r.geturl(), r.read(MAX_BYTES), r.headers.get_content_charset(), r.headers.get_content_type()
    except urllib.error.HTTPError as e:
        return e.code, url, b"", None, None
    except (urllib.error.URLError, OSError, ValueError):
        return 0, url, b"", None, None


def decode(raw, charset):
    try:
        return raw.decode(charset or "utf-8", errors="replace")
    except LookupError:
        return raw.decode("utf-8", errors="replace")


def robots_allow(url):
    """True, False, or None when the site didn't answer."""
    status, _, body, charset, _ = get(urljoin(url, "/robots.txt"), "text/plain,*/*;q=0.5")
    if status == 200:
        rp = RobotFileParser()
        rp.parse(decode(body, charset).splitlines())
        return rp.can_fetch(BOT, url)
    if status in (401, 403):
        return False
    if status == 0 or status == 429 or status >= 500:
        return None
    return True  # no robots.txt


def check(url):
    """(verified, note for the scout)."""
    allowed = robots_allow(url)
    if allowed is None:
        return False, "The site didn't answer. We'll try again tomorrow."
    if not allowed:
        return False, "This site asks bots not to read the page (robots.txt), so it can't be checked automatically."
    status, final, body, charset, ctype = get(url)
    if status != 200:
        return False, f"The page answered with an error (HTTP {status})." if status else "The page didn't load. We'll try again tomorrow."
    if bare_host(final) != bare_host(url):
        return False, f"The address forwards to {bare_host(final)[:80]}. Paste the page it ends up on instead."
    if ctype and "html" not in ctype:
        return False, "That address isn't a web page."
    for m in HREF.finditer(decode(body, charset)):
        href = urljoin(final, htmllib.unescape(next(g for g in m.groups() if g is not None)).strip())
        if OURS.match(href):
            return True, "Links to " + href[:200]
    return False, ("No link to savorscout.net on the page yet. Links that only appear after the page runs scripts "
                   "can't be seen by the checker.")


def rpc(name, args=None):
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not (url and key):
        sys.exit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (GitHub: Settings > Secrets and variables > Actions).")
    headers = {"apikey": key, "Content-Type": "application/json"}
    if key.startswith("eyJ"):  # a legacy JWT key; new sb_secret_ keys go in apikey alone
        headers["Authorization"] = f"Bearer {key}"
    req = urllib.request.Request(f"{url}/rest/v1/rpc/{name}", data=json.dumps(args or {}).encode(), headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        body = r.read()
    return json.loads(body) if body else None


def main():
    dry = os.environ.get("DRY_RUN")
    due = json.load(open(os.environ["BACKLINKS"])) if os.environ.get("BACKLINKS") else rpc("backlinks_due")
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda item: (item, check(item["url"])), due))
    verified = 0
    for item, (ok, note) in results:
        verified += ok
        if dry:
            print(f"{'VERIFIED' if ok else 'no':8} {item['url']}  {note}")
        else:
            rpc("backlink_result", {"p_id": item["id"], "p_ok": ok, "p_note": note})
    print(f"{len(due)} pages checked, {verified} with a link to savorscout.net")


if __name__ == "__main__":
    main()
