"""Find deals in a restaurant's web page: student discounts, buy-one-get-one
offers, freebies, money off and weekly specials, as the restaurant wrote them.

The rules are deliberately strict. A deal is one sentence that matches one of
the patterns below and none of the exclusions: nothing about alcohol (many
students are under 21), jobs, gift cards, delivery apps, contests, catering,
or anything dated in a past year. The text is kept word for word; it is never
reworded, so what a scout sees is what the restaurant said.
"""
import datetime
import html as htmllib
import re

THIS_YEAR = datetime.date.today().year

KINDS = [  # checked in this order; the first that matches names the deal
    ("student", re.compile(
        r"\b(students?|college|university|campus)\b[^.!?]{0,60}\b(discount|off|deal|special|save|free|price)\b"
        r"|\b(discount|% off|deal|special)\b[^.!?]{0,50}\b(students?|college kids)\b"
        r"|\bwith (a |your |valid |any )?(student|college|school|university) id\b", re.I)),
    ("bogo", re.compile(
        r"\b(bogo|buy one,? get one|buy 1,? get 1|buy one get one|two for one|2 for 1|2-for-1|two-for-one|"
        r"2 for the price of 1|second (one |item |entree |pizza )?(is )?(free|half off|50% off))\b", re.I)),
    ("free", re.compile(
        r"\bfree\b[^.!?]{0,50}\b(with (any|every|each|your|a|the) (purchase|order|meal|entree|sandwich|pizza|burger|bowl|combo)"
        r"|on your birthday|for your birthday|birthday|when you (buy|order|join|sign up|download)|first (order|visit)|for students|kids eat free)\b"
        r"|\bkids eat free\b"
        r"|\b(get|receive|enjoy|grab|earn|score)\b[^.!?]{0,30}\bfree\b[^.!?]{0,30}\b(with|when|on|for)\b", re.I)),
    ("off", re.compile(
        r"\b\d{1,2}\s?% off\b|\$\s?\d{1,3}(\.\d\d)? off\b|\bhalf[- ](price|off)\b", re.I)),
    ("special", re.compile(
        r"\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekday|daily|lunch|late[- ]night)s?\b[^.!?]{0,40}\bspecials?\b"
        r"|\b(taco|wing|burger|pizza|sushi|pasta|noodle|ramen|pho|bbq|kids)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b"
        r"|\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b[^.!?]{0,20}\b(all you can eat|deal)\b", re.I)),
]

SKIP = re.compile(
    r"\b(beers?|wines?|cocktails?|margaritas?|sangria|mimosas?|bloody mar(y|ies)|pitchers?|drafts?|draught|liquor|spirits|"
    r"tequila|vodka|whiske?y|bourbon|rum|sake|soju|ipas?|ales?|lagers?|brews?|booze|bar specials|drink specials|happy hour|"
    r"shots?|bottomless|alcohol|21\+|"
    r"hiring|apply now|applications?|careers?|jobs?|employment|"
    r"gift ?cards?|e-?gift|"
    r"doordash|door dash|uber ?eats|grubhub|postmates|seamless|caviar|"
    r"giveaway|raffle|sweepstakes|contest|enter to win|"
    r"catering|merch|merchandise|apparel|t-?shirts?|"
    r"expired|has ended|ended on|no longer|discontinued|sold out|"
    r"cookie policy|uses cookies|accept cookies|privacy|terms of|all rights reserved)\b", re.I)
YEAR = re.compile(r"\b(20[0-9]{2})\b")
EMAILISH = re.compile(r"\S+\x40\S+")
DROP_TAGS = re.compile(r"(?is)<(script|style|noscript|svg|template|iframe|head|select|textarea)\b.*?</\1\s*>|<!--.*?-->")
BREAK_TAGS = re.compile(
    r"(?i)<br\s*/?>|</?(p|div|li|ul|ol|h[1-6]|tr|td|th|table|section|article|header|footer|nav|aside|main|"
    r"blockquote|dd|dt|dl|figure|figcaption|form|button|option|label|hr)\b[^>]*>")
TAG = re.compile(r"<[^>]+>")
SENT = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9$\"'(])")
LINK = re.compile(r"""(?is)<a\b[^>]*?\bhref\s*=\s*["']([^"'#][^"']*)["'][^>]*>(.{0,500}?)</a>""")
DEALISH = re.compile(r"(?i)\b(specials?|deals?|promos?|promotions?|offers?|discounts?|students?|coupons?|rewards?|loyalty|bogo)\b")
RANK = {k: i for i, (k, _) in enumerate(KINDS)}


def text_lines(html):
    html = DROP_TAGS.sub(" ", html)
    html = BREAK_TAGS.sub("\n", html)
    text = htmllib.unescape(TAG.sub(" ", html))
    for line in text.split("\n"):
        line = re.sub(r"\s+", " ", line).strip(" \t-*\u2022|:")
        if len(line) >= 12:
            yield line


def clean(s):
    s = re.sub(r"\s+", " ", s).strip(" \t-*\u2022|:")
    if s and s[-1] not in ".!?)\"'":
        s += "."
    return s


def deals_in(html, limit=3):
    """[(kind, text)], best first: one sentence each, at most `limit`."""
    seen, out = set(), []
    for line in text_lines(html):
        for sent in SENT.split(line):
            sent = sent.strip()
            if not (15 <= len(sent) <= 240) or len(sent.split()) < 4:
                continue
            if SKIP.search(sent) or EMAILISH.search(sent):
                continue
            if any(int(y) < THIS_YEAR for y in YEAR.findall(sent)):
                continue
            kind = next((k for k, rx in KINDS if rx.search(sent)), None)
            if not kind:
                continue
            key = re.sub(r"[^a-z0-9]", "", sent.lower())
            if key in seen:
                continue
            seen.add(key)
            out.append((kind, clean(sent)))
    out.sort(key=lambda kt: RANK[kt[0]])
    return out[:limit]


def deal_links(html):
    """Links on the page that look like a deals or specials page (the caller keeps same-site ones)."""
    found = []
    for href, label in LINK.findall(html):
        label = TAG.sub(" ", label)
        if not (DEALISH.search(label) or DEALISH.search(href.replace("-", " ").replace("_", " ").replace("/", " "))):
            continue
        if re.match(r"(?i)^(mailto|tel|javascript|sms):", href):
            continue
        found.append(href.strip())
    return found


def scan_page(html):
    """(deals, links) for one page. The weekly check runs this in worker processes."""
    return deals_in(html), deal_links(html)


if __name__ == "__main__":
    import sys
    page = open(sys.argv[1], encoding="utf-8", errors="replace").read()
    for kind, text in deals_in(page, 10):
        print(f"{kind:8} {text}")
