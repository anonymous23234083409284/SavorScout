#!/usr/bin/env python3
"""Savor Scout food-story shorts: one big line at a time over a food photo or a colour card.

    python story.py spec.json out.mp4 [--frames dir]

Spec: {"track": path, "beats": [{"dur": 2.4, "text": "...", "hi": ["word"], "bg": "photo"|"ember"|"saffron"|"base",
        "photo": path, "sub": "small line", "credit": "Photo: Pexels, for illustration"}], "end": {...}}
Pillow draws every frame; ffmpeg encodes. No installs needed."""
import json, subprocess, sys, os, math
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30
FONTS = "/mnt/project-files/savorscout-carousels/fonts"
BLACK = os.path.join(FONTS, "InterDisplay-Black.otf")
SEMI = os.path.join(FONTS, "Inter-SemiBold.otf")
BOLD = os.path.join(FONTS, "Inter-Bold.otf")
FLAME = "/home/user/savorscout/social/video/public/brand/flame.png"
C = {"base": (12, 9, 18), "ember": (255, 95, 31), "saffron": (255, 200, 87), "ink": (253, 248, 242),
     "dark": (26, 13, 6), "soft": (185, 174, 196)}
TEXT_TOP, TEXT_MAXW = 300, 900


def font(path, size, cache={}):
    k = (path, size)
    if k not in cache:
        cache[k] = ImageFont.truetype(path, size)
    return cache[k]


def wrap(text, f, maxw, draw):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=f) <= maxw or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    return lines


