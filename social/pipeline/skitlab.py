#!/usr/bin/env python3
"""Skits that learn: keep the scripts that work, stop the ones that don't, and tell the writer which is which.

    python skitlab.py score            # score every posted skit script against the countdowns of the same week
    python skitlab.py brief            # what the day's writer reads before writing: keeps, kills, taste, quota
    python skitlab.py taste <script> good|bad "why, in the owner's words"   # record the owner's verdict
    python skitlab.py check <bank file> # a new script against the taste rules (run after show.py bank lint)
    python skitlab.py screen <script id>...   # put new scripts in front of the test audience (show/audience/SCREENING.md)

Why (the owner, Jan 1 2027): "can you just iterate based on what works and stop what doesn't in terms of skit
scripts?" He called "Day 4" decent (friends can't decide where to eat; cut to DAY 4, same car, all skeletons;
Scout knocks: "I literally have a list.") and three others terrible (a grandmother's video call, a "meal plan"
card, "the laundromat was always tacos"). Numbers through Dec 18: 14 skits on TikTok, median about 150 views and
no shares, against about 280 for countdowns; the Dec 15-16 skits held viewers 3-6 seconds.

The ledger (social/show/ledger.json) has one row per bank script: its shape, every post, a status and a reason.
  trial  never posted, or posted under 3 days ago
  keep   beat the week's countdowns on TikTok (views at or over their median), or held viewers (average watch at
         40%+ of its length), or got shared (3+ shares per 1,000 views); or the owner called it funny
  rerun  in between: one more post on another campus, then judged again
  kill   under half the week's countdown median with under 25% watched; or the owner called it not funny;
         or a rerun that still missed. A killed script is never posted again.
The owner's verdict outranks the numbers, both ways. A shape (format + punchline type) whose last three scripts
were all killed rests for 30 days; a shape with a keep gets the next two new scripts.
"""
import datetime as dt
import json
import os
import re
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOCIAL = os.path.dirname(HERE)
SHOW = os.path.join(SOCIAL, "show")
LEDGER = os.path.join(SHOW, "ledger.json")
TASTE = os.path.join(SHOW, "taste.md")
sys.path.insert(0, HERE)
import perf  # noqa: E402

KEEP_VIEWS, KEEP_WATCH, KEEP_SHARES = 1.0, 0.40, 3.0      # x countdown median, share of length, per 1,000 views
KILL_VIEWS, KILL_WATCH = 0.5, 0.25
REST_DAYS = 30


def jload(p, d):
    try:
        return json.load(open(p))
    except (OSError, ValueError):
        return d


def ledger():
    return jload(LEDGER, {"scripts": {}})


def save(led):
    json.dump(led, open(LEDGER, "w"), indent=1, ensure_ascii=False)


def episode_bank():
    """episode id -> bank script id, from social/show/episodes/*.json."""
    out, d = {}, os.path.join(SHOW, "episodes")
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        ep = jload(os.path.join(d, f), {})
        if ep.get("id"):
            out[ep["id"]] = ep.get("bank") or ep["id"]
    return out


def rows():
    r = perf.labelled(0)
    return r[0] if isinstance(r, tuple) else r


def countdown_median(all_rows, day, span=7):
    d0 = dt.date.fromisoformat(day)
    v = [r["views"] for r in all_rows if r["service"] == "tiktok" and r["kind"] == "countdown"
         and abs((dt.date.fromisoformat(r["day"]) - d0).days) <= span]
    return statistics.median(v) if v else None


def judge(post, base):
    """keep / rerun / kill for one TikTok post, with the reason in plain words."""
    views, secs, watch, shares = post["views"], post.get("seconds") or 0, post.get("watch") or 0, post.get("shares") or 0
    rel = views / base if base else None
    held = watch / secs if secs else None
    spk = 1000 * shares / views if views else 0
    facts = f"{views} views vs {base:.0f} countdown median" if base else f"{views} views"
    if held is not None:
        facts += f", {held:.0%} watched"
    facts += f", {shares} shares"
    if (rel is not None and rel >= KEEP_VIEWS) or (held is not None and held >= KEEP_WATCH) or spk >= KEEP_SHARES:
        return "keep", facts
    if (rel is None or rel < KILL_VIEWS) and (held is None or held < KILL_WATCH):
        return "kill", facts
    return "rerun", facts


