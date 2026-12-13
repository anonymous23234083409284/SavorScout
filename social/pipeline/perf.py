#!/usr/bin/env python3
"""What performs: every posted video's numbers from Buffer, grouped by kind, and the day's mix that follows.

    python make_day.py stats             # pull the numbers from Buffer first (at most 25 requests a run)
    python perf.py report [days]         # by kind: posts, median and mean views, best, TikTok watch time
    python perf.py mix <date>            # the day's mix (countdowns vs skits) and the skit formats to make

Kinds come from the batches: a skit is in a batch's "show" list (kind "skit", by its format: hotline, read,
mascot...); a countdown's id ends in -countdown; a ranking ends in -walkable or -rivalry; anything else is
"other". A post counts once it is 3 days old, so a video still gathering views doesn't drag a median down.

The mix (the owner's direction, Dec 13: skits come back beside the countdowns): each day is 6 videos, 4 countdowns
in <date> and 2 skits in <date>b, until the numbers say otherwise:
  - 6+ skits counted and their TikTok median at or above the countdowns' (last 14 days): 3 countdowns + 3 skits;
  - 6+ skits counted and their median at twice the countdowns' or more: 2 countdowns + 4 skits;
  - 10+ skits counted and their median under half the countdowns': 5 countdowns + 1 skit (the best format only),
    and say so in the report: the owner asked for skits, so they never drop to zero without the owner's say.
Skit formats: one slot goes to the format with the best median (2+ posts), one to the least-tried format; a format
whose last 3 posts all scored under half the countdowns' median rests for 14 days.
"""
import datetime as dt
import json
import os
import re
import statistics
import sys

SOCIAL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BATCHES = os.path.join(SOCIAL, "batches")
SHOW = os.path.join(SOCIAL, "show")
SHORT_FORM = ("tiktok", "youtube", "instagram")
SKITS_SINCE = "2026-12-14"   # the new skits (Duolingo/Cluely style); the Nov 16-19 ones are history, shown apart


def jload(path, default=None):
    try:
        return json.load(open(path))
    except (OSError, ValueError):
        return default


def catalogue():
    """id -> [(batch date, kind, format, seconds)], every video any batch ever made."""
    out = {}
    for b in sorted(os.listdir(BATCHES)) if os.path.isdir(BATCHES) else []:
        spec = jload(os.path.join(BATCHES, b, "videos.json"))
        if not spec:
            continue
        day = spec.get("date") or b[:10]
        for v in spec.get("videos", []):
            vid = v.get("id", "")
            kind = "countdown" if "countdown" in vid else "ranking" if re.search(r"-(walkable|rivalry)$", vid) else "other"
            out.setdefault(vid, []).append((day, kind, None, None))
        for s in spec.get("show", []):
            out.setdefault(s["id"], []).append((day, "skit", s.get("format"), s.get("seconds")))
    return out


def labelled(min_age_days=3):
    """Every short-form post with its kind, format and length, from social/stats.json."""
    stats = jload(os.path.join(SOCIAL, "stats.json"), {})
    cat = catalogue()
    now = dt.datetime.now(dt.timezone.utc)
    rows = []
    for p in stats.get("posts", []):
        if p.get("service") not in SHORT_FORM or not p.get("sent"):
            continue
        sent = dt.datetime.fromisoformat(p["sent"].replace("Z", "+00:00"))
        if (now - sent).days < min_age_days:
            continue
        day = sent.date().isoformat()
        have = cat.get(p.get("what"), [])
        # ids repeat across dates: the latest batch on or before the day it went out (a day early in Nov)
        match = [h for h in have if h[0] <= day] or [h for h in have if h[0] <= (sent.date() + dt.timedelta(days=1)).isoformat()]
        date, kind, fmt, sec = (max(match) if match else (day, "other", None, None))
        rows.append({"service": p["service"], "id": p.get("what"), "day": day, "kind": kind, "format": fmt, "seconds": sec,
                     "views": p.get("views") or 0, "watch": p.get("avg_watch_s"), "likes": p.get("likes") or 0,
                     "shares": p.get("shares") or 0, "comments": p.get("comments") or 0})
    return rows, stats.get("pulled")


