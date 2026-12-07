"""Background footage from Pexels, matched to what each place serves.

Pexels footage is free to use without attribution (pexels.com/license); the
outro still credits it. The API key is read from PEXELS_API_KEY. In a Claude
cloud session the key is injected by the network proxy instead, so the header
is only sent when the variable is set.

Clips are trimmed, cropped to 1080x1920, graded a touch warmer and re-encoded
without audio, so the renderer only ever decodes small, uniform files.
"""
import json, os, random, re, subprocess, urllib.parse, urllib.request

API = "https://api.pexels.com/videos/search"

# What to search for, by the cuisine a listing carries ("c" in the data) or the
# page's food. The first term is the most literal; later ones add variety.
QUERIES = {
    "pizza": ["pizza slice", "pepperoni pizza", "pizza cheese", "pizza oven", "pizza"],
    "mexican": ["tacos", "street tacos", "burrito", "quesadilla", "guacamole", "nachos"],
    "café": ["latte art", "pouring coffee", "iced coffee", "espresso shot", "cappuccino", "coffee beans"],
    "coffee": ["latte art", "pouring coffee", "iced coffee", "espresso shot", "cappuccino", "coffee beans"],
    "ramen": ["ramen", "noodles chopsticks", "noodle soup"],
    "korean": ["korean food", "bibimbap", "korean fried chicken", "korean bbq"],
    "japanese": ["japanese food", "udon noodles", "tempura", "gyoza"],
    "sushi": ["sushi", "sushi rolls", "sashimi", "nigiri"],
    "chinese": ["dumplings", "dim sum", "fried rice wok", "chinese food"],
    "asian": ["noodles chopsticks", "stir fry wok", "dumplings", "asian food"],
    "asian fusion": ["stir fry wok", "noodles chopsticks", "bao buns"],
    "thai": ["pad thai", "thai curry", "thai food"],
    "vietnamese": ["pho", "banh mi", "spring rolls"],
    "indian": ["indian curry", "naan bread", "biryani"],
    "italian": ["pasta", "spaghetti", "fresh pasta", "italian food"],
    "burgers": ["burger", "cheeseburger", "smash burger"],
    "sandwich shop": ["sandwich", "deli sandwich", "sub sandwich"],
    "sandwiches": ["sandwich", "deli sandwich", "sub sandwich"],
    "deli": ["deli sandwich", "sandwich"],
    "bakery": ["bakery", "croissant", "fresh bread"],
    "dessert": ["dessert", "cake slice", "ice cream"],
    "ice cream": ["ice cream", "ice cream cone"],
    "seafood": ["seafood", "shrimp", "oysters"],
    "breakfast": ["pancakes", "breakfast eggs", "waffles"],
    "bbq": ["bbq brisket", "barbecue grill", "ribs"],
    "wings": ["chicken wings", "buffalo wings"],
    "fried chicken": ["fried chicken"],
    "donuts": ["donuts", "glazed donut"],
    "bagels": ["bagel", "bagels"],
    "mediterranean": ["falafel", "hummus", "shawarma"],
    "greek": ["gyro", "greek salad"],
    "halal": ["shawarma", "kebab"],
}
FALLBACK = ["food", "restaurant kitchen", "cooking"]


def queries_for(key):
    k = (key or "").lower().replace("-food", "").replace("-", " ").strip()
    return QUERIES.get(k) or QUERIES.get(k.rstrip("s")) or FALLBACK


def search(query, page=1, per_page=40):
    q = urllib.parse.urlencode({"query": query, "orientation": "portrait", "size": "medium",
                                "per_page": per_page, "page": page})
    req = urllib.request.Request(f"{API}?{q}", headers={"User-Agent": "savorscout-social/1.0"})
    if os.environ.get("PEXELS_API_KEY"):
        req.add_header("Authorization", os.environ["PEXELS_API_KEY"])
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r).get("videos", [])


def by_id(video_id):
    """A specific Pexels video, for when a human picked it from the previews."""
    req = urllib.request.Request(f"https://api.pexels.com/videos/videos/{video_id}", headers={"User-Agent": "savorscout-social/1.0"})
    if os.environ.get("PEXELS_API_KEY"):
        req.add_header("Authorization", os.environ["PEXELS_API_KEY"])
    with urllib.request.urlopen(req, timeout=30) as r:
        v = json.load(r)
    return {"id": v["id"], "query": "chosen", "url": v["url"], "by": v["user"]["name"],
            "file": best_file(v)["link"], "duration": v["duration"]}


