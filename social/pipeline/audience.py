#!/usr/bin/env python3
"""The test audience: ten made-up viewers watch a skit, say where a joke falls flat, and the writer fixes it.

The owner, Jan 2 2027: "I don't want to know if it can go viral, I need you to be able to change based on if it's a
bad joke ... a tool which should be designed for you to test the reel against a fake, but extremely accurate,
audience. Based on the feedback of this audience, you need to change the joke of the skits or whatever needs to
be changed accordingly."

    python audience.py packet <episode.json | bank id | anchor id> [--video x.mp4] [--board] [--text] [--as NAME]
          what a viewer sees: the first 1.5 s (hook.jpg), the whole video at 2 frames a second (frames.jpg),
          and a second-by-second sheet of what is heard and shown (sheet.md). --video uses a rendered mp4;
          --board draws a storyboard from stills of rendered skits (show/audience/frames.json), for a rewrite
          that isn't rendered yet; --text is the sheet alone (used to calibrate on scripts that were never made)
    python audience.py session <name> <packet dir>... [--viewers maya,jordan] [--seed N]
          writes one prompt per viewer (out/audience/sessions/<name>/prompts/<viewer>.md); each viewer gets the
          videos in their own random order. A Claude session then runs one sub-agent per viewer (SCREENING.md
          in show/audience says how); each writes responses/<viewer>.json
    python audience.py tally <name>          scores, where people left, which beats fell flat, what to fix
    python audience.py calibrate <name>      a session over the calibration set: does the panel agree with the
                                             owner's verdicts and with how long real TikTok viewers watched?
    python audience.py compare <old> <new>   the same viewers on two versions of a skit (paired, viewer by viewer)
    python audience.py record <skit> <version> <session> "what changed"   the loop's history (show/audience/loop)
    python audience.py history <skit>
    python audience.py latest <script id>    its newest screening (show.py batch won't post a skit without a pass)

What makes it a fair test, not a flattering one: the viewers have base rates (they swipe away from most videos),
decide on the first 1.5 seconds before they see the rest, write down where they'd actually have left, explain
the joke in their own words (so a joke that doesn't read shows up even when they say they got it), and never
see two versions of the same skit in one sitting. Calibration runs them on the four scripts the owner judged
(Day 4 good; the grandmother call, the meal plan and the laundromat bad) and on skits with real TikTok watch
times; the numbers go in show/audience/calibration.json, and a panel that gets the owner's order wrong is not
used to pass anything until its instructions are fixed.

What it can't do: it is one model playing ten people, so it shares that model's blind spots; it reads frames
and a sheet, not sound or motion; and it can't say what will spread. It catches jokes that don't read, slow
openings, punchlines that are explained after they were shown, lines that sound like an ad, and beats where
people would leave. The owner's verdict always outranks it (skitlab.py taste).
"""
import datetime as dt
import json
import math
import os
import random
import re
import statistics
import subprocess
import sys
import types

HERE = os.path.dirname(os.path.abspath(__file__))
SOCIAL = os.path.dirname(HERE)
SHOW = os.path.join(SOCIAL, "show")
AUD = os.path.join(SHOW, "audience")
OUT = os.path.join(SOCIAL, "out", "audience")
RUNS = os.path.join(AUD, "runs")
LOOP = os.path.join(AUD, "loop")
FONT = os.path.join(SOCIAL, "video", "public", "fonts", "InterDisplay-Black.otf")
FONT2 = os.path.join(SOCIAL, "video", "public", "fonts", "Inter-Bold.otf")

NAMES = {"june": "June", "theo": "Theo", "milo": "Milo", "scout": "Scout", "narrator": "Narrator"}
SETS = {"car": "inside a car (front seats, windshield behind them)", "booth": "a diner booth with plates on the table",
        "quad": "outside on the campus quad, sunny", "dorm": "a dorm room", "kitchen": "a dorm kitchen"}
SAMPLE = {"w": "143", "n": "388", "street": "High Street", "street_n": "61", "pizza": "27", "coffee": "34", "campus": "campus"}
WEAK = {"bored", "meh", "confused", "cringe"}
HIT = {"smile", "laugh"}
# a spoken line lasts about LEAD + chars x rate seconds (fit on the Jan 2 renders; Scout talks slower)
LINE_LEAD, RATE, RATE_SLOW = 0.62, 0.024, 0.049

# what "passes" means. Set from calibration (show/audience/calibration.json overrides these when it exists)
# Calibration (Jan 2, cal-1) found "smiled" is cheap for this panel (9 of 10 smiled at the grandmother call the owner
# called terrible); what separated his "decent" from his "terrible" was the overall score, laughing out loud and
# wanting to send it to someone. So those carry the bar.
BAR = {"got": 0.7, "score": 70.0, "share": 0.35, "stay": 0.5, "weak_beat": 0.4, "ad": 1.5}


def jload(p, d=None):
    try:
        return json.load(open(p))
    except (OSError, ValueError):
        return d


def bar():
    b = dict(BAR)
    b.update((jload(os.path.join(AUD, "calibration.json"), {}) or {}).get("bar", {}))
    return b


def show_mod():
    """show.py, for its bank parser only: stub its sound modules so this runs where the voice isn't installed."""
    sys.path.insert(0, HERE)
    for name, attrs in (("audio", {"SR": 24000}), ("tts", {})):
        if name not in sys.modules:
            try:
                __import__(name)
            except Exception:
                m = types.ModuleType(name)
                m.__dict__.update(attrs)
                sys.modules[name] = m
    import show
    return show


# ---- what a script is ---------------------------------------------------------------------------

def anchors():
    return {a["id"]: a for a in (jload(os.path.join(AUD, "anchors.json"), {}) or {}).get("anchors", [])}


def ledger():
    return (jload(os.path.join(SHOW, "ledger.json"), {}) or {}).get("scripts", {})