def summary(rows):
    v = [r["views"] for r in rows]
    w = [r["watch"] for r in rows if r.get("watch") is not None]
    best = max(rows, key=lambda r: r["views"]) if rows else None
    return {"n": len(rows), "median": statistics.median(v) if v else 0, "mean": round(statistics.mean(v)) if v else 0,
            "watch": round(statistics.median(w), 1) if w else None, "best": (best["id"], best["views"]) if best else None}


def baseline(rows, day, span=14):
    """The countdowns' TikTok median over the span days before <day>."""
    lo = (dt.date.fromisoformat(day) - dt.timedelta(days=span)).isoformat()
    cd = [r for r in rows if r["service"] == "tiktok" and r["kind"] == "countdown" and lo <= r["day"] < day]
    return summary(cd)


def report(days=None):
    rows, pulled = labelled()
    if days:
        lo = (dt.date.today() - dt.timedelta(days=int(days))).isoformat()
        rows = [r for r in rows if r["day"] >= lo]
    print(f"Buffer numbers pulled {pulled}; posts 3+ days old" + (f", last {days} days" if days else ""))
    for service in SHORT_FORM:
        mine = [r for r in rows if r["service"] == service]
        if not mine:
            continue
        print(f"\n{service}: {len(mine)} posts")
        print(f"  {'kind':<22}{'posts':>6}{'median':>9}{'mean':>8}{'watch s':>9}  best")
        groups = {}
        for r in mine:
            key = r["kind"] if r["kind"] != "skit" else f"skit: {r['format']}" + (" (Nov)" if r["day"] < SKITS_SINCE else "")
            groups.setdefault(key, []).append(r)
        for key, g in sorted(groups.items(), key=lambda kv: -summary(kv[1])["median"]):
            s = summary(g)
            print(f"  {key:<22}{s['n']:>6}{s['median']:>9}{s['mean']:>8}{(s['watch'] if s['watch'] is not None else '-'):>9}  "
                  f"{s['best'][0]} {s['best'][1]}")
    tt = [r for r in rows if r["service"] == "tiktok"]
    if tt:
        last = max(r["day"] for r in tt)
        b = baseline(rows, (dt.date.fromisoformat(last) + dt.timedelta(days=1)).isoformat())
        print(f"\nCountdowns on TikTok, last 14 days: {b['n']} posts, median {b['median']}, best {b['best']}")


