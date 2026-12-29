"""Opening hours from three kinds of text: OpenStreetMap syntax (chain store
lists), schema.org markup, and plain words on a restaurant's own page.

A week is a list of seven days, Monday first. A day is None (not stated), []
(closed) or a sorted list of (open, close) in minutes; a close after midnight
runs past 1440. Anything unclear stays None: a blank is better than a guess."""
import re

DAYS = ["mo", "tu", "we", "th", "fr", "sa", "su"]
WORD = r"mon(?:day)?s?|tue(?:s(?:day)?)?s?|wed(?:s|nesday)?s?|thu(?:r(?:s(?:day)?)?)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?"
IDX = {"mo": 0, "tu": 1, "we": 2, "th": 3, "fr": 4, "sa": 5, "su": 6}


def empty():
    return [None] * 7


def norm(week):
    """Merge overlaps, drop nonsense, fold an after-midnight tail into the night before."""
    out = []
    for d in week:
        if d is None:
            out.append(None)
            continue
        iv = []
        for a, b in sorted(d):
            if b <= a:
                b += 1440
            if b - a < 60 or b - a > 1440:
                continue
            if iv and a <= iv[-1][1] + 20:
                iv[-1] = (iv[-1][0], max(b, iv[-1][1]))
            else:
                iv.append((a, b))
        out.append(iv if iv or not d else None)
    # "Fri 11:00-24:00, Sat 00:00-02:00,11:00-24:00" means open till 2 on Friday night
    for i in range(7):
        p = (i - 1) % 7
        d = out[i]
        if d and len(d) > 0 and d[0][0] == 0 and d[0][1] <= 360 and out[p] and out[p][-1][1] in (1439, 1440):
            out[p] = out[p][:-1] + [(out[p][-1][0], 1440 + d[0][1])]
            out[i] = d[1:]
    return out


def osm(s):
    """'Mo-Fr 11:00-22:00; Sa,Su 10:00-23:00'"""
    if not s:
        return None
    s = s.strip().lower()
    if s in ("24/7", "mo-su 00:00-24:00"):
        return [[(0, 1440)] for _ in range(7)]
    w = empty()
    for part in s.split(";"):
        part = part.strip()
        if not part or part.startswith("ph"):
            continue
        m = re.match(r"^((?:(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?,?)+)\s+(.*)$", part)
        if not m:
            return None
        ds = set()
        for t in m[1].strip(",").split(","):
            if "-" in t:
                a, b = (IDX[x] for x in t.split("-"))
                k = a
                while True:
                    ds.add(k)
                    if k == b:
                        break
                    k = (k + 1) % 7
            else:
                ds.add(IDX[t])
        if m[2] in ("closed", "off"):
            for d in ds:
                w[d] = []
            continue
        iv = []
        for t in m[2].split(","):
            q = re.match(r"^\s*(\d{1,2}):(\d\d)\s*-\s*(\d{1,2}):(\d\d)\s*$", t)
            if not q:
                return None
            iv.append((int(q[1]) * 60 + int(q[2]), int(q[3]) * 60 + int(q[4])))
        for d in ds:
            w[d] = (w[d] or []) + iv
    w = norm(w)
    return w if any(x is not None for x in w) else None


def _clock(v):
    m = re.match(r"^\s*T?(\d{1,2}):(\d\d)(?::\d\d)?", str(v or ""))
    if m and int(m[1]) <= 24:
        t = int(m[1]) * 60 + int(m[2])
        if re.search(r"(?i)p\.?m", str(v)) and int(m[1]) < 12:
            t += 720
        elif re.search(r"(?i)a\.?m", str(v)) and int(m[1]) == 12:
            t -= 720
        return t
    m = re.match(r"(?i)^\s*(\d{1,2})\s*([ap])\.?m", str(v or ""))
    if m:
        return (int(m[1]) % 12 + (12 if m[2].lower() == "p" else 0)) * 60
    return None