def episode(arg):
    """An episode from a file, a bank script id, or an anchor id."""
    if os.path.isfile(arg):
        ep = jload(arg)
        ep.setdefault("skit", ep.get("bank") or ep["id"])
        return ep
    a = anchors().get(arg)
    if a:
        return dict(a, skit=a["id"], format="anchor")
    sh = show_mod()
    sc = sh.bank_scripts().get(arg)
    if not sc:
        sys.exit(f"no episode file, bank script or anchor called {arg}")
    ep = sh.bank_episode(sc)
    ep["skit"] = arg
    return ep


def joke(ep):
    """What the script meant to be funny, in one sentence (the ledger's "joke", or the episode's)."""
    led = ledger()
    for k in (ep.get("skit"), ep.get("bank"), ep.get("id"), re.sub(r"-r\d+$", "", ep.get("skit") or "")):
        if k and (led.get(k) or {}).get("joke"):
            return led[k]["joke"]
    return ep.get("joke") or ""


def name(who):
    return NAMES.get(who, (who or "").title())


def line_secs(b):
    if b.get("dur") and not b.get("say"):
        return float(b["dur"])
    if b.get("end"):
        return float(b.get("dur", 1.5))
    if b.get("say"):
        rate = RATE_SLOW if b.get("who") == "scout" else RATE
        return LINE_LEAD + rate * len(b["say"]) + float(b.get("hold", 0))
    return 1.2


def timeline(ep, total=None):
    """[(start, seconds, beat)], estimated from the words; stretched to a rendered video's real length."""
    tl, t = [], 0.0
    for b in ep["beats"]:
        d = line_secs(b)
        tl.append([t, d, b])
        t += d
    if total and t:
        k = total / t
        tl = [[s * k, d * k, b] for s, d, b in tl]
    return tl


def describe(b, ep):
    """One beat as a viewer would describe what's on screen and what's heard."""
    where = SETS.get(ep.get("set") or "", ep.get("set") or "")
    if b.get("end"):
        return "SHOWN: end card, the savorscout.net logo and \"every place to eat near your campus\". Music only."
    if b.get("card"):
        return f"SHOWN: full-screen title card on a dark background, big letters: \"{b['card']}\". Silent, music only."
    if b.get("insert"):
        rows = "; ".join(f"{r[0]}: {r[1]}" for r in b.get("rows", [])) if b.get("rows") else b.get("amount", "")
        s = f"SHOWN: close-up of a card/prop ({b['insert']}): {rows}."
        return s + (f" HEARD: {name(b['who'])}: \"{b['say']}\"" if b.get("say") else " Silent.")
    if b.get("map"):
        return f"SHOWN: a map of the campus with a real count of places to eat. HEARD: {name(b.get('who'))}: \"{b.get('say', '')}\" (captions show the words)"
    if "meme" in b:
        return f"SHOWN: a meme cut in full-frame ({b['meme'].get('q', 'a reaction clip')}), " + (f"text on top: \"{b['top']}\". " if b.get("top") else "no text on it. ") + f"HEARD: {name(b.get('who'))}: \"{b.get('say', '')}\" (captions show the words)"
    if b.get("read"):
        return "SHOWN: Scout reads the plan in silence and it burns up. The music stops."
    who = name(b.get("who"))
    look = {"skeleton": "both of them are now skeletons, same seats, same clothes",
            "beard": f"{name(b.get('pic_who') or 'theo')} now has a huge long beard",
            "snow": "both are covered in snow, still standing in the same spot"}.get(b.get("pic", ""), "")
    shot = "both in frame" if b.get("two") else f"close on {who}"
    extra = "; ".join(x for x in (b.get("crowd"), b.get("note")) if x)
    if b.get("react"):
        s = f"SHOWN (silent, music only): {shot}" + (f", and {look}" if look else f", {who} {b.get('face', 'stares')}")
        s += f". On-screen label at the top: \"{b['title']}\"" if b.get("title") else ""
        return s + (f" ({extra})" if extra else "") + "."
    s = f"SHOWN: {shot}" + (f" ({where})" if where and b is ep['beats'][0] else "")
    if b.get("face") and b["face"] not in ("neutral",):
        s += f", {who} looks {b['face']}"
    if b.get("pose") and b["pose"] not in ("idle",):
        s += f", {b['pose']} pose"
    if b.get("look") == "cam":
        s += ", talking to the camera"
    if b.get("title"):
        s += f". On-screen label at the top: \"{b['title']}\""
    if b.get("chip"):
        s += ". A small savorscout.net tag is at the top of the screen"
    if extra:
        s += f" ({extra})"
    return s + f". HEARD: {who}: \"{b['say']}\" (captions show the words)"


def sheet(ep, tl, mode):
    lines = [f"# What's on screen, second by second ({len(tl)} beats, about {tl[-1][0] + tl[-1][1]:.0f} seconds)", ""]
    if any(b.get("who") == "scout" for _, _, b in tl):
        lines += ["(Scout is a cartoon flame, the mascot of Savor Scout, a site that lists every place to eat near a campus.)", ""]
    if mode == "text":
        lines += ["(This one is a script: imagine it as a flat paper-cutout cartoon, captions on screen for every line.)", ""]
    for i, (s, d, b) in enumerate(tl, 1):
        text = describe(b, ep)
        for k, v in SAMPLE.items():      # a real script fills these from the campus's data
            text = text.replace("{" + k + "}", v)
        lines.append(f"{i}. [{s:4.1f}s to {s + d:4.1f}s] {text}")
    return "\n".join(lines) + "\n"


# ---- pictures -----------------------------------------------------------------------------------

def _pil():
    from PIL import Image, ImageDraw, ImageFont
    return Image, ImageDraw, ImageFont


def find_video(stem, lib):
    for d in lib.get("videos", []):
        d = d.replace("{stem}", stem)
        d = d if os.path.isabs(d) else os.path.join(AUD, d)
        p = os.path.join(d, stem + ".mp4")
        if os.path.exists(p):
            return p
    return None