def best_file(v):
    """The 1080-wide portrait rendition, else the closest one at or above 720 wide."""
    files = [f for f in v.get("video_files", []) if f.get("width") and f.get("height")
             and f["height"] > f["width"] and f.get("file_type") == "video/mp4"]
    if not files:
        return None
    exact = [f for f in files if f["width"] == 1080]
    if exact:
        return min(exact, key=lambda f: f.get("fps") or 30)
    ok = [f for f in files if f["width"] >= 720]
    return min(ok, key=lambda f: abs(f["width"] - 1080)) if ok else None


def pick(key, used, seconds, rng, avoid=()):
    """One clip for a cuisine key, skipping ids in `used` or `avoid`."""
    return pick_queries(rng.sample(queries_for(key), k=len(queries_for(key))), used, seconds, rng, avoid)


# Nov 29: "students on campus lawn" picked two clips from a "young schoolgirls" series for lists of colleges.
# A clip whose Pexels title says it shows children is never picked.
CHILDREN = re.compile(r"\b(school ?girls?|school ?boys?|kids?|child|children|toddlers?|teens?|teenagers?|teenage|adolescents?|elementary|pupils?|"
                      r"preschool|kindergarten|high school|bab(?:y|ies)|(?:little|young) (?:girl|boy)s?|"
                      # Dec 5: "school trip in park" was schoolgirls in uniform with their teacher.
                      r"school ?trips?|field ?trips?|uniformed students|school uniforms?)\b")


# Nov 30: and never a clip whose title says it shows bullying (two picked for Dec 9) or face masks (dated).
# Dec 7: nor flags, banners or Fourth of July props: Dec 16b's first pick was "burger and fries with a sparkler",
# which showed an American flag pick and a sparkler in a December video, and school flags are never shown.
UNSUITABLE = re.compile(r"\b(bull(?:y|ying|ied|ies)|face ?masks?|masked|fight(?:ing)?|flags?|banners?|sparklers?|"
                        r"independence day|fourth of july|4th of july)\b")


def shows_children(v):
    t = v.get("url", "").rstrip("/").rsplit("/", 1)[-1].replace("-", " ").lower()
    return bool(CHILDREN.search(t) or UNSUITABLE.search(t))


def pick_queries(queries, used, seconds, rng, avoid=(), top=8):
    """One clip for the first of `queries` that has an unused match, most literal first."""
    for query in list(queries) + FALLBACK:
        for page in (1, 2):
            try:
                vids = search(query, page=page)
            except Exception as e:  # network hiccup: try the next query
                print(f"pexels search failed for {query!r}: {e}")
                continue
            vids = [v for v in vids if v["id"] not in used and v["id"] not in avoid
                    and v.get("duration", 0) >= seconds + 1 and best_file(v) and not shows_children(v)]
            if vids:
                # Pexels ranks by relevance and quality; stay near the top, vary a little.
                v = rng.choice(vids[:top])
                return {"id": v["id"], "query": query, "url": v["url"], "by": v["user"]["name"],
                        "file": best_file(v)["link"], "duration": v["duration"]}
    raise RuntimeError(f"no Pexels clip found for {key}")


def prepare(clip, out_path, seconds, cache_dir, start=None):
    """Download, trim, crop to 1080x1920 at 30 fps, grade, strip audio.

    `start` (seconds into the clip) overrides the default of starting a second in,
    for a clip whose best stretch is somewhere else.
    """
    os.makedirs(cache_dir, exist_ok=True)
    raw = os.path.join(cache_dir, f"{clip['id']}.mp4")
    if not os.path.exists(raw):
        req = urllib.request.Request(clip["file"], headers={"User-Agent": "savorscout-social/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r, open(raw + ".part", "wb") as f:
            while True:
                b = r.read(1 << 20)
                if not b:
                    break
                f.write(b)
        os.replace(raw + ".part", raw)
    have = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", raw],
                                capture_output=True, text=True, check=True).stdout.strip())
    slow = 1.0
    if have < seconds + 0.05:
        # A clip a little short for its scene plays slightly slower rather than freezing on its last frame.
        slow = (seconds + 0.05) / have
        if slow > 1.25:
            raise ValueError(f"Pexels {clip['id']} is {have:.1f}s; the scene needs {seconds:.1f}s")
        start = 0.0
    elif start is not None:
        start = max(0.0, min(float(start), have - seconds - 0.05))
    else:
        # Start a little in, where clips usually settle after the opening move.
        start = min(1.0, max(0.0, have - seconds - 0.2))
    vf = ("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,"
          + (f"setpts={slow:.4f}*PTS," if slow > 1 else "") +
          "fps=30,eq=contrast=1.06:saturation=1.12:gamma=0.98,colorbalance=rm=0.03:gm=0.0:bm=-0.03")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", raw, "-t", f"{seconds:.2f}",
                    "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", out_path], check=True)
    return out_path


def frame(path, at, out_png):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{at:.2f}", "-i", path, "-frames:v", "1",
                    "-vf", "scale=270:480", out_png], check=True)
