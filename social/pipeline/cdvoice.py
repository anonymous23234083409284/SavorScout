#!/usr/bin/env python3
"""Countdown voiceovers recorded with ElevenLabs: RETIRED on Dec 13.

The owner (Dec 13): "Use an open-source voice model run locally for the skits and hooks, so voices can be generated
in bulk without the ElevenLabs character limit. The goal is a Cluely-style, very attention-grabbing tone that pulls
people to the website." So reel.py now has the local voice (tts.py: Kokoro, the af_heart/af_sarah blend at 1.25x,
through tts.POLISH) read every countdown line, the hook included. There is no hook step any more: build as usual.

What stays here is take(): reel.py still plays a line recorded before Dec 13 wherever one exists for the exact words
(countdowns up to Dec 9 have ElevenLabs hooks, plus one on Dec 14b; the free characters ran out after that, so the
countdowns built for Dec 10-21 already open in the local voice), so rebuilding an old video keeps its sound. Takes live
in social/show/takes/cd-<date>-<id>/. No new takes are made: the old commands (lines, hooks, hooks-all, hook, cut,
cut-hooks) stop with this note.

    python cdvoice.py recorded <date> [<date>...]   which of those days' countdowns open with a recorded hook"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import show

# Before Dec 13: ElevenLabs eleven_v4, "Liam" for whole reads and "Laura" for hooks (the owner's Nov 18 direction).
WHO = "countdown"


def videos(date):
    return json.load(open(os.path.join(show.SOCIAL, "batches", date, "videos.json")))["videos"]


def folder(date, vid):
    return os.path.join(show.TAKES, f"cd-{date}-{vid}")


def take(date, vid, text):
    """(path, seconds) of the recorded line for these exact words, or None."""
    d = folder(date, vid)
    if not os.path.isdir(d):                   # a second batch for the day (2026-11-21b) keeps its takes under that name
        import glob
        alt = sorted(glob.glob(os.path.join(show.TAKES, f"cd-{date[:10]}?-{vid}")))
        if not alt:
            return None
        d = alt[0]
    k = show.line_key(WHO, text)
    hit = sorted(f for f in os.listdir(d) if k in f)
    if not hit:
        return None
    p = os.path.join(d, hit[0])
    return p, len(show.read_wav(p)) / show.SR


def missing_hooks(dates):
    """[(date, video id, hook line)] for every video in those batches whose hook isn't recorded yet."""
    out = []
    for date in dates:
        for v in videos(date):
            t = next(s["say"] for s in v["scenes"] if s.get("say"))
            if not take(date, v["id"], t):
                out.append((date, v["id"], t))
    return out


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == "recorded":
        todo = {(d, v) for d, v, _ in missing_hooks(a[1:])}
        for date in a[1:]:
            for v in videos(date):
                print(f"{date} {v['id']:32} {'local voice' if (date, v['id']) in todo else 'recorded hook (before Dec 13)'}")
    else:
        sys.exit(__doc__)