def grab(mp4, n, w=540):
    """Frame n (0-based, 30 fps) of a video, cached under out/audience/cache."""
    Image, _, _ = _pil()
    cache = os.path.join(OUT, "cache", os.path.basename(mp4)[:-4])
    os.makedirs(cache, exist_ok=True)
    p = os.path.join(cache, f"{n:05d}.png")
    if not os.path.exists(p):
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", mp4, "-vf",
                        f"select=eq(n\\,{n}),scale={w}:-1", "-frames:v", "1", p], check=True)
    return Image.open(p).convert("RGB")


def video_frames(mp4, fps=2, w=540):
    Image, _, _ = _pil()
    tmp = os.path.join(OUT, "cache", "strip-" + os.path.basename(mp4)[:-4])
    os.makedirs(tmp, exist_ok=True)
    for f in os.listdir(tmp):
        os.remove(os.path.join(tmp, f))
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", mp4, "-vf", f"fps={fps},scale={w}:-1",
                    os.path.join(tmp, "%04d.png")], check=True)
    return [((i) / fps, Image.open(os.path.join(tmp, f)).convert("RGB")) for i, f in enumerate(sorted(os.listdir(tmp)))]


def duration(mp4):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4],
                       capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def caption_chunks(text, n=3):
    words = re.sub(r"[*]", "", text).upper().split()
    return [" ".join(words[i:i + n]) for i in range(0, len(words), n)] or [""]


def draw_caption(im, text, y_frac=0.62):
    Image, ImageDraw, ImageFont = _pil()
    d = ImageDraw.Draw(im)
    size = int(im.width * 0.085)
    f = ImageFont.truetype(FONT, size)
    tw = d.textlength(text, font=f)
    while tw > im.width * 0.9 and size > 20:
        size -= 2
        f = ImageFont.truetype(FONT, size)
        tw = d.textlength(text, font=f)
    d.text(((im.width - tw) / 2, im.height * y_frac), text, font=f, fill=(255, 255, 255),
           stroke_width=max(3, size // 9), stroke_fill=(35, 25, 45))
    return im


def draw_label(im, text, centre=False):
    """The opening label (top left) or the site's tag (top centre), drawn like the rendered ones."""
    Image, ImageDraw, ImageFont = _pil()
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT2, int(im.width * 0.034))
    tw = d.textlength(text, font=f)
    x = (im.width - tw) / 2 if centre else im.width * 0.07
    y = im.height * (0.04 if centre else 0.06)
    pad = im.width * 0.02
    fill, ink = ((40, 28, 30), (255, 255, 255)) if centre else ((255, 255, 255), (20, 16, 24))
    d.rounded_rectangle([x - pad, y - pad * 0.7, x + tw + pad, y + f.size + pad * 0.7], radius=int(pad), fill=fill,
                        outline=(20, 16, 24), width=2)
    d.text((x, y), text, font=f, fill=ink)
    return im


def draw_card(text, w=540, h=960, bg=(19, 12, 34)):
    Image, ImageDraw, ImageFont = _pil()
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    words, lines = text.split(), []
    for wd in words:                      # two words a line at most, like the rendered cards
        if lines and len(lines[-1].split()) < 2 and len(lines[-1]) + len(wd) < 12:
            lines[-1] += " " + wd
        else:
            lines.append(wd)
    f = ImageFont.truetype(FONT, int(w * 0.11))
    lh = int(w * 0.13)
    bw = max(d.textlength(l, font=f) for l in lines) + w * 0.12
    bh = lh * len(lines) + w * 0.08
    x0, y0 = (w - bw) / 2, (h - bh) / 2
    d.rectangle([x0, y0, x0 + bw, y0 + bh], fill=(236, 230, 212))
    for i, l in enumerate(lines):
        tw = d.textlength(l, font=f)
        d.text(((w - tw) / 2, y0 + w * 0.04 + i * lh), l, font=f, fill=(30, 24, 40))
    return im


def sketch_panel(text, w=540, h=960):
    """A beat no rendered still can show (a new set, prop or character): a labelled sketch panel."""
    Image, ImageDraw, ImageFont = _pil()
    im = Image.new("RGB", (w, h), (214, 205, 188))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FONT2, int(w * 0.045))
    words, lines = text.split(), [""]
    for wd in words:
        if d.textlength(lines[-1] + " " + wd, font=f) > w * 0.85:
            lines.append(wd)
        else:
            lines[-1] = (lines[-1] + " " + wd).strip()
    for i, l in enumerate(lines[:10]):
        d.text((w * 0.07, h * 0.3 + i * w * 0.06), l, font=f, fill=(40, 30, 40))
    d.text((w * 0.07, h * 0.22), "[storyboard sketch]", font=f, fill=(120, 100, 90))
    return im


def pick_still(b, ep, lib, first, look, changed=None):
    """The closest rendered still for a beat: same set, same shot, same changed look, best face/speaker."""
    if b.get("end"):
        want = {"shot": "end"}
    elif b.get("who") == "scout" and not b.get("two"):
        want = {"set": ep.get("set"), "shot": "solo", "who": "scout"}
    elif b.get("two"):
        want = {"set": ep.get("set"), "shot": "two", "look": b.get("pic") or look}
    else:
        solo_look = (b.get("pic") or look) if (not changed or b.get("who") in changed) else ""
        want = {"set": ep.get("set"), "shot": "solo", "who": b.get("who"), "look": solo_look}
    title = b.get("title") if first else None
    best, score = None, -1
    for fr in lib.get("frames", []):
        if any(fr.get(k, "") != v and not (k == "set" and fr.get("set") == "*") for k, v in want.items() if v is not None):
            continue
        if fr.get("title") and fr["title"] != title:      # a baked-in label that says something else
            continue
        s = (3 if fr.get("title") and fr["title"] == title else 0)
        s += (1 if fr.get("face") == b.get("face") else 0) + (1 if fr.get("who") == b.get("who") else 0)
        s += (1 if fr.get("pose") and fr.get("pose") == b.get("pose") else 0)
        if s > score:
            best, score = fr, s
    return best