def ld(node):
    """schema.org openingHoursSpecification / openingHours on one node."""
    w = empty()
    sp = node.get("openingHoursSpecification")
    if isinstance(sp, dict):
        sp = [sp]
    n = 0
    if isinstance(sp, list):
        for s in sp:
            if not isinstance(s, dict) or s.get("validFrom") or s.get("validThrough"):
                continue
            ds = s.get("dayOfWeek")
            ds = ds if isinstance(ds, list) else [ds]
            idx = set()
            for d in ds:
                if isinstance(d, dict):
                    d = d.get("name") or d.get("@id") or d.get("@type")
                for part in re.split(r"[,;]", str(d or "")):
                    k = re.sub(r"^.*/", "", part.strip()).lower()[:2]
                    if k in IDX and not re.search(r"(?i)holiday", part):
                        idx.add(IDX[k])
            a, b = _clock(s.get("opens")), _clock(s.get("closes"))
            for d in idx:
                if a is None or b is None:
                    if s.get("opens") is None and s.get("closes") is None or str(s.get("opens")).lower() == "closed":
                        w[d] = w[d] or []
                    continue
                if a == b == 0:
                    n += 1
                    w[d] = w[d] or None
                    continue
                w[d] = (w[d] or []) + [(a, 1440 if b in (0, 1439) else b)]
    if all(d is None for d in w):
        oh = node.get("openingHours")
        oh = oh if isinstance(oh, list) else [oh] if oh else []
        for s in oh:
            for t in re.split(r";|(?:(?<=\d)|(?<=closed)|(?<=[ap]m)),\s*(?=(?:mo|tu|we|th|fr|sa|su))", str(s).lower()):
                m = re.match(r"^\s*((?:(?:%s)[\s,\-–]*)+)[:\s]\s*(.*)$" % WORD.replace("mon(?:day)?s?", "mo(?:n(?:day)?s?)?").replace("tue(?:s(?:day)?)?s?", "tu(?:e(?:s(?:day)?)?s?)?").replace("wed(?:s|nesday)?s?", "we(?:d(?:s|nesday)?s?)?").replace("thu(?:r(?:s(?:day)?)?)?s?", "th(?:u(?:r(?:s(?:day)?)?)?s?)?").replace("fri(?:day)?s?", "fr(?:i(?:day)?s?)?").replace("sat(?:urday)?s?", "sa(?:t(?:urday)?s?)?").replace("sun(?:day)?s?", "su(?:n(?:day)?s?)?"), t.strip())
                if not m:
                    continue
                ds = _dayset(m[1])
                q = re.match(r"^(\d{1,2}(?::\d\d)?\s*(?:[ap]\.?m\.?)?)\s*[-–—]\s*(\d{1,2}(?::\d\d)?\s*(?:[ap]\.?m\.?)?)", m[2])
                if q:
                    iv = _range(q[1], q[2], h24=":" in q[1] and not re.search("[ap]", q[1] + q[2]))
                    if iv:
                        for d in ds:
                            w[d] = (w[d] or []) + [iv]
                elif "closed" in m[2]:
                    for d in ds:
                        w[d] = w[d] or []
    if all(d is None for d in w) or (n >= 5 and sum(d is not None for d in w) < 3):
        return None
    w = norm(w)
    if any(d is None for d in w) and sum(bool(d) for d in w) >= 4:
        w = [[] if d is None and n == 0 else d for d in w]   # a full spec that leaves a day out means shut that day
    return w


def _dayset(s):
    s = s.lower()
    if re.search(r"daily|every ?day|7 days|seven days|all week|open 24 hours a day", s):
        return set(range(7))
    if "weekday" in s:
        return set(range(5))
    if "weekend" in s:
        return {5, 6}
    out = set()
    toks = re.findall(r"(?:%s)|mo|tu|we|th|fr|sa|su|-|–|—|\bto\b|\bthru\b|\bthrough\b|till|until" % WORD, s)
    prev, rng_ = None, False
    for t in toks:
        k = t[:2]
        if k in IDX and t not in ("to", "th"[:0]) and t not in ("thru", "through"):
            k = IDX[k]
            if rng_ and prev is not None:
                x = prev
                while x != k:
                    x = (x + 1) % 7
                    out.add(x)
                rng_ = False
            out.add(k)
            prev = k
        elif t in ("-", "–", "—", "to", "thru", "through", "till", "until"):
            rng_ = prev is not None
    return out


def _t(s):
    s = s.strip().lower().replace(".", "")
    if "noon" in s:
        return 720, True
    if "midnight" in s:
        return 1440, True
    m = re.match(r"^(\d{1,2})(?::?(\d\d))?\s*([ap])?m?$", s)
    if not m:
        return None, False
    h, mi = int(m[1]), int(m[2] or 0)
    if h > 24 or mi > 59:
        return None, False
    if m[3]:
        if h > 12 or h == 0:
            return (h * 60 + mi, True) if h <= 23 else (None, False)
        return (h % 12 + (12 if m[3] == "p" else 0)) * 60 + mi, True
    return h * 60 + mi, False


