#!/usr/bin/env python3
"""Voiceover for the videos: an open-source voice (Kokoro) reads each scene's line.

    python tts.py check                 is the voice available here?
    python tts.py say "text" out.wav    one line, to listen to

Why a voice: the competitor map countdowns that pull 4K-25K views on ~16K followers all talk from
the first frame, while ours were silent and static for 5-6 seconds (social/lab/expert-review.md).

The engine runs in its own Python environment (kokoro-onnx + onnxruntime) beside two model files
(kokoro-v1.0.onnx, voices-v1.0.bin), so it can't disturb the pipeline's own packages. Point
SAVORSCOUT_TTS_PYTHON at that environment's python and SAVORSCOUT_TTS_DIR at the model folder;
otherwise ~/.local/share/savorscout-tts/ (then ~/.cache/savorscout-tts/) is used. When neither is there, videos are built exactly
as before, without a voice, and the build says so: a missing voice never breaks a batch."""

import hashlib
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
# Dec 13 (owner): "Use an open-source voice model run locally for the skits and hooks, so voices can be generated in
# bulk without the ElevenLabs character limit. The goal is a Cluely-style, very attention-grabbing tone." Kokoro is
# that model (Apache-2.0, runs here on the CPU, no character limit). The countdown voice, hook included, is a blend:
# 60% af_heart (Kokoro's clearest voice) and 40% af_sarah, at 1.25x. Measured on Dec 13 against 22 voices, blends
# and speeds: about 20% more pitch movement than af_heart alone (3.25 vs 2.73 semitones), a brighter pitch (~200 Hz)
# and a question that doesn't fall flat at the end, at ~195 words a minute. A voice is a name ("af_heart") or a
# blend ("af_heart:0.6+af_sarah:0.4", weights adding up to 1).
VOICE = os.environ.get("SAVORSCOUT_TTS_VOICE", "af_heart:0.6+af_sarah:0.4")
SPEED = float(os.environ.get("SAVORSCOUT_TTS_SPEED", "1.25"))
# Every local line then goes through the same chain, so it cuts through music the way creator audio does: rumble
# and mud out, presence and air up, then compressed (even, close, loud) and limited.
POLISH = ("highpass=f=80,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1.2:g=3,highshelf=f=9000:g=2,"
          "acompressor=threshold=-30dB:ratio=5:attack=2:release=40:makeup=4,alimiter=limit=0.93:level=false")

# Names a text-to-speech engine would misread: spoken the way students say them.
SAY_AS = {"UMass": "You Mass", "UAlbany": "U Albany", "UMaryland": "U Maryland", "WashU": "Wash U", "UChicago": "U Chicago", "UConn": "You Conn", "Eau Claire": "Oh Claire", "UPenn": "U Penn", "CU Boulder": "C U Boulder",
          "Texas A&M": "Texas A and M", "A&M": "A and M", "UC ": "U C ", "UH-": "U H ", "St.": "Saint", "SUNY": "Soo-nee",
          "CUNY": "Kyoo-nee",
          # Nov 28: said as words, not letters
          "SWAC": "Swack", "FAMU": "Fam-you", "UTEP": "You-tep", "PASSHE": "Pass-ee"}
KEEP_WORDS = {"SUNY", "CUNY", "NASA"}


def speakable(text):
    """The line as the voice should read it: no markup, acronyms spelled out, units spoken."""
    t = re.sub(r"[*_]", "", text)
    for k, v in SAY_AS.items():
        t = t.replace(k, v)
    t = re.sub(r"\b10-minute\b", "ten-minute", t)
    t = re.sub(r"#\s?(\d+)", r"number \1", t)
    t = t.replace("&", " and ")
    # MIT, NYU, UCLA, GW, BU -> letter by letter.
    t = re.sub(r"\b([A-Z]{2,5})\b", lambda m: m.group(1) if m.group(1) in KEEP_WORDS else " ".join(m.group(1)), t)
    return re.sub(r"\s+", " ", t).strip()