def board_frames(ep, tl, fps=2):
    """A storyboard at 2 frames a second: rendered stills of the same cast and set, captions drawn on."""
    lib = jload(os.path.join(AUD, "frames.json"), {})
    out, look, total = [], "", tl[-1][0] + tl[-1][1]
    panels, changed = [], None
    for i, (s, d, b) in enumerate(tl):
        if b.get("pic"):
            look = b["pic"]
            changed = {b["pic_who"]} if b.get("pic_who") else None
        if b.get("card"):
            panels.append((s, d, draw_card(b["card"]), None))
            continue
        fr = pick_still(b, ep, lib, i == 0, look, changed)
        mp4 = find_video(fr["video"], lib) if fr else None
        if not mp4:
            panels.append((s, d, sketch_panel(describe(b, ep)), None))
            continue
        im = grab(mp4, fr["n"])
        if b.get("title") and not fr.get("title"):
            im = draw_label(im.copy(), b["title"])
        if b.get("chip"):
            im = draw_label(im.copy(), "savorscout.net", centre=True)
        panels.append((s, d, im, b.get("say") or b.get("cap")))
    t = 0.0
    while t < total - 1e-6:
        for s, d, im, say in panels:
            if s <= t + 1e-6 < s + d:
                im = im.copy()
                if say:
                    ch = caption_chunks(say)
                    k = min(len(ch) - 1, int((t - s) / max(d, 0.01) * len(ch)))
                    draw_caption(im, ch[k])
                out.append((t, im))
                break
        t += 1.0 / fps
    return out