def score():
    led, banks = ledger(), episode_bank()
    allr = rows()
    # a post counts once it was 3+ days old when the numbers were pulled (stats.json "pulled"), not 3 days old today
    pulled = (jload(os.path.join(SOCIAL, "stats.json"), {}).get("pulled") or dt.date.today().isoformat())[:10]
    today = dt.date.fromisoformat(pulled)
    seen = set()
    for r in allr:
        if r["kind"] != "skit" or r["service"] != "tiktok" or (r["id"], r["day"]) in seen:
            continue
        seen.add((r["id"], r["day"]))
        sid = banks.get(r["id"], r["id"])
        s = led["scripts"].setdefault(sid, {"format": r.get("format"), "shape": None, "posts": [], "status": "trial"})
        if not any(p["episode"] == r["id"] and p["day"] == r["day"] for p in s["posts"]):
            s["posts"].append({"episode": r["id"], "day": r["day"], "views": r["views"], "watch": r.get("watch"),
                               "seconds": r.get("seconds"), "shares": r.get("shares")})
    for sid, s in led["scripts"].items():
        if s.get("owner"):                       # the owner's verdict stands
            s["status"] = "keep" if s["owner"]["verdict"] == "good" else "kill"
            s["reason"] = "owner: " + s["owner"]["why"]
            continue
        judged = [p for p in s["posts"] if (today - dt.date.fromisoformat(p["day"])).days >= 3]
        if not judged:
            s["status"], s["reason"] = "trial", "waiting for 3 days of numbers"
            continue
        verdicts = []
        for p in judged:
            post = {"views": p["views"], "seconds": p.get("seconds"), "watch": p.get("watch"), "shares": p.get("shares")}
            verdicts.append(judge(post, countdown_median(allr, p["day"])))
        v, why = verdicts[-1]
        if v == "rerun" and len(verdicts) >= 2:
            v = "kill"
        s["status"], s["reason"] = v, why
    save(led)
    for sid, s in sorted(led["scripts"].items(), key=lambda kv: kv[1]["status"]):
        print(f"{s['status']:6} {sid:28} {s.get('format') or '':9} {s.get('reason', '')}")


def resting_shapes(led):
    by = {}
    for sid, s in led["scripts"].items():
        if s.get("shape") and s["status"] in ("keep", "kill"):
            last = max((p["day"] for p in s["posts"]), default=s.get("owner", {}).get("day", "1970-01-01"))
            by.setdefault(s["shape"], []).append((last, s["status"]))
    out = {}
    for shape, v in by.items():
        v.sort()
        if len(v) >= 3 and all(st == "kill" for _, st in v[-3:]):
            until = dt.date.fromisoformat(v[-1][0]) + dt.timedelta(days=REST_DAYS)
            if until >= dt.date.today():
                out[shape] = until.isoformat()
    return out


def brief():
    led = ledger()
    keeps = {k: s for k, s in led["scripts"].items() if s["status"] == "keep"}
    kills = {k: s for k, s in led["scripts"].items() if s["status"] == "kill"}
    reruns = [k for k, s in led["scripts"].items() if s["status"] == "rerun"]
    rest = resting_shapes(led)
    print("# Skit brief\n")
    print(open(TASTE).read() if os.path.exists(TASTE) else "(no taste file)")
    print("\n## Keep (write new scripts in these shapes; never copy the joke)")
    for k, s in keeps.items():
        print(f"- {k} [{s.get('shape')}]: {s.get('reason')}")
    print("\n## Killed (never post again; don't write in a shape that is resting)")
    for k, s in kills.items():
        print(f"- {k} [{s.get('shape')}]: {s.get('reason')}")
    if rest:
        print("\n## Resting shapes: " + ", ".join(f"{k} until {v}" for k, v in rest.items()))
    if reruns:
        print("\n## One more post on a new campus: " + ", ".join(reruns))
    lessons = os.path.join(SHOW, "audience", "lessons.md")
    if os.path.exists(lessons):
        print("\n" + open(lessons).read())
    print("\n## Today: write 8 premises in one line each, drop any that fail the taste rules, build the best 2"
          " (one in a keep shape, one new shape). Put each new script in the ledger with its shape and its joke in one"
          " sentence before building, then screen both (skitlab.py screen) and rewrite until they pass, 3 rounds at most.")