def engine():
    """(python, model dir) for the voice, or None when it isn't installed here."""
    bases = [os.path.expanduser("~/.local/share/savorscout-tts"), os.path.expanduser("~/.cache/savorscout-tts")]
    if os.environ.get("SAVORSCOUT_TTS_DIR"):
        bases.insert(0, os.environ["SAVORSCOUT_TTS_DIR"])
    for d in bases:
        py = os.environ.get("SAVORSCOUT_TTS_PYTHON") or os.path.join(d, "venv", "bin", "python")
        if os.path.exists(py) and all(os.path.exists(os.path.join(d, f)) for f in ("kokoro-v1.0.onnx", "voices-v1.0.bin")):
            return py, d
    return None


WORKER = r"""
import json, sys
import soundfile as sf
from kokoro_onnx import Kokoro
job = json.load(sys.stdin)
k = Kokoro(job["dir"] + "/kokoro-v1.0.onnx", job["dir"] + "/voices-v1.0.bin")
voice = job["voice"]
if ":" in voice or "+" in voice:            # a blend: "af_heart:0.6+af_sarah:0.4"
    parts = [p.partition(":") for p in voice.split("+")]
    voice = sum(k.get_voice_style(n) * float(w or 1) for n, _, w in parts).astype("float32")
out = []
for line in job["lines"]:
    audio, sr = k.create(line["text"], voice=voice, speed=job["speed"], lang="en-us")
    sf.write(line["out"], audio, sr)
    out.append({"out": line["out"], "seconds": len(audio) / sr})
print(json.dumps(out))
"""


def polish(path):
    """The line through POLISH (cached beside it; the length doesn't change)."""
    out = path[:-4] + f"-pol{hashlib.sha1(POLISH.encode()).hexdigest()[:6]}.wav"
    if not os.path.exists(out):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-af", POLISH, out], check=True)
    return out


def synth(texts, cache_dir, voice=VOICE, speed=SPEED, polished=True):
    """Speak each text (cached by wording and voice). Returns [(wav path, seconds)], or None without
    an engine. The paths are the POLISH versions unless polished=False."""
    eng = engine()
    if not eng:
        return None
    os.makedirs(cache_dir, exist_ok=True)
    meta_path = os.path.join(cache_dir, "voice-cache.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    paths, todo = [], []
    for t in texts:
        spoken = speakable(t)
        key = hashlib.sha1(f"{voice}|{speed}|{spoken}".encode()).hexdigest()[:16]
        path = os.path.join(cache_dir, f"say-{key}.wav")
        paths.append((path, key))
        if key not in meta or not os.path.exists(path):
            todo.append({"text": spoken, "out": path, "key": key})
    if todo:
        job = {"dir": eng[1], "voice": voice, "speed": speed, "lines": [{"text": x["text"], "out": x["out"]} for x in todo]}
        r = subprocess.run([eng[0], "-c", WORKER], input=json.dumps(job), capture_output=True, text=True, timeout=900)
        if r.returncode != 0:
            raise RuntimeError(f"voice failed: {r.stderr[-400:]}")
        done = {d["out"]: d["seconds"] for d in json.loads(r.stdout.strip().splitlines()[-1])}
        for x in todo:
            meta[x["key"]] = {"seconds": done[x["out"]], "text": x["text"]}
        json.dump(meta, open(meta_path, "w"), indent=1)
    return [(polish(p) if polished else p, meta[k]["seconds"]) for p, k in paths]


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    if a[0] == "check":
        e = engine()
        print(f"voice ready: python {e[0]}, models {e[1]}, voice {VOICE}" if e else "no voice installed (videos build without one)")
    elif a[0] == "say" and len(a) >= 3:
        res = synth([a[1]], os.path.dirname(os.path.abspath(a[2])) or ".")
        if not res:
            sys.exit("no voice installed")
        os.replace(res[0][0], a[2])
        print(f"{a[2]}: {res[0][1]:.2f}s  ({speakable(a[1])})")
    else:
        sys.exit(__doc__)