def _range(a, b, h24=False):
    x, fx = _t(a)
    y, fy = _t(b)
    if x is None or y is None:
        return None
    if h24 or x >= 780 or (y >= 780 and not fy and not fx):
        return (x, y if y > x else y + 1440) if 60 <= ((y - x) % 1440 or 1440) else None
    if not fx and not fy:
        # "11 - 9" with no am/pm: only the shape every restaurant uses
        if 600 <= x < 780 and 60 <= y <= 720:
            return (x, y + 720)
        if 300 <= x < 600 and 60 <= y <= 240:
            return (x, y + 720)
        return None
    if not fx:
        pm = y >= 720
        c = [x % 720, x % 720 + 720]
        c = [v for v in c if (y - v) % 1440 >= 60]
        if not c:
            return None
        if pm or y <= 360:
            # 11-10pm, 5-10pm, 4-1am
            am = x % 720
            x = am if am >= 420 else am + 720
            if pm and x >= y:
                x = am
        else:
            x = x % 720
    if not fy:
        y0 = y % 720
        y = y0 + 720 if y0 + 720 > x else y0 + 1440
    if y <= x:
        y += 1440
    return (x, y) if 60 <= y - x <= 1440 else None


TM = r"(?:\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?\s?m\.?|p\.?\s?m\.?|a\b|p\b)?|noon|midnight|12\s?noon|12\s?midnight)"
SEP = r"\s*(?:-|–|—|−|‐|‑|~|\bto\b|\btill?\b|\buntil\b|\bthru\b|/)\s*"
TOK = re.compile(rf"""(?ix)
 (?P<date>\b(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+\d{{1,2}}\b|\b\d{{1,2}}/\d{{1,2}}(?:/\d{{2,4}})?\b)
|(?P<hol>christmas|new\ year|thanksgiving|holiday|easter|memorial|labor\ day|july\ 4|4th\ of\ july|super\ bowl|mother|valentine|halloween|\beve\b)
|(?P<skip>happy\ hours?|office|catering|delivery|curbside|drive[- ]?thru|drive[- ]?through|take[- ]?out|takeaway|carry[- ]?out|pick[- ]?up|to[- ]go|brunch\ menu|lunch\ (?:menu|special)|specials?|live\ music|trivia|karaoke|event|box\ office|gift\ shop|call\ center|customer|phone|music|service\ times?|class|tour|patio|rooftop|market|parking|worship|gym|spa|pool|early\ bird|bottomless|late\ night\ (?:menu|happy)|reservations?|wine\ (?:down|night)|half[- ]price|wing\ night)
|(?P<open24>open\ 24(?:\ hours|/7)?|24\ ?hours(?!')|24/7)
|(?P<days>(?:\b(?:{WORD})\b\.?(?:\s*(?:-|–|—|−|‐|‑|&|,|\+|/|\band\b|\bto\b|\bthru\b|\bthrough\b|\btill\b)\s*(?=\b(?:{WORD})\b))?)+|\bdaily\b|\bevery\ ?day\b|\b(?:open\ )?(?:7|seven)\ days(?:\ (?:a|per)\ week)?\b|\bweekdays?\b|\bweekends?\b)
|(?P<time>\b{TM}{SEP}(?:{TM}|close\b|late\b|sell?\ ?out)(?![\w%$]))
|(?P<closed>\bclosed\b)
|(?P<meal>\b(?:breakfast|brunch|lunch|dinner|supper|kitchen|dining\ room|bar|lounge|restaurant|store|cafe|bakery|deli|hours?)\b)
""")