def taste(sid, verdict, why):
    led = ledger()
    s = led["scripts"].setdefault(sid, {"format": None, "shape": None, "posts": [], "status": "trial"})
    s["owner"] = {"verdict": verdict, "why": why, "day": dt.date.today().isoformat()}
    s["status"] = "keep" if verdict == "good" else "kill"
    s["reason"] = "owner: " + why
    save(led)
    print(f"{sid}: {s['status']} ({why})")


WORD = re.compile(r"[A-Za-z0-9']+")


def check(path):
    """The taste rules a script must pass, on top of show.py's own lint."""
    txt = open(path).read()
    bad = 0
    for block in txt.split("\n== ")[1:]:
        head, *lines = block.strip().split("\n")
        sid = head.split("|")[0].strip()
        spoken = [l.split(">", 1)[1] for l in lines if ">" in l and not l.startswith("#")]
        words = sum(len(WORD.findall(l)) for l in spoken)
        scout = [l for l in lines if l.startswith("S ") and ">" in l and not l.startswith("S deadpan > Savor")]
        picture = any(l.startswith(("!", "MEME", "CARD", "TITLE", "PIC")) for l in lines)
        first = len(WORD.findall(spoken[0])) if spoken else 0
        problems = []
        if words > 45:
            problems.append(f"{words} spoken words (45 max: the joke is a picture, not a speech)")
        if len(scout) > 2:
            problems.append(f"Scout speaks {len(scout)} times (2 max, the last one short)")
        if not picture:
            problems.append("no silent beat, card or meme: nothing for the eye to laugh at")
        if first > 7:
            problems.append(f"first line {first} words (7 max)")
        led = ledger()["scripts"].get(sid)
        if led and led["status"] == "kill":
            problems.append("this script was killed: " + led.get("reason", ""))
        bad += bool(problems)
        print(f"{'FAIL' if problems else 'ok  '} {sid}" + ("".join(f"\n     - {p}" for p in problems)))
    sys.exit(1 if bad else 0)


def screen(ids):
    """Every new skit goes to the test audience before it can post (show/audience/SCREENING.md)."""
    import audience
    packets = []
    for sid in ids:
        mp4 = os.path.join(SOCIAL, "out", "show", sid, sid + ".mp4")
        ep_file = os.path.join(SHOW, "episodes")
        ep = next((os.path.join(ep_file, f) for f in sorted(os.listdir(ep_file)) if f.endswith(".json")
                   and (jload(os.path.join(ep_file, f), {}).get("bank") == sid or f[11:-5] == sid)), None) if os.path.isdir(ep_file) else None
        vid = (jload(ep, {}) or {}).get("id") if ep else None
        mp4 = next((p for p in (mp4, os.path.join(SOCIAL, "out", "show", vid or "-", (vid or "-") + ".mp4")) if os.path.exists(p)), None)
        packets.append(audience.packet(ep or sid, video=mp4, mode=None if mp4 else "board", name_as=sid))
    name = f"{dt.date.today().isoformat()}-{'-'.join(ids)[:40]}"
    audience.session(name, packets)


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] not in ("score", "brief", "taste", "check", "screen"):
        print(__doc__); sys.exit(2)
    {"score": lambda: score(), "brief": lambda: brief(), "taste": lambda: taste(a[1], a[2], a[3]),
     "check": lambda: check(a[1]), "screen": lambda: screen(a[1:])}[a[0]]()