def text_layer(text, hi, fg, hl, size_max=150, size_min=84, maxw=TEXT_MAXW, max_lines=4, stroke=None, max_h=10000):
    """A transparent image with the line centred, highlighted words in hl."""
    d = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    size = size_max
    while True:
        f = font(BLACK, size)
        lines = wrap(text, f, maxw, d)
        if (len(lines) <= max_lines and all(d.textlength(l, font=f) <= maxw for l in lines) and int(size * 1.08) * len(lines) + 40 <= max_h) or size <= size_min:
            break
        size -= 6
    lh = int(size * 1.08)
    img = Image.new("RGBA", (W, lh * len(lines) + 40), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    hiset = {h.strip(".,!?'\"’:;").lower() for h in (hi or [])}
    for i, line in enumerate(lines):
        x = (W - dr.textlength(line, font=f)) / 2
        y = 20 + i * lh
        for j, w in enumerate(line.split(" ")):
            word = w + (" " if j < len(line.split(" ")) - 1 else "")
            col = hl if w.strip(".,!?'\"’:;").lower() in hiset else fg
            kw = {"stroke_width": max(4, size // 22), "stroke_fill": stroke} if stroke else {}
            dr.text((x, y), word, font=f, fill=col, **kw)
            x += dr.textlength(word, font=f)
    return img


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((math.ceil(im.width * s), math.ceil(im.height * s)), Image.LANCZOS)
    l, t = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((l, t, l + w, t + h))


def rounded(im, r):
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width, im.height), r, fill=255)
    out = Image.new("RGBA", im.size)
    out.paste(im, (0, 0), m)
    return out


def ease(t):
    return 1 - (1 - t) ** 3


def watermark():
    f = font(BOLD, 34)
    d = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    tw = d.textlength("savorscout.net", font=f)
    im = Image.new("RGBA", (int(tw) + 48, 56), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    dr.rounded_rectangle((0, 0, im.width - 1, 55), 28, fill=(12, 9, 18, 150))
    dr.text((24, 8), "savorscout.net", font=f, fill=(255, 200, 87, 235))
    return im


WATERMARK = None


def scene_frames(beat, n):
    bg_kind = beat.get("bg", "photo")
    if bg_kind == "photo":
        ph = Image.open(beat["photo"]).convert("RGB")
        bg = cover(ph, W, H).filter(ImageFilter.GaussianBlur(28))
        bg = Image.blend(bg, Image.new("RGB", (W, H), C["base"]), 0.55).convert("RGBA")
        cw, ch = 1000, 800
        card_y = 860
        fg, hl, stroke = C["ink"], C["saffron"], (0, 0, 0)
    else:
        bg = Image.new("RGBA", (W, H), C[bg_kind] + (255,))
        # paper grain
        noise = Image.effect_noise((W, H), 18).convert("L")
        bg = Image.composite(bg, Image.new("RGBA", (W, H), tuple(max(0, c - 14) for c in C[bg_kind]) + (255,)),
                             noise.point(lambda v: 255 if v > 118 else 0))
        fg = C["dark"] if bg_kind == "saffron" else C["ink"]
        hl = C["ember"] if bg_kind == "saffron" else (C["saffron"] if bg_kind != "ember" else C["dark"])
        stroke = None
    tl = text_layer(beat["text"], beat.get("hi"), fg, hl, stroke=stroke,
                    size_max=beat.get("size", 150 if bg_kind == "photo" else 160),
                    max_h=(860 - TEXT_TOP - 30) if bg_kind == "photo" else 1100, size_min=60)
    ty = beat.get("ty", TEXT_TOP if bg_kind == "photo" else (H - tl.height) // 2 - 120)
    sub = None
    if beat.get("sub"):
        sub = text_layer(beat["sub"], [], C["soft"] if bg_kind in ("photo", "base") else fg, hl,
                         size_max=58, size_min=40, max_lines=3)
    for i in range(n):
        t = i / max(1, n - 1)
        fr = bg.copy()
        if bg_kind == "photo":
            z = 1.0 + 0.09 * t  # slow push-in the whole scene
            if beat.get("nopop"):  # the hook: starts punched in and snaps out, so something moves on frame 0
                z = 1.0 + 0.2 * (1 - ease(min(1.0, i / 9))) + 0.06 * t
            zi = cover(ph, int(cw * z), int(ch * z))
            zi = zi.crop(((zi.width - cw) // 2, (zi.height - ch) // 2, (zi.width - cw) // 2 + cw, (zi.height - ch) // 2 + ch))
            card = rounded(zi, 36)
            sh = Image.new("RGBA", (cw + 60, ch + 60), (0, 0, 0, 0))
            ImageDraw.Draw(sh).rounded_rectangle((30, 40, cw + 30, ch + 40), 36, fill=(0, 0, 0, 150))
            fr.alpha_composite(sh.filter(ImageFilter.GaussianBlur(16)), ((W - cw) // 2 - 30, card_y - 30))
            fr.alpha_composite(card, ((W - cw) // 2, card_y))
            if beat.get("credit"):
                d = ImageDraw.Draw(fr)
                f = font(SEMI, 30)
                txt = beat["credit"]
                x = (W + cw) // 2 - 24 - d.textlength(txt, font=f)
                d.rounded_rectangle((x - 14, card_y + ch - 62, (W + cw) // 2 - 10, card_y + ch - 16), 14, fill=(0, 0, 0, 140))
                d.text((x, card_y + ch - 58), txt, font=f, fill=(235, 230, 240))
        # text pops in over the first 5 frames
        p = 1.0 if beat.get("nopop") else ease(min(1.0, i / 5))
        s = (0.9 + 0.1 * p) * (1 + 0.035 * t)
        if beat.get("style") == "reveal":
            s = (1.35 - 0.35 * ease(min(1.0, i / 6))) * (1 + 0.03 * t)
        tli = tl.resize((int(tl.width * s), int(tl.height * s)), Image.LANCZOS) if abs(s - 1) > 0.001 else tl.copy()
        if p < 1:
            a = tli.getchannel("A").point(lambda v: int(v * p))
            tli.putalpha(a)
        jx = (6 if (i // 2) % 2 else -6) if beat.get("style") == "reveal" and i < 8 else 0
        fr.alpha_composite(tli, ((W - tli.width) // 2 + jx, ty + (tl.height - tli.height) // 2))
        fr.alpha_composite(WATERMARK, ((W - WATERMARK.width) // 2, 196))
        if sub is not None:
            sy = ty + tl.height + 10 if bg_kind != "photo" else card_y + 800 + 40
            fr.alpha_composite(sub, (0, sy))
        yield fr.convert("RGB")


def end_frames(end, n):
    bg = Image.new("RGBA", (W, H), C["base"] + (255,))
    fl = Image.open(FLAME).convert("RGBA")
    fl = fl.resize((int(fl.width * 0.9), int(fl.height * 0.9)), Image.LANCZOS)
    tl = text_layer(end["text"], end.get("hi"), C["ink"], C["saffron"], size_max=110, size_min=70)
    f = font(BLACK, 92)
    d = ImageDraw.Draw(bg)
    url = "savorscout.net"
    uw = d.textlength(url, font=f)
    for i in range(n):
        fr = bg.copy()
        p = ease(min(1.0, i / 6))
        fr.alpha_composite(fl, ((W - fl.width) // 2, int(330 + 30 * (1 - p))))
        fr.alpha_composite(tl, (0, 620))
        dr = ImageDraw.Draw(fr)
        y = 620 + tl.height + 60
        dr.rounded_rectangle(((W - uw) / 2 - 44, y, (W + uw) / 2 + 44, y + 150), 75, fill=C["saffron"])
        dr.text(((W - uw) / 2, y + 22), url, font=f, fill=C["dark"])
        if end.get("sub"):
            fs = font(SEMI, 44)
            for k, line in enumerate(end["sub"].split("\n")):
                lw = dr.textlength(line, font=fs)
                dr.text(((W - lw) / 2, y + 200 + k * 58), line, font=fs, fill=C["soft"])
        yield fr.convert("RGB")


def main():
    spec = json.load(open(sys.argv[1]))
    out = sys.argv[2]
    frames_dir = sys.argv[4] if len(sys.argv) > 4 and sys.argv[3] == "--frames" else None
    global WATERMARK
    WATERMARK = watermark()
    beats = spec["beats"]
    beats[0]["nopop"] = True  # the hook is on screen from the very first frame
    total = sum(round(b["dur"] * FPS) for b in beats) + (round(spec["end"]["dur"] * FPS) if spec.get("end") else 0)
    dur = total / FPS
    silent = out + ".video.mp4"
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                           "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                           "-pix_fmt", "yuv420p", silent], stdin=subprocess.PIPE)
    k = 0
    marks = []
    gens = [(scene_frames, b, round(b["dur"] * FPS)) for b in beats]
    if spec.get("end"):  # no end card by default: a video that loops back to its hook is watched again (lab: x3.28 views)
        gens.append((end_frames, spec["end"], round(spec["end"]["dur"] * FPS)))
    for fn, b, n in gens:
        marks.append(k)
        for j, fr in enumerate(fn(b, n)):
            ff.stdin.write(fr.tobytes())
            if frames_dir and j == min(n - 1, 8):
                os.makedirs(frames_dir, exist_ok=True)
                fr.save(os.path.join(frames_dir, f"{len(marks):02d}.jpg"), quality=85)
            k += 1
    ff.stdin.close(); ff.wait()
    # soundtrack: owned track, trimmed, levelled for a music-only short, faded out
    fade = max(0, dur - (1.2 if spec.get("end") else 0.15))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", silent, "-ss", str(spec.get("track_offset", 0)), "-i", spec["track"],
                    "-filter_complex", f"[1:a]atrim=0:{dur:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.05,afade=t=out:st={fade:.3f}:d={dur - fade:.3f},loudnorm=I=-16:TP=-1.5:LRA=11[a]",
                    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-shortest", out], check=True)
    os.remove(silent)
    print(f"{out}: {dur:.1f} s, {k} frames")


if __name__ == "__main__":
    main()