def text(tx):
    """Read a page's day and time lines. Returns (week, sets) where sets counts how
    many separate, different timetables the page shows; more than one is a page
    that covers several branches and is not trusted."""
    if not tx:
        return None, 0
    lines = [l.strip() for l in tx.lower().split("\n")]
    events = []
    for li, ln in enumerate(lines):
        for m in TOK.finditer(ln):
            events.append((m.lastgroup, m[0], li, m.start(), len(ln)))
    weeks, cur, days, dline, bad, gap, pend = [], empty(), None, -9, False, 0, None
    filled = 0

    def push():
        nonlocal cur, filled
        if filled:
            weeks.append(cur)
        cur, filled = empty(), 0

    for i, (k, s, li, pos, ln_len) in enumerate(events):
        if k == "skip":
            # a label only spoils what follows it on the same line or directly under it
            bad = li
            continue
        if k in ("date", "hol"):
            bad = li
            days = None
            continue
        if k == "meal":
            if bad is not False and li > bad:
                bad = False
            continue
        if k == "days":
            ds = _dayset(s)
            if not ds:
                continue
            prev = events[i - 1] if i else None
            if days and prev and prev[0] == "days" and prev[2] >= li - 1 and dline >= li - 1 and not used:
                days = days | ds
            else:
                days = ds
            used = False
            dline = li
            if pend and pend[1] == li:
                iv, _ = pend
                if bad is False or li > bad + 1:
                    for d in days:
                        cur[d] = (cur[d] or []) + [iv]
                    filled += len(days)
                    used = True
            pend = None
            continue
        if bad is not False and li <= bad + (1 if k == "time" and events[i - 1][0] in ("skip", "hol", "date") else 0):
            continue
        if bad is not False and li > bad + 1 and days is not None and dline > bad:
            bad = False
        if k == "time":
            a, b = re.split(SEP, s, maxsplit=1)
            if re.match(r"close|late|sel", b):
                iv = None
            else:
                a2, b2 = re.sub(r"(?<=\d)\.(?=\d\d)", ":", a), re.sub(r"(?<=\d)\.(?=\d\d)", ":", b)
                a2, b2 = re.sub(r"\b([ap])\b\.?$", r"\1m", a2.strip()), re.sub(r"\b([ap])\b\.?$", r"\1m", b2.strip())
                a2, b2 = re.sub(r"([ap])\.?\s?m\.?", r"\1m", a2), re.sub(r"([ap])\.?\s?m\.?", r"\1m", b2)
                a2, b2 = re.sub(r"12\s?(noon|midnight)", r"\1", a2), re.sub(r"12\s?(noon|midnight)", r"\1", b2)
                iv = _range(a2, b2)
            if iv is None:
                continue
            if days is None or li - dline > 3:
                pend = (iv, li)
                continue
            again = [d for d in days if cur[d]]
            if again and not any(iv[0] >= x[1] or iv[1] <= x[0] for d in again for x in cur[d][-1:]):
                # the same day again with overlapping times: a second timetable starts here
                if all(any(iv == x for x in cur[d]) for d in again):
                    used = True
                    continue
                push()
            for d in days:
                cur[d] = (cur[d] or []) + [iv]
            filled += len(days)
            used = True
        elif k == "open24":
            if days is not None and li - dline <= 2:
                for d in days:
                    cur[d] = [(0, 1440)]
                filled += len(days)
                used = True
        elif k == "closed":
            nx = events[i + 1] if i + 1 < len(events) else None
            if days is not None and li - dline <= 1 and not used:
                for d in days:
                    cur[d] = cur[d] or []
                filled += len(days)
                used = True
            elif nx and nx[0] == "days" and nx[2] == li:
                for d in _dayset(nx[1]):
                    if not cur[d]:
                        cur[d] = []
                days = None
    push()
    W = []
    for w in weeks:
        w = norm(w)
        if sum(d is not None for d in w) >= 1 and any(w):
            W.append(w)
    if not W:
        return None, 0
    best = max(W, key=lambda w: sum(d is not None for d in w))
    if sum(d is not None for d in best) < 3:
        return None, 0
    clash = sum(1 for w in W if w is not best and sum(d is not None for d in w) >= 4 and any(a is not None and b is not None and a != b for a, b in zip(w, best)))
    return best, 1 + clash


def enc(week):
    """Compact form for the data files: quarter hours, Monday first; '-' joins
    open and close, '+' joins two sittings, 'x' is closed, '?' is not stated."""
    if not week:
        return ""
    q = lambda t: str(int(round(t / 15)))
    d = ["?" if x is None else "x" if not x else "+".join(q(a) + "-" + q(b) for a, b in x[:3]) for x in week]
    return d[0] if len(set(d)) == 1 else ",".join(d)