def tile(frames, path, cols=6, w=270):
    Image, ImageDraw, ImageFont = _pil()
    if not frames:
        return None
    h = int(frames[0][1].height * w / frames[0][1].width)
    rows = math.ceil(len(frames) / cols)
    sheet_im = Image.new("RGB", (cols * w, rows * (h + 26)), (255, 255, 255))
    d = ImageDraw.Draw(sheet_im)
    f = ImageFont.truetype(FONT2, 18)
    for k, (t, im) in enumerate(frames):
        x, y = (k % cols) * w, (k // cols) * (h + 26)
        sheet_im.paste(im.resize((w, h)), (x, y + 26))
        d.text((x + 6, y + 3), f"{t:.1f}s", font=f, fill=(0, 0, 0))
    sheet_im.save(path, quality=88)
    return path


def packet(arg, video=None, mode=None, name_as=None, out_root=None):
    ep = episode(arg)
    mode = mode or ("video" if video else "board")
    pid = name_as or ep.get("skit") or ep["id"]
    d = os.path.join(out_root or os.path.join(OUT, "packets"), pid)
    os.makedirs(d, exist_ok=True)
    total = duration(video) if video else None
    if not total:                          # a posted skit: its real length from the ledger
        posts = (ledger().get(ep.get("skit")) or {}).get("posts") or []
        total = next((p["seconds"] for p in posts if p.get("seconds")), None)
    tl = timeline(ep, total)
    open(os.path.join(d, "sheet.md"), "w").write(sheet(ep, tl, mode))
    frames = []
    if mode == "video":
        frames = video_frames(video)
    elif mode == "board":
        frames = board_frames(ep, tl)
    if frames:
        tile(frames, os.path.join(d, "frames.jpg"))
        tile([f for f in frames if f[0] < 1.5], os.path.join(d, "hook.jpg"), cols=3)
    first = next((b for b in ep["beats"] if b.get("say")), {})
    meta = {"id": pid, "skit": ep.get("skit"), "mode": mode, "video": video, "seconds": round(tl[-1][0] + tl[-1][1], 1),
            "beats": [[round(s, 2), round(dd, 2)] for s, dd, _ in tl], "joke": joke(ep),
            "hook_heard": ((f"music only until {next(st for st, _, bb in tl if bb is first):.1f}s, then " if next(st for st, _, bb in tl if bb is first) > 0.3 else "")
                           + f"{name(first.get('who'))}: \"{first.get('say', '')}\"") if first else "",
            "hook_shown": describe(ep["beats"][0], ep), "made": dt.datetime.now().isoformat(timespec="seconds")}
    json.dump(meta, open(os.path.join(d, "meta.json"), "w"), indent=1)
    print(f"{pid}: {mode}, {meta['seconds']} s, {len(tl)} beats -> {d}")
    return d


# ---- a screening session ------------------------------------------------------------------------

SCHEMA = {
    "viewer": "<your id>",
    "videos": [{
        "video": "Video 1",
        "hook": {"stay": True, "why": "a few words"},
        "left_at": None,
        "rewatch": False,
        "beats": [{"beat": 1, "feel": "bored|meh|confused|cringe|curious|smile|laugh", "note": "your words, 12 max"}],
        "laugh": 0,
        "got_it": "yes|partly|no",
        "joke_in_my_words": "one sentence",
        "funniest_moment": "beat n, or none",
        "flattest_moment": "beat n: why",
        "felt_like_an_ad": 0,
        "share": {"would": False, "to": "who, or nobody"},
        "comment": "what you'd type, or none",
        "one_change": "your gut, or nothing"}]}

CONTEXTS = ["late on a weeknight in bed", "between classes", "on the bus", "after dinner on a Sunday",
            "waiting for a friend", "on a study break"]


def prompt(v, base, items, resp):
    sound_off = "sound OFF" in v["watching"]
    feed = []
    for k, (label, pk) in enumerate(items, 1):
        m = jload(os.path.join(pk, "meta.json"), {})
        has_frames = os.path.exists(os.path.join(pk, "frames.jpg"))
        if has_frames:
            step1 = (f"   1. **First 1.5 seconds only.** Open `{os.path.join(pk, 'hook.jpg')}`. You hear: {m.get('hook_heard') or 'music'}"
                     + (" (you have the sound off: only the captions reach you)" if sound_off else "")
                     + ". Decide now, before opening anything else: stay or swipe.")
            step2 = (f"   2. **The whole thing.** Open `{os.path.join(pk, 'frames.jpg')}` (2 frames a second, time on each) and read "
                     f"`{os.path.join(pk, 'sheet.md')}` (what's heard and shown, beat by beat).")
        else:
            step1 = (f"   1. **First 1.5 seconds only.** On screen: {m.get('hook_shown')} You hear: {m.get('hook_heard') or 'music'}. "
                     "Decide now: stay or swipe.")
            step2 = f"   2. **The whole thing.** Read `{os.path.join(pk, 'sheet.md')}` and picture it as you scroll."
        feed.append(f"**{label}** ({m.get('seconds')} s)\n{step1}\n{step2}\n   3. Write your reaction for {label}.")
    sound = ("\nYou watch with the sound off, so only what's written on screen reaches you (captions, cards, labels).\n"
             if sound_off else "")
    return f"""# You are {v['name']}, {v['age']}

{v['who']} {v['humor']} {v['watching']} {v['shares']}

Stay {v['name']} for this whole task. You are not a critic, a writer or an assistant here: you're a {v['age']}-year-old on
your phone, {random.choice(CONTEXTS)}. React the way you really would, including bored, confused or unimpressed.
Nobody sees these answers except the people who made the videos, and they need the truth. Polite answers waste their time.

How you normally scroll: {base}
{sound}
## Your feed: {len(items)} videos, in this order

These came up on different days of your scrolling, with lots of other videos in between. Judge each one as if it's
the first video like it you've seen today: don't mark one down for looking like another one in this list.

For each one, do the steps in order and don't look ahead at later videos:

""" + "\n\n".join(feed) + f"""

If you'd have swiped at the first 1.5 seconds, still go through the rest (the makers need to know what you'd have
missed), but say so: `hook.stay` false and `left_at` 1.

## Your answer

Write ONLY this JSON (valid JSON, no comments, one entry per video in the order above) to `{resp}` with the Write tool:

```json
{json.dumps(dict(SCHEMA, viewer=v['id']), indent=1)}
```

- `beats`: one entry for every numbered beat in that video's sheet: how you felt right then (bored, meh, confused,
  cringe, curious, smile or laugh) and a note of 12 words at most, in your own voice.
- `left_at`: the second you'd really have swiped away, or null if you'd have watched to the end.
- `laugh`: 0 nothing, 1 air out of your nose, 2 a real smile or small laugh, 3 laughed out loud.
- `got_it` and `joke_in_my_words`: what you think the joke was, in one sentence, even if it wasn't funny to you. If
  you're not sure, say that.
- `felt_like_an_ad`: 0 not at all, 1 a little, 2 clearly, 3 obviously and it put you off.
- `comment`: exactly what you'd type under it, or "none" (most of the time it's none).
- `one_change`: your gut on what would have made you laugh more, or "nothing".

Then reply with the single word: done
"""


def session(sname, packets, viewers=None, seed=None):
    panel = jload(os.path.join(AUD, "panel.json"))
    d = os.path.join(OUT, "sessions", sname)
    os.makedirs(os.path.join(d, "prompts"), exist_ok=True)
    os.makedirs(os.path.join(d, "responses"), exist_ok=True)
    packets = [os.path.abspath(p) for p in packets]
    skits = [base(jload(os.path.join(p, "meta.json"), {}).get("skit")) for p in packets]
    dup = {s for s in skits if skits.count(s) > 1}
    if dup:
        sys.exit(f"two versions of the same skit in one session ({', '.join(dup)}): a viewer must never see both. "
                 "Run a session per version and compare them")
    rng = random.Random(seed if seed is not None else sname)
    orders = {}
    for v in panel["viewers"]:
        if viewers and v["id"] not in viewers:
            continue
        order = packets[:]
        rng.shuffle(order)
        items = [(f"Video {k}", p) for k, p in enumerate(order, 1)]
        random.seed(f"{sname}-{v['id']}")
        resp = os.path.join(d, "responses", v["id"] + ".json")
        open(os.path.join(d, "prompts", v["id"] + ".md"), "w").write(prompt(v, panel["base_rates"], items, resp))
        orders[v["id"]] = {label: jload(os.path.join(p, "meta.json"), {}).get("id") for label, p in items}
    json.dump({"name": sname, "made": dt.datetime.now().isoformat(timespec="seconds"), "packets": packets,
               "orders": orders}, open(os.path.join(d, "session.json"), "w"), indent=1)
    print(f"session {sname}: {len(orders)} viewers x {len(packets)} videos -> {d}/prompts")
    print("next: one sub-agent per viewer, each told only: \"Read <prompt file> and do exactly what it says. "
          "Don't use any mcp__hearthbot tools.\" Then: python audience.py tally " + sname)
    return d


# ---- reading the answers ------------------------------------------------------------------------

def responses(sname):
    d = os.path.join(OUT, "sessions", sname)
    s = jload(os.path.join(d, "session.json"))
    if not s:
        sys.exit(f"no session {sname}")
    metas = {jload(os.path.join(p, "meta.json"))["id"]: jload(os.path.join(p, "meta.json")) for p in s["packets"]}
    grades = jload(os.path.join(d, "grades.json"), {}) or {}
    panel = {v["id"]: v for v in jload(os.path.join(AUD, "panel.json"))["viewers"]}
    rows = []
    for vid, order in s["orders"].items():
        r = jload(os.path.join(d, "responses", vid + ".json"))
        if not r:
            print(f"  (no answer from {vid})")
            continue
        for v in r.get("videos", []):
            pid = order.get(v.get("video")) or order.get(f"Video {v.get('video')}")
            if not pid:
                continue
            v = dict(v, viewer=vid, packet=pid, weight=panel.get(vid, {}).get("weight", 1.0))
            g = (grades.get(vid) or {}).get(pid)
            if g:
                v["got_it_graded"] = g
            rows.append(v)
    return s, metas, rows


def num(x, d=0.0):
    try:
        return float(x)
    except (TypeError, ValueError):
        return d


def viewer_score(v, secs):
    got = {"yes": 1.0, "partly": 0.5}.get(str(v.get("got_it_graded") or v.get("got_it", "no")).lower(), 0.0)
    left = v.get("left_at")
    watched = 1.0 if left in (None, "null", "") else min(1.0, num(left) / max(secs, 1))
    stay = 1.0 if (v.get("hook") or {}).get("stay") else 0.0
    share = 1.0 if (v.get("share") or {}).get("would") else 0.0
    laugh = max(0.0, min(3.0, num(v.get("laugh"))))
    ad = max(0.0, min(3.0, num(v.get("felt_like_an_ad"))))
    score = 100 * (0.40 * laugh / 3 + 0.15 * got + 0.15 * share + 0.20 * watched + 0.10 * stay) - 5 * ad / 3
    return {"score": score, "got": got, "watched": watched, "stay": stay, "share": share, "laugh": laugh, "ad": ad}


def summarize(meta, vs):
    secs = meta.get("seconds") or 10
    sc = [(viewer_score(v, secs), v) for v in vs]
    wsum = sum(v["weight"] for v in vs) or 1
    avg = lambda k: sum(s[k] * v["weight"] for s, v in sc) / wsum  # noqa: E731
    beats = []
    for i, (s0, d0) in enumerate(meta.get("beats", []), 1):
        feels = [next((b.get("feel") for b in v.get("beats", []) if int(num(b.get("beat"), -1)) == i), None) for v in vs]
        notes = [(v["viewer"], next((b.get("note") for b in v.get("beats", []) if int(num(b.get("beat"), -1)) == i), "")) for v in vs]
        left = sum(1 for v in vs if v.get("left_at") not in (None, "null", "") and s0 <= num(v["left_at"]) < s0 + d0 + 1e-6)
        n = max(1, len(vs))
        beats.append({"beat": i, "from": s0, "weak": sum(f in WEAK for f in feels) / n, "hit": sum(f in HIT for f in feels) / n,
                      "left": left, "notes": [f"{w}: {t}" for w, t in notes if t]})
    return {"id": meta["id"], "skit": meta.get("skit"), "mode": meta.get("mode"), "viewers": len(vs), "score": round(avg("score"), 1),
            "laugh": round(avg("laugh"), 2), "laugh_rate": round(sum(v["weight"] for s, v in sc if s["laugh"] >= 2) / wsum, 2),
            "lol": round(sum(v["weight"] for s, v in sc if s["laugh"] >= 3) / wsum, 2),
            "got": round(avg("got"), 2), "stay": round(avg("stay"), 2), "watched": round(avg("watched"), 2),
            "share": round(avg("share"), 2), "ad": round(avg("ad"), 2), "beats": beats, "joke": meta.get("joke"),
            "per_viewer": {v["viewer"]: round(s["score"], 1) for s, v in sc},
            "explained": [f"{v['viewer']} ({v.get('got_it_graded') or v.get('got_it')}): {v.get('joke_in_my_words', '')}" for v in vs],
            "comments": [f"{v['viewer']}: {v.get('comment')}" for v in vs if str(v.get("comment", "none")).lower() not in ("none", "", "null")],
            "changes": [f"{v['viewer']}: {v.get('one_change')}" for v in vs if str(v.get("one_change", "nothing")).lower() not in ("nothing", "", "none")],
            "flattest": [f"{v['viewer']}: {v.get('flattest_moment')}" for v in vs if v.get("flattest_moment")],
            "funniest": [f"{v['viewer']}: {v.get('funniest_moment')}" for v in vs if str(v.get("funniest_moment", "none")).lower() != "none"]}


def problems(r, b=None):
    """What to fix, most important first, each with the evidence the rewriter needs."""
    b = b or bar()
    out = []
    if r["stay"] < b["stay"]:
        out.append(("hook", f"{1 - r['stay']:.0%} swiped in the first 1.5 s: change the first line or the first picture"))
    if r["got"] < b["got"]:
        out.append(("joke doesn't read", f"only {r['got']:.0%} got the joke; compare their explanations with the intent: {r['joke']}"))
    worst = [x for x in r["beats"][:-1] if x["weak"] >= b["weak_beat"] or x["left"] >= max(2, r["viewers"] // 4)]
    for x in sorted(worst, key=lambda x: -(x["weak"] + x["left"] / max(1, r["viewers"]))):
        # a flat setup line is normal; a beat blocks a pass only where a quarter of the viewers left
        tag = f"beat {x['beat']}" + ("" if x["left"] >= max(2, r["viewers"] // 4) else " (polish)")
        out.append((tag, f"{x['weak']:.0%} flat, {x['left']} left here: " + " | ".join(x["notes"][:5])))
    line = b.get("score_video", b["score"]) if r.get("mode") in ("video", "board") else b["score"]
    if r["score"] < line:
        out.append(("punchline", f"score {r['score']:.0f} under the bar {line:.0f}: {r['lol']:.0%} laughed out loud, "
                                 f"{r['laugh_rate']:.0%} smiled; funniest moments: " + " | ".join(r["funniest"][:4])))
    share = b.get("share_video", b["share"]) if r.get("mode") in ("video", "board") else b["share"]
    if r["share"] < share:
        out.append(("nobody would send it", f"{r['share']:.0%} would send it to someone (bar {share:.0%})"))
    if r["ad"] > b["ad"]:
        out.append(("sounds like an ad", f"ad feel {r['ad']:.1f} of 3: the Scout line or the end card"))
    return out


def owner_good(skit):
    o = (ledger().get(skit) or {}).get("owner") or {}
    return o.get("verdict") == "good"


def latest(skit):
    """The newest screening of a script (show/audience/runs/*/results.json), or None."""
    best = None
    for sname in sorted(os.listdir(RUNS)) if os.path.isdir(RUNS) else []:
        r = jload(os.path.join(RUNS, sname, "results.json"))
        for x in (r or {}).get("results", []):
            if x.get("skit") == skit and (not best or r["tallied"] > best[0]):
                best = (r["tallied"], sname, x)
    return best and {"session": best[1], **best[2]}


def verdict(r, b=None):
    p = problems(r, b)
    return ("pass" if not [k for k, _ in p if not k.endswith("(polish)")] else "fix"), p


def tally(sname, quiet=False):
    s, metas, rows = responses(sname)
    res = []
    for pid, meta in metas.items():
        vs = [v for v in rows if v["packet"] == pid]
        if vs:
            r = summarize(meta, vs)
            r["verdict"], r["problems"] = verdict(r)
            res.append(r)
    d = os.path.join(RUNS, sname)
    os.makedirs(d, exist_ok=True)
    json.dump({"session": sname, "tallied": dt.datetime.now().isoformat(timespec="seconds"), "bar": bar(), "results": res},
              open(os.path.join(d, "results.json"), "w"), indent=1, ensure_ascii=False)
    rep = [f"# Screening {sname}", ""]
    for r in sorted(res, key=lambda r: -r["score"]):
        rep += [f"## {r['id']} ({r['mode']}): {r['verdict'].upper()}, score {r['score']}",
                f"- laughed out loud {r['lol']:.0%}, smiled {r['laugh_rate']:.0%}, laugh {r['laugh']:.1f}/3, got the joke {r['got']:.0%}, "
                f"stayed past 1.5 s {r['stay']:.0%}, watched {r['watched']:.0%}, would share {r['share']:.0%}, ad feel {r['ad']:.1f}/3",
                f"- meant to be funny: {r['joke']}", "", "What to fix:"]
        rep += [f"- **{k}:** {t}" for k, t in r["problems"]] or ["- nothing the panel flagged"]
        rep += ["", "Beat by beat (flat / hit / left):"]
        rep += [f"- beat {x['beat']} at {x['from']:.1f}s: {x['weak']:.0%} / {x['hit']:.0%} / {x['left']}" for x in r["beats"]]
        rep += ["", "Their explanation of the joke:"] + [f"- {e}" for e in r["explained"]]
        rep += ["", "Flattest moment:"] + [f"- {e}" for e in r["flattest"]]
        rep += ["", "What would have made them laugh more:"] + [f"- {e}" for e in r["changes"]]
        rep += ["", "Comments they'd leave:"] + ([f"- {e}" for e in r["comments"]] or ["- none"]) + [""]
    open(os.path.join(d, "report.md"), "w").write("\n".join(rep))
    keep = os.path.join(d, "responses")          # the viewers' own answers stay with the run, for recalibrating later
    os.makedirs(keep, exist_ok=True)
    src = os.path.join(OUT, "sessions", sname, "responses")
    for f in os.listdir(src) if os.path.isdir(src) else []:
        open(os.path.join(keep, f), "w").write(open(os.path.join(src, f)).read())
    json.dump({"orders": s["orders"]}, open(os.path.join(d, "orders.json"), "w"), indent=1)
    if not quiet:
        for r in sorted(res, key=lambda r: -r["score"]):
            print(f"{r['verdict']:5} {r['score']:5.1f}  {r['id']:28} lol {r['lol']:.0%} smile {r['laugh_rate']:.0%}  got {r['got']:.0%}  "
                  f"stay {r['stay']:.0%}  watched {r['watched']:.0%}  share {r['share']:.0%}  ad {r['ad']:.1f}")
            for k, t in r["problems"][:4]:
                print(f"        - {k}: {t[:150]}")
        print("report:", os.path.join(d, "report.md"))
    return res


# ---- calibration --------------------------------------------------------------------------------

def spearman(a, b):
    def ranks(x):
        o = sorted(range(len(x)), key=lambda i: x[i])
        r = [0.0] * len(x)
        i = 0
        while i < len(o):
            j = i
            while j + 1 < len(o) and x[o[j + 1]] == x[o[i]]:
                j += 1
            for k in range(i, j + 1):
                r[o[k]] = (i + j) / 2
            i = j + 1
        return r
    ra, rb = ranks(a), ranks(b)
    ma, mb = statistics.mean(ra), statistics.mean(rb)
    num_ = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    den = math.sqrt(sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb))
    return num_ / den if den else 0.0


def real_watch():
    """skit id -> share of the video real TikTok viewers watched on average (posts with enough views)."""
    mn = (jload(os.path.join(AUD, "anchors.json"), {}) or {}).get("retention", {}).get("min_views", 100)
    out = {}
    for k, s in ledger().items():
        ps = [p for p in s.get("posts", []) if (p.get("views") or 0) >= mn and p.get("seconds")]
        if ps:
            out[k] = statistics.mean((p.get("watch") or 0) / p["seconds"] for p in ps)
    return out


def calibrate(sname):
    res = {r["skit"]: r for r in tally(sname, quiet=True)}
    an = anchors()
    lines, good = [], True
    owners = [(k, a["verdict"], res[k]) for k, a in an.items() if k in res]
    goods = [r for k, v, r in owners if v == "good"]
    bads = [r for k, v, r in owners if v == "bad"]
    lines.append("Owner's verdicts (score, laughed out loud, smiled, would share, got the joke):")
    for k, v, r in sorted(owners, key=lambda x: -x[2]["score"]):
        lines.append(f"  {v:4} {k:22} {r['score']:5.1f}  lol {r['lol']:.0%}  smile {r['laugh_rate']:.0%}  share {r['share']:.0%}  got {r['got']:.0%}")
    order_ok = bool(goods and bads) and min(g["score"] for g in goods) > max(b["score"] for b in bads)
    good &= order_ok
    lines.append(f"  -> {'agrees with the owner: Day 4 above every script he called bad' if order_ok else 'DISAGREES with the owner'}")
    rw = real_watch()
    pairs = [(res[k]["watched"], rw[k], k) for k in rw if k in res]
    rho = None
    if len(pairs) >= 5:
        rho = spearman([p[0] for p in pairs], [p[1] for p in pairs])
        lines.append(f"Real TikTok watch time vs the panel's 'where I'd leave', {len(pairs)} posted skits: rank correlation {rho:+.2f}")
        for pw, rwv, k in sorted(pairs, key=lambda p: -p[1]):
            lines.append(f"  {k:22} real {rwv:5.0%}   panel {pw:5.0%}")
    # per viewer: did this viewer put Day 4 above the bad ones?
    per = {}
    for vid in (goods[0]["per_viewer"] if goods else {}):
        g = min(r["per_viewer"].get(vid, 0) for r in goods)
        b = max(r["per_viewer"].get(vid, 0) for r in bads) if bads else 0
        per[vid] = g > b
    lines.append("Viewers who ranked Day 4 above all three bad scripts: " + ", ".join(k for k, ok in per.items() if ok)
                 + (f"; not: {', '.join(k for k, ok in per.items() if not ok)}" if not all(per.values()) else ""))
    new_bar = dict(BAR)
    if goods and bads:     # the pass line sits halfway between the owner's "decent" and the best of his "terrible"
        g = min(goods, key=lambda r: r["score"])
        new_bar["score"] = round((g["score"] + max(x["score"] for x in bads)) / 2, 1)
        new_bar["share"] = round((g["share"] + max(x["share"] for x in bads)) / 2, 2)
    cal = {"session": sname, "made": dt.date.today().isoformat(), "agrees_with_owner": order_ok, "retention_rho": rho,
           "retention_n": len(pairs), "viewer_agrees": per, "bar": new_bar if order_ok else BAR,
           "usable": order_ok, "note": "usable=false: fix the panel's instructions before it passes or fails anything"}
    old = jload(os.path.join(AUD, "calibration.json"), {}) or {}
    for k, v in old.items():                     # keep what a person added (the video bar, notes on noise)
        cal.setdefault(k, v)
    for k in ("score_video", "share_video"):
        if k in old.get("bar", {}):
            cal["bar"].setdefault(k, old["bar"][k])
    json.dump(cal, open(os.path.join(AUD, "calibration.json"), "w"), indent=1)
    print("\n".join(lines))
    print("bar for passing:", cal["bar"], "| written to show/audience/calibration.json")
    return cal


# ---- comparing versions, and the loop's record --------------------------------------------------

def base(skit):
    """day-4-r2 -> day-4: every version of a skit is compared with the others."""
    return re.sub(r"-r\d+$", "", skit or "")


def results(sname):
    r = jload(os.path.join(RUNS, sname, "results.json"))
    rows = (r or {}).get("results", []) if r else tally(sname, quiet=True)
    return {base(x["skit"]): x for x in rows}


def compare(a, b, skit=None):
    ra, rb = results(a), results(b)
    out = {}
    for k in sorted(set(ra) & set(rb)):
        if skit and k != skit:
            continue
        x, y = ra[k], rb[k]
        common = set(x["per_viewer"]) & set(y["per_viewer"])
        better = sum(y["per_viewer"][v] > x["per_viewer"][v] for v in common)
        worse = sum(y["per_viewer"][v] < x["per_viewer"][v] for v in common)
        out[k] = {"old": x["score"], "new": y["score"], "delta": round(y["score"] - x["score"], 1), "better": better, "worse": worse,
                  "laugh": (x["laugh_rate"], y["laugh_rate"]), "got": (x["got"], y["got"]), "verdict_new": y["verdict"]}
        print(f"{k:22} {x['score']:5.1f} -> {y['score']:5.1f} ({y['score'] - x['score']:+.1f})  viewers better {better}, worse {worse}  "
              f"laugh {x['laugh_rate']:.0%}->{y['laugh_rate']:.0%}  got {x['got']:.0%}->{y['got']:.0%}  now {y['verdict']}")
    return out


def record(skit, version, sname, what):
    os.makedirs(LOOP, exist_ok=True)
    p = os.path.join(LOOP, skit + ".json")
    h = jload(p, {"skit": skit, "rounds": []})
    r = results(sname).get(skit) or results(sname).get(version)
    h["rounds"].append({"version": version, "session": sname, "day": dt.date.today().isoformat(), "changed": what,
                        "score": r and r["score"], "laugh_rate": r and r["laugh_rate"], "got": r and r["got"],
                        "verdict": r and r["verdict"], "problems": r and [k for k, _ in r["problems"]]})
    json.dump(h, open(p, "w"), indent=1, ensure_ascii=False)
    history(skit)


def history(skit):
    h = jload(os.path.join(LOOP, skit + ".json"), {"rounds": []})
    for r in h["rounds"]:
        print(f"{r['version']:14} {r['session']:24} score {r['score']}  laugh {r['laugh_rate']}  got {r['got']}  {r['verdict']}  | {r['changed']}")


if __name__ == "__main__":
    a = sys.argv[1:]

    def opt(flag, default=None):
        return a[a.index(flag) + 1] if flag in a else default

    if not a:
        sys.exit(__doc__)
    if a[0] == "packet" and len(a) > 1:
        mode = "text" if "--text" in a else ("board" if "--board" in a else None)
        packet(a[1], video=opt("--video"), mode=mode, name_as=opt("--as"))
    elif a[0] == "session" and len(a) > 2:
        vw = opt("--viewers")
        pk = [x for i, x in enumerate(a[2:]) if not x.startswith("--") and (i == 0 or a[2:][i - 1] not in ("--viewers", "--seed"))]
        session(a[1], pk, vw.split(",") if vw else None, int(opt("--seed")) if opt("--seed") else None)
    elif a[0] == "tally" and len(a) > 1:
        tally(a[1])
    elif a[0] == "calibrate" and len(a) > 1:
        calibrate(a[1])
    elif a[0] == "compare" and len(a) > 2:
        compare(a[1], a[2], opt("--skit"))
    elif a[0] == "record" and len(a) > 4:
        record(a[1], a[2], a[3], a[4])
    elif a[0] == "history" and len(a) > 1:
        history(a[1])
    elif a[0] == "latest" and len(a) > 1:
        x = latest(a[1])
        print(f"{a[1]}: " + (f"{x['verdict']} {x['score']} in {x['session']}" if x else "never screened"))
    else:
        sys.exit(__doc__)