def mix(day):
    rows, pulled = labelled()
    base = baseline(rows, day)
    skits = [r for r in rows if r["service"] == "tiktok" and r["kind"] == "skit" and r["day"] >= SKITS_SINCE]
    s = summary(skits)
    m = base["median"] or 1
    if s["n"] >= 10 and s["median"] < m / 2:
        n_cd, n_sk, why = 5, 1, f"skits' median {s['median']} is under half the countdowns' {base['median']}: tell the owner"
    elif s["n"] >= 6 and s["median"] >= 2 * m:
        n_cd, n_sk, why = 2, 4, f"skits' median {s['median']} is twice the countdowns' {base['median']} or more"
    elif s["n"] >= 6 and s["median"] >= m:
        n_cd, n_sk, why = 3, 3, f"skits' median {s['median']} is at or above the countdowns' {base['median']}"
    else:
        n_cd, n_sk, why = 4, 2, (f"{s['n']} skits counted so far (6 needed to move the mix)" if s["n"] < 6
                                 else f"skits' median {s['median']} vs the countdowns' {base['median']}")
    print(f"{day}: {n_cd} countdowns in {day} + {n_sk} skits in {day}b ({why}). Buffer numbers pulled {pulled}.")
    # formats: best record vs least tried; rest a format whose last 3 all scored under half the baseline
    by = {}
    for r in sorted(skits, key=lambda r: r["day"]):
        by.setdefault(r["format"], []).append(r)
    bank = bank_formats()
    rested = {f for f, g in by.items() if len(g) >= 3 and all(r["views"] < m / 2 for r in g[-3:])
              and (dt.date.fromisoformat(day) - dt.date.fromisoformat(g[-1]["day"])).days < 14}
    open_ = [f for f in bank if f not in rested]
    ranked = sorted((f for f in by if f in open_ and len(by[f]) >= 2), key=lambda f: -summary(by[f])["median"])
    built = {}                                  # skits already in a batch count as tried, posted or not
    for vid, have in catalogue().items():
        for date, kind, fmt, _ in have:
            if kind == "skit" and date >= SKITS_SINCE:
                built[fmt] = built.get(fmt, 0) + 1
    tried = sorted(open_, key=lambda f: (built.get(f, 0), PREFER.index(f) if f in PREFER else 99))
    picks = []
    if ranked:
        picks.append((ranked[0], f"best median so far ({summary(by[ranked[0]])['median']} over {len(by[ranked[0]])})"))
    elif "mascot" in open_:                     # no format has numbers yet: the owner's ask (Dec 13) leads
        picks.append(("mascot", "the Duolingo-style skits the owner asked for, until a format has 2+ posts with numbers"))
    for f in tried:
        if len(picks) >= n_sk:
            break
        if f not in [p[0] for p in picks]:
            picks.append((f, f"least tried ({built.get(f, 0)} built since {SKITS_SINCE}, {len(by.get(f, []))} with numbers)"))
    for f, why in picks[:n_sk]:
        print(f"  skit format {f}: {why}. Scripts: {', '.join(fresh(f, day)[:6]) or 'none fresh: write one'}")
    if rested:
        print("  resting (3 under half the countdowns' median):", ", ".join(sorted(rested)))
    for f, g in sorted(by.items()):
        x = summary(g)
        print(f"  {f:<10} {x['n']} posted, median {x['median']}, watch {x['watch']} s")


# Formats to try first, in order: the Duolingo-style mascot bits, then Scout's calls and readings (Cluely-style cold
# opens with one blunt character), then the rest of the bank.
PREFER = ["mascot", "hotline", "read", "reveal", "rescue", "premise", "confession", "series", "pov", "types", "signs"]
NO_FACE = {"spiral", "stages", "withheld", "ranking", "scripts"}   # narrator-over-memes formats stay parked (Nov 18)


def bank_formats():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import show
    return sorted({sc["format"] for sc in show.bank_scripts().values()
                   if sc["format"] not in NO_FACE and "narrator" not in sc["cast"]})


def fresh(fmt, day):
    """The format's bank scripts not made in the 14 days before <day> (or for any later day), least made first."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import show
    made = {}
    for f in os.listdir(os.path.join(SHOW, "episodes")) if os.path.isdir(os.path.join(SHOW, "episodes")) else []:
        if f.endswith(".json"):
            e = jload(os.path.join(SHOW, "episodes", f)) or {}
            if e.get("bank"):
                made.setdefault(e["bank"], []).append(f[:10])
    lo = (dt.date.fromisoformat(day) - dt.timedelta(days=14)).isoformat()
    ok = [sc["id"] for sc in show.bank_scripts().values() if sc["format"] == fmt and "narrator" not in sc["cast"]
          and not any(d >= lo for d in made.get(sc["id"], []))]   # made in the last 14 days, or for a later day
    return sorted(ok, key=lambda i: len(made.get(i, [])))


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] == "report":
        report(a[1] if len(a) > 1 else None)
    elif a[0] == "mix":
        mix(a[1] if len(a) > 1 else dt.date.today().isoformat())
    else:
        sys.exit(__doc__)