if __name__ == "__main__":
    H = lambda *a: list(a)
    f = lambda a, b: [(int(a * 60), int(b * 60))]
    T = [
        ("monday\n4pm-11pm\ntuesday\n4pm-11pm\nwednesday\n4pm-11pm\nthursday\n4pm-12am\nfriday\n4pm-12am\nsaturday\n11am-12am\nsunday\n11am-10pm", [f(16, 23)] * 3 + [f(16, 24)] * 2 + [f(11, 24), f(11, 22)]),
        ("hours\nsun, mon, tue, wed, thur, fri, sat\n7:00 am - 6:00 pm", [f(7, 18)] * 7),
        ("mon–thu 4pm–2am  ·  fri 4pm–3am  ·  sat 12pm–3am  ·  sun 12pm–2am  ·  1239 9th st nw", [f(16, 26)] * 4 + [f(16, 27), f(12, 27), f(12, 26)]),
        ("kitchen open late\nhappy hour\n4 pm to 6 pm · monday through friday\nmon-sun 11am-9pm", [f(11, 21)] * 7),
        ("restaurant hours\nmonday - thursday: 11:00 am - 9:30 pm\nfriday: closed for shabbat\nsaturday: 8:00pm - 11:30 pm\nsunday: 11:30 am - 9:30 pm", [f(11, 21.5)] * 4 + [[], f(20, 23.5), f(11.5, 21.5)]),
        ("retail store hours\nmonday – saturday:  11am – 6pm\nsunday:  closed\n*holiday hours*\nthurs. 12/24:  11am – 4pm\nfri. 12/25:  closed", [f(11, 18)] * 6 + [[]]),
        ("mon - thu: 11 am - 9:30 pm\nfri: 11 am - 1:00 am\nsat: 12 pm - 1:00 am\nsun: 12 pm - 9:30 pm", [f(11, 21.5)] * 4 + [f(11, 25), f(12, 25), f(12, 21.5)]),
        ("open daily 11-9", [f(11, 21)] * 7),
        ("lunch\ntuesday - friday 11:30am - 2:30pm\ndinner\ntuesday - sunday 5pm - 10pm\nclosed mondays", [[]] + [[(690, 870), (1020, 1320)]] * 4 + [f(17, 22)] * 2),
        ("sunday - thursday 11am - 10pm\nfriday & saturday 11am - 11pm", [f(11, 22)] * 4 + [f(11, 23)] * 2 + [f(11, 22)]),
        ("11:00 am – 09:00 pm\nmonday - saturday\nsunday closed", None),
        ("monday closed\ntuesday-saturday 5-10pm\nsunday 4-9pm", [[]] + [f(17, 22)] * 5 + [f(16, 21)]),
        ("open 24 hours\ndaily\nopen 24 hours", [f(0, 24)] * 7),
        ("mon 7a-3p\ntue 7a-3p\nwed 7a-3p\nthu 7a-3p\nfri 7a-3p\nsat 8a-3p\nsun 8a-3p", [f(7, 15)] * 5 + [f(8, 15)] * 2),
        ("weekdays 6:30am-7pm\nweekends 7am-7pm", [f(6.5, 19)] * 5 + [f(7, 19)] * 2),
        ("location a\nmonday-sunday 11am-9pm\nlocation b\nmonday-sunday 10am-11pm", "2sets"),
    ]
    bad = 0
    for t, want in T:
        got, n = text(t)
        ok = (n > 1) if want == "2sets" else got == want
        bad += not ok
        print("ok " if ok else "BAD", t[:50].replace("\n", " / "), "" if ok else (got, n))
    O = [("Mo-Fr 10:30-24:00; Sa-Su 00:00-01:00,10:30-24:00", [f(10.5, 24)] * 4 + [f(10.5, 25)] * 2 + [f(10.5, 24)]), ("Mo-Sa 06:30-22:00; Su closed", [f(6.5, 22)] * 6 + [[]]), ("Mo-Th,Sa-Su 08:00-20:00", [f(8, 20)] * 4 + [None] + [f(8, 20)] * 2), ("Mo-Su 00:00-24:00", [f(0, 24)] * 7)]
    for t, want in O:
        got = osm(t)
        ok = got == want
        bad += not ok
        print("ok " if ok else "BAD", t, "" if ok else got)
    L = [({"openingHours": ["Mo-Th 11:00-22:00", "Fr-Sa 11:00-23:00", "Su 12:00-21:00"]}, [f(11, 22)] * 4 + [f(11, 23)] * 2 + [f(12, 21)]), ({"openingHours": "Mo,Tu,We,Th,Fr,Sa,Su 09:00-17:00"}, [f(9, 17)] * 7),
         ({"openingHoursSpecification": [{"dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday"], "opens": "16:00", "closes": "02:00"}, {"dayOfWeek": "https://schema.org/Friday", "opens": "4:00 PM", "closes": "00:00"}, {"dayOfWeek": "Saturday", "opens": "12:00:00", "closes": "23:59"}]}, [f(16, 26)] * 4 + [f(16, 24), f(12, 24), []])]
    for t, want in L:
        got = ld(t)
        ok = got == want
        bad += not ok
        print("ok " if ok else "BAD", str(t)[:60], "" if ok else got)
    print(enc(T[9][1]), enc([f(11, 22)] * 7), "failures", bad)
