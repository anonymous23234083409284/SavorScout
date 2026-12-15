"""One day of SavorScout posts, from scripts in social/batches/<date>/ to Buffer.

Every day posts 4 TikTok videos, 4 X threads and 4 Threads posts, made the
afternoon before by a scheduled Claude session (social/DAILY.md is its
playbook). The content is researched and written fresh for each day:
videos.json holds the video scripts, posts.json the X and Threads threads,
TikTok captions, posting times and share-card specs. Only the soundtracks
repeat: music.py's library rotates, least recently used first.

    python make_day.py sounds <dir>              # fetch the soundtrack library from the media branch
    python make_day.py build <date> <sounds dir> <rank maps dir> [video id]   (with an id: only that video)
    python make_day.py qa <date>                 # contact sheets: every clip at start, middle, end
    python make_day.py render <date>
    python make_day.py cards <date>
    python make_day.py publish <date> <sounds dir> [--dry-run] [--force]
    python make_day.py verify <date>             # read every scheduled post back from Buffer
    python make_day.py stats                     # every sent post's numbers, best first (social/stats.json)
    python make_day.py update <date> <name>...   # after a fix: re-host and edit those posts in Buffer ("-name" deletes)
    python make_day.py topup <sounds dir> [--dry-run]   # schedule every unscheduled future post, in date order,
                                                 # until Buffer's 10-post queue is full (run twice a day)

Between build and render, look at the qa sheets and replace any clip that
does not show what its caption says: reel.py repick <videos.json> <video> '{"3": [...queries]}'.
"""
import json, os, re, subprocess, sys, urllib.request

# Buffer allows 3,000 API requests per 30 days. Stats checks drained it in Nov,
# so a run asks about at most this many posts (owner, Nov 22: lowered from 60).
STATS_CAP = 25
# Short-form channels every video goes to (owner, Nov 22). No X or Threads.
SHORT_FORM = ("tiktok", "youtube", "instagram")
from io import BytesIO

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import buffer, host, postcard, reel  # noqa: E402

SOCIAL = os.path.dirname(HERE)
ROOT = os.path.dirname(SOCIAL)
UA = {"User-Agent": "savorscout-social/1.0"}


def paths(date):
    return (os.path.join(SOCIAL, "batches", date), os.path.join(SOCIAL, "out", "batches", date),
            os.path.join(SOCIAL, "video", "public", "reel", date))


def remote_and_slug():
    if os.environ.get("GITHUB_TOKEN") and os.environ.get("GITHUB_REPOSITORY"):
        slug = os.environ["GITHUB_REPOSITORY"]
        return f"https://x-access-token:{os.environ['GITHUB_TOKEN']}@github.com/{slug}.git", slug
    url = subprocess.check_output(["git", "remote", "get-url", "origin"], cwd=ROOT, text=True).strip()
    return url, url.rstrip("/").removesuffix(".git").split("github.com/")[-1]


def sounds(dest):
    """Download the soundtrack library (sounds/ on the media branch) into dest."""
    _, slug = remote_and_slug()
    base = f"https://raw.githubusercontent.com/{slug}/{host.BRANCH}/sounds"
    os.makedirs(dest, exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(f"{base}/library.json", headers=UA), timeout=60) as r:
        lib = json.load(r)
    for t in lib["tracks"]:
        path = os.path.join(dest, t["file"])
        if not os.path.exists(path):
            with urllib.request.urlopen(urllib.request.Request(f"{base}/{t['file']}", headers=UA), timeout=120) as r, open(path, "wb") as f:
                f.write(r.read())
    json.dump(lib, open(os.path.join(dest, "library.json"), "w"), indent=1)
    print(f"{len(lib['tracks'])} tracks in {dest}")


def build(date, sounds_dir, rank_dir, only=None):
    """Build the batch's videos; with `only` (a video id), rebuild just that one and keep the others (Nov 28: finishing
    a partly filled day without redoing the videos already rendered)."""
    wdir, out, _ = paths(date)
    os.makedirs(out, exist_ok=True)
    # One build at a time: clips are kept unique across batches by reading the other batches' picks, so two
    # builds at once can pick the same clip, and they race on shared downloads (Nov 26).
    import fcntl
    build.lock = open(os.path.join(SOCIAL, "out", ".build.lock"), "w")
    try:
        fcntl.flock(build.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("another make_day.py build is running; run builds one at a time")
    # Never reuse a clip the account has already posted.
    remote, _ = remote_and_slug()
    history = json.loads(host.read_file(remote, "history.json") or "{}")
    used_path = os.path.join(out, "used-clips.json")
    # Clips rejected on review (wrong subject, a business name or logo) never come back either.
    used = set(history.get("clips", [])) | set(history.get("rejected", [])) | \
        (set(json.load(open(used_path))) if os.path.exists(used_path) else set())
    # Batches built ahead or never published (Buffer was out of requests Nov 21-30) are not in history yet:
    # their clips and the clips rejected on review count too, so a week built in one go never repeats footage.
    import glob
    def clip_ids(node):
        if isinstance(node, dict):
            if isinstance(node.get("clip"), dict) and node["clip"].get("id"):
                yield node["clip"]["id"]
            for v in node.values():
                yield from clip_ids(v)
        elif isinstance(node, list):
            for v in node:
                yield from clip_ids(v)
    for other in glob.glob(os.path.join(SOCIAL, "out", "batches", "*")):
        if os.path.abspath(other) == os.path.abspath(out):
            continue
        for name in ("rejected-clips.json", "reels.json"):
            f = os.path.join(other, name)
            if os.path.exists(f):
                try:
                    d = json.load(open(f))
                except ValueError:
                    continue
                used |= set(d) if name == "rejected-clips.json" else set(clip_ids(d))
    json.dump(sorted(used), open(used_path, "w"))
    subprocess.run([sys.executable, os.path.join(HERE, "reel.py"), os.path.join(wdir, "videos.json"), sounds_dir, rank_dir]
                   + ([only] if only else []), check=True)


def qa(date):
    """Every clip at 10%, 50% and 90% of its scene, labelled with its caption."""
    from PIL import Image, ImageDraw
    wdir, out, _ = paths(date)
    spec = {v["id"]: v for v in json.load(open(os.path.join(wdir, "videos.json")))["videos"]}
    reels = json.load(open(os.path.join(out, "reels.json")))
    os.makedirs(os.path.join(out, "qa"), exist_ok=True)
    for v in reels["videos"]:
        cols = []
        for i, sc in enumerate(v["props"]["scenes"]):
            if "src" not in sc:
                continue
            frames = []
            for k, frac in enumerate((0.1, 0.5, 0.9)):
                f = os.path.join(out, "qa", f"{v['id']}-{i:02d}-{k}.png")
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{sc['dur'] / 30 * frac:.2f}", "-i",
                                os.path.join(SOCIAL, "video", "public", sc["src"]), "-frames:v", "1", "-vf", "scale=150:267", f], check=True)
                frames.append(f)
            s = spec[v["id"]]["scenes"][i]
            cols.append((f"{i}: {(s.get('text') or s.get('title', '')).replace('*', '')[:22]}", frames))
        if not cols:                       # all map scenes, no stock footage to check
            print(f"{v['id']}: no clips")
            continue
        sheet = Image.new("RGB", (150 * len(cols), 267 * 3 + 30))
        d = ImageDraw.Draw(sheet)
        for c, (label, frames) in enumerate(cols):
            d.text((150 * c + 4, 6), label, fill=(255, 220, 120))
            for r, f in enumerate(frames):
                sheet.paste(Image.open(f), (150 * c, 30 + 267 * r))
        sheet.save(os.path.join(out, "qa", f"sheet-{v['id']}.png"))
        print(os.path.join(out, "qa", f"sheet-{v['id']}.png"))


def prune(date, keep_days=3):
    """Every render copies all of video/public/ into a temp bundle, so old days' render inputs and clip
    caches only cost disk. Drop those more than keep_days before this date; the finished videos
    (out/batches/<date>/*.mp4) stay, since the lab and the weekly review read them."""
    import datetime as dt
    import shutil
    cutoff = (dt.date.fromisoformat(date[:10]) - dt.timedelta(days=keep_days)).isoformat()
    for root in (os.path.join(SOCIAL, "video", "public", "reel"), os.path.join(SOCIAL, "out", "batches")):
        if not os.path.isdir(root):
            continue
        for d in os.listdir(root):
            if re.match(r"\d{4}-\d{2}-\d{2}", d) and d[:10] < cutoff:
                target = os.path.join(root, d) if root.endswith("reel") else os.path.join(root, d, "pexels-cache")
                shutil.rmtree(target, ignore_errors=True)


def render(date):
    _, out, _ = paths(date)
    prune(date)
    env = dict(os.environ)          # the browser preinstalled in the cloud container, unless one is set
    env.setdefault("REMOTION_BROWSER", "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell")
    if not os.path.exists(env["REMOTION_BROWSER"]):
        env.pop("REMOTION_BROWSER")
    subprocess.run(["node", os.path.join(SOCIAL, "video", "render.mjs"), os.path.join(out, "manifest.json")],
                   cwd=os.path.join(SOCIAL, "video"), check=True, env=env)


def photo(spec, date):
    """A card's header photo: a Pexels photo by id, or a frame of one of the date's clips."""
    from PIL import Image
    _, out, pub = paths(date)
    if "pexels" in spec:
        req = urllib.request.Request(f"https://api.pexels.com/v1/photos/{spec['pexels']}", headers=UA)
        if os.environ.get("PEXELS_API_KEY"):
            req.add_header("Authorization", os.environ["PEXELS_API_KEY"])
        with urllib.request.urlopen(req, timeout=30) as r:
            src = json.load(r)["src"]["large2x"]
        with urllib.request.urlopen(urllib.request.Request(src, headers=UA), timeout=60) as r:
            path = os.path.join(out, "cards", f"photo-{spec['pexels']}.jpg")
            Image.open(BytesIO(r.read())).convert("RGB").save(path, quality=92)
        return path
    vid, scene, at = spec["clip"]
    path = os.path.join(out, "cards", f"photo-{vid}-{scene}.jpg")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", str(at), "-i", os.path.join(pub, vid, f"s{scene:02d}.mp4"),
                    "-frames:v", "1", path], check=True)
    return path


def cards(date):
    wdir, out, _ = paths(date)
    os.makedirs(os.path.join(out, "cards"), exist_ok=True)
    posts = json.load(open(os.path.join(wdir, "posts.json")))
    for name, c in posts["cards"].items():
        dest = os.path.join(out, "cards", f"{name}.jpg")
        if c["type"] == "tips":
            postcard.tips(dest, photo(c["photo"], date) if c.get("photo") else None, c["kicker"], c["title"],
                          [tuple(i) for i in c["items"]], c.get("note", ""))
        else:
            postcard.ranking(dest, c["title"], c["subtitle"], [tuple(r) for r in c["rows"]], c.get("source", ""), c.get("suffix", ""))
        print(dest)


# Buffer's refusals in the last publish()/add_posts() call: (service, video, message). topup() reads them to tell a full
# queue ("Scheduled posts limit reached", 10 per channel) from YouTube's 3-posts-a-day cap or a time that has passed.
REFUSALS = []


def publish(date, sounds_dir, dry_run=False, force=False):
    """Host every video and card, then schedule the date's posts in Buffer."""
    import datetime as dt
    wdir, out, _ = paths(date)
    if os.path.exists(os.path.join(wdir, "scheduled.json")) and not (dry_run or force):
        # Running twice would post everything twice; delete the posts in Buffer first, then pass --force.
        raise SystemExit(f"{date} is already scheduled (batches/{date}/scheduled.json). Use --force to schedule it again.")
    posts = json.load(open(os.path.join(wdir, "posts.json")))
    reels = json.load(open(os.path.join(out, "reels.json")))
    files = {f"{v['id']}.mp4": os.path.join(out, f"{v['id']}.mp4") for v in reels["videos"]}
    # Cards were only for X and Threads (retired Nov 22): host the ones that exist, never block a day on them.
    files.update({f"{n}.jpg": c for n in posts.get("cards", {}) for c in [os.path.join(out, "cards", f"{n}.jpg")]
                  if os.path.exists(c)})
    missing = [p for p in files.values() if not os.path.exists(p)]
    if missing:
        raise SystemExit(f"missing: {missing}")
    remote, slug = remote_and_slug()
    history = json.loads(host.read_file(remote, "history.json") or "{}")
    lib_path = os.path.join(sounds_dir, "library.json")
    lib = json.load(open(lib_path))
    root_files = {"sounds/library.json": lib_path}
    root_files.update({f"sounds/{t['file']}": os.path.join(sounds_dir, t["file"]) for t in lib["tracks"]})
    history["clips"] = sorted(set(history.get("clips", [])) | {sc["clip"]["id"] for v in reels["videos"]
                                                               for sc in v["props"]["scenes"] if "clip" in sc})
    rejected_path = os.path.join(out, "rejected-clips.json")
    if os.path.exists(rejected_path):
        history["rejected"] = sorted(set(history.get("rejected", [])) | set(json.load(open(rejected_path))))
    history.setdefault("batches", {})[date] = {"videos": [v["id"] for v in reels["videos"]],
                                              "tracks": [v["track"] for v in reels["videos"]],
                                              "posts_planned": {k: [p.get("id") or p.get("video") for p in posts[k]]
                                                                for k in ("tiktok",)}}
    if dry_run:
        print("dry run: would publish", sorted(files), "and schedule", {k: len(v) for k, v in posts.items() if k != "cards"})
        return
    # Media goes under the day it posts, even for a day's second batch (2026-11-02b).
    day = json.load(open(os.path.join(wdir, "videos.json"))).get("date", date)
    urls = host.publish(remote, slug, day, files, {"history.json": json.dumps(history, indent=1)}, root_files)
    chans = buffer.channels()
    done, failed = [], []
    soon = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=5)
    late = [p["video"] for p in posts["tiktok"] if dt.datetime.fromisoformat(p["at"]) <= soon]
    if late:
        print(f"  skipped, its time has passed: {', '.join(late)}")
    for p in posts["tiktok"]:
        when = dt.datetime.fromisoformat(p["at"])
        if when <= soon:
            continue
        for service in SHORT_FORM:
            if service not in chans:
                continue
            meta = short_meta(service, wdir, p)
            try:
                res = buffer.create(chans[service]["id"], p["text"], when,
                                    [buffer.video(urls[p["video"] + ".mp4"], 1200)], meta)
            except Exception as e:   # one channel failing must not stop the others
                print(f"  FAILED {service:9} {p['video']}: {e}")
                REFUSALS.append((service, p["video"], str(e)))
                failed.append(p["video"])
                continue
            done.append({"service": service, "at": res["dueAt"], "post_id": res["id"], "what": p["video"]})
    for service in ():   # X and Threads retired (owner, Nov 22)
        for p in posts.get(service, []):
            when = dt.datetime.fromisoformat(p["at"])
            items = [{"text": t, "assets": []} for t in p["thread"]]
            if p.get("card"):
                items[0]["assets"] = [buffer.image(urls[p["card"] + ".jpg"])]
            meta = {"thread": items}
            if service == "threads" and p.get("topic"):
                meta["topic"] = p["topic"]
            res = buffer.create(chans[service]["id"], p["thread"][0], when, items[0]["assets"], {service: meta})
            done.append({"service": service, "at": res["dueAt"], "post_id": res["id"], "what": p["id"]})
    for d in sorted(done, key=lambda d: d["at"]):
        print(f"  {d['at']}  {d['service']:8} {d['what']:24} {d['post_id']}")
    history["batches"][date]["posts"] = done
    host.publish(remote, slug, day, {}, {"history.json": json.dumps(history, indent=1)})
    # Nov 30: Buffer's free plan holds 10 scheduled posts per channel, so a day can be refused whole. Never record a
    # day as scheduled when nothing went in (the next run would skip it); say what is missing and how to add it.
    if done:
        json.dump(done, open(os.path.join(wdir, "scheduled.json"), "w"), indent=1)
    if failed:
        names = " ".join(dict.fromkeys(failed))
        add = f"make_day.py update {date} {names}" if done else f"make_day.py publish {date} <sounds dir>"
        raise SystemExit(f"NOT SCHEDULED: {names}. Buffer refused them (see FAILED above). Once earlier posts "
                         f"have gone out and freed slots, run: {add}")


def short_meta(service, wdir, p):
    """Buffer metadata for one short-form post: a Short needs a title, a Reel its type; TikTok needs none."""
    if service == "youtube":
        return {"youtube": {"title": youtube_title(wdir, p), "categoryId": "26"}}
    if service == "instagram":
        return {"instagram": {"type": "reel", "shouldShareToFeed": True}}
    return None


def add_posts(date, names):
    """Schedule the named videos of a partly scheduled batch (posts Buffer refused earlier: its free plan holds
    10 scheduled posts per channel). Hosts each video under a fresh file name, creates a post on every connected
    short-form channel that doesn't have one yet, saves scheduled.json after every post, and stops trying a
    channel at its first refusal. Returns True when every post went in."""
    import datetime as dt, time
    wdir, out, _ = paths(date)
    posts = {p["video"]: p for p in json.load(open(os.path.join(wdir, "posts.json")))["tiktok"]}
    sched_path = os.path.join(wdir, "scheduled.json")
    sched = json.load(open(sched_path)) if os.path.exists(sched_path) else []
    day = json.load(open(os.path.join(wdir, "videos.json"))).get("date", date)
    tag = time.strftime("%H%M%S")
    files = {f"{n}-{tag}.mp4": os.path.join(out, f"{n}.mp4") for n in names}
    missing = [f for f in files.values() if not os.path.exists(f)]
    if missing:
        raise SystemExit(f"missing: {missing}")
    remote, slug = remote_and_slug()
    urls = host.publish(remote, slug, day, files)
    chans = buffer.channels()
    refused = set()
    for n in names:
        p = posts[n]
        when = dt.datetime.fromisoformat(p["at"])
        for service in SHORT_FORM:
            if service not in chans or service in refused:
                continue
            if any(x["what"] == n and x["service"] == service for x in sched):
                continue
            try:
                res = buffer.create(chans[service]["id"], p["text"], when,
                                    [buffer.video(urls[f"{n}-{tag}.mp4"], 1200)], short_meta(service, wdir, p))
            except Exception as e:
                print(f"  FAILED {service:9} {n}: {e}")
                REFUSALS.append((service, n, str(e)))
                refused.add(service)
                continue
            sched.append({"service": service, "at": res["dueAt"], "post_id": res["id"], "what": n})
            sched.sort(key=lambda x: x["at"])
            json.dump(sched, open(sched_path, "w"), indent=1)
            print(f"  {res['dueAt']}  {service:8} {n:24} {res['id']}")
    return not refused


def topup(sounds_dir, dry_run=False, margin_min=10):
    """Keep Buffer's queue full. Its free plan holds 10 scheduled posts per channel, so at 6 posts a day the
    queue reaches only about a day and a half ahead, and every post that goes out frees one slot (Nov 30). This
    schedules every not-yet-scheduled future post, batch by batch in date order, until Buffer refuses one: a
    batch with nothing scheduled goes through publish(), a partly scheduled one through add_posts(). It stops at a
    batch that isn't rendered (rebuild it first) and reports posts whose time passed before they were scheduled.
    Run it after posts go out: 2:37 pm and 9:37 pm ET fit the day's slots. Returns the number of posts added."""
    import datetime as dt
    from zoneinfo import ZoneInfo
    tz = ZoneInfo(json.load(open(os.path.join(SOCIAL, "config.json")))["timezone"])
    now = dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=margin_min)
    today = now.astimezone(tz).date().isoformat()
    root = os.path.join(SOCIAL, "batches")
    batches = sorted(b for b in os.listdir(root) if re.match(r"^\d{4}-\d{2}-\d{2}b?$", b) and b[:10] >= today
                     and os.path.exists(os.path.join(root, b, "posts.json")))
    added = 0
    for b in batches:
        wdir, out, _ = paths(b)
        sched_path = os.path.join(wdir, "scheduled.json")
        sched = json.load(open(sched_path)) if os.path.exists(sched_path) else None
        # Scheduled once a non-YouTube channel has it: YouTube caps scheduled posts a day (3 on Dec 4-5, 2 on Dec 14,
        # 1 on Dec 15), so a video it refused is not retried there, but one that only YouTube took is retried on
        # TikTok and Instagram.
        done = {x["what"] for x in (sched or []) if x["service"] != "youtube"}
        todo = [p for p in json.load(open(os.path.join(wdir, "posts.json")))["tiktok"] if p["video"] not in done]
        future = [p for p in todo if dt.datetime.fromisoformat(p["at"]) > now]
        missed = [p["video"] for p in todo if dt.datetime.fromisoformat(p["at"]) <= now]
        if missed:
            print(f"{b}: never scheduled and its time has passed: {', '.join(missed)}")
        if not future:
            continue
        unrendered = [p["video"] for p in future if not os.path.exists(os.path.join(out, p["video"] + ".mp4"))]
        if unrendered:
            print(f"{b}: not rendered ({', '.join(unrendered)}); stopping here. Build and render it, then run topup again.")
            break
        names = [p["video"] for p in future]
        print(f"{b}: scheduling {', '.join(names)}" + (" (dry run)" if dry_run else ""))
        if dry_run:
            continue
        before = len(done)
        REFUSALS.clear()
        if sched is None:
            try:
                publish(b, sounds_dir)
            except SystemExit as e:
                print(e)
                if not REFUSALS:   # not a refusal from Buffer (a missing file): stop, don't skip ahead of this batch
                    break
        else:
            add_posts(b, names)
        after = (len({x["what"] for x in json.load(open(sched_path)) if x["service"] != "youtube"})
                 if os.path.exists(sched_path) else 0)
        added += after - before
        # Dec 5: only a full queue stops the run. YouTube's cap of 3 posts a day and a time that has passed used to
        # stop it too, so each run got one batch further and the next day's posts could miss their slots.
        if any("limit reached" in r[2].lower() for r in REFUSALS):
            print(f"Buffer's queue is full; {b} and later batches wait for the next topup.")
            break
        if REFUSALS:
            # Dec 15: the cap went from 2 a day to 1, so name the number Buffer gives instead of a fixed one.
            caps = {m.group(1) for r in REFUSALS for m in [re.search(r"allows in a day \((\d+)\)", r[2])] if m}
            cap = f"YouTube takes {'/'.join(sorted(caps))} a day" if caps else "see FAILED above"
            print(f"{b}: Buffer refused {len(REFUSALS)} post(s), not for a full queue ({cap}); "
                  f"going on to the next batch.")
    print(f"topup: {added} post(s) added")
    return added


def youtube_title(wdir, p):
    """A Short's title: the video's hook question ("Which UAC school has the most restaurants within a 10-minute
    walk?") plus #Shorts, under 100 characters (owner, Nov 30). The caption's first line opened on the tease
    ("UA Little Rock is 2nd 👀 Which...") and was cut off mid-sentence at 88 characters."""
    hook = ""
    try:
        v = next(x for x in json.load(open(os.path.join(wdir, "videos.json")))["videos"] if x["id"] == p["video"])
        hook = next((s.get("text", "") for s in v["scenes"] if s.get("style") == "hook"), "")
    except (OSError, StopIteration, KeyError):
        pass
    title = " ".join((p.get("title") or hook.replace("*", "") or p["text"].split("\n")[0]).split())
    if "#shorts" not in title.lower():
        title = (title if len(title) <= 90 else title[:89].rsplit(" ", 1)[0] + "…") + " #Shorts"
    return title[:99]


def verify(date):
    """Read every scheduled post back from Buffer and check it against posts.json.

    Text, thread parts, Threads topic, posting time, and that each video or
    card is attached and publicly served. Returns the number of posts with a
    problem (0 means all is as written).
    """
    import datetime as dt
    from zoneinfo import ZoneInfo
    wdir, _, _ = paths(date)
    sched = json.load(open(os.path.join(wdir, "scheduled.json")))
    posts = json.load(open(os.path.join(wdir, "posts.json")))
    tz = ZoneInfo(json.load(open(os.path.join(SOCIAL, "config.json")))["timezone"])
    want = {p["video"]: p for p in posts["tiktok"]}
    want.update({p["id"]: p for p in posts.get("twitter", []) + posts.get("threads", [])})
    query = """query($id: PostId!) { post(input: {id: $id}) { id status dueAt externalLink error { message } text assets { source }
      metadata { ... on TwitterPostMetadata { thread { text assets { source } } }
                 ... on ThreadsPostMetadata { topic thread { text assets { source } } } } } }"""

    def served(url):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, method="HEAD", headers=UA), timeout=30) as r:
                return r.status == 200
        except Exception:
            return False

    problems = 0
    for s in sorted(sched, key=lambda d: d["at"]):
        p = buffer.gql(query, {"id": s["post_id"]})["post"]
        w = want[s["what"]]
        when = dt.datetime.fromisoformat(p["dueAt"].replace("Z", "+00:00")).astimezone(tz)
        sent = p["status"] == "sent"         # once it posts, Buffer swaps in its own copy of the media
        issues = [] if p["status"] in ("scheduled", "sent") else [f"status {p['status']}"]
        if p.get("error"):
            issues.append(f"error: {p['error'].get('message')}")
        if when != dt.datetime.fromisoformat(w["at"]).astimezone(tz):
            issues.append("time differs")
        urls = [a["source"] for a in p["assets"] or []]
        if s["service"] in SHORT_FORM:
            parts = 1
            # Once posted, Buffer holds the caption as TikTok returns it, line breaks flattened to spaces.
            if " ".join(p["text"].split()) != " ".join(w["text"].split()):
                issues.append("caption differs")
            if not urls or not (sent or re.search(rf"/{re.escape(s['what'])}(-\d+)?\.mp4$", urls[0])):
                issues.append("video missing")
        else:
            thread = (p["metadata"] or {}).get("thread") or []
            parts = len(thread)
            if [t["text"] for t in thread] != w["thread"]:
                issues.append("thread differs")
            first = [a["source"] for a in (thread[0]["assets"] if thread else [])]
            if w.get("card") and not (first and (sent or re.search(rf"/{re.escape(w['card'])}(-\d+)?\.jpg$", first[0]))):
                issues.append("card missing")
            urls += first
            if s["service"] == "threads" and (p["metadata"] or {}).get("topic") != w.get("topic"):
                issues.append("topic differs")
        if not sent:
            issues += [f"not served: {u}" for u in sorted(set(urls)) if not served(u)]
        problems += bool(issues)
        state = "sent " + (p.get("externalLink") or "") if sent else "scheduled"
        print(f"  {when:%a %I:%M %p}  {s['service']:8} {s['what']:20} parts={parts}  {'; '.join(issues) or 'OK'}  ({state.strip()})")
    print(f"{len(sched)} posts read back, {problems} with problems")
    return problems


def update(date, names):
    """Bring already-scheduled posts in line with posts.json after a fix, without re-posting the day.

    Each name is a TikTok video id or an X/Threads post id from posts.json. Its
    current video or card is hosted under a fresh file name (Buffer may keep a
    copy of the old file), then its Buffer post is edited in place, or created
    if it was never scheduled. "-name" deletes that name's posts from Buffer.
    """
    import datetime as dt, time
    wdir, out, _ = paths(date)
    posts = json.load(open(os.path.join(wdir, "posts.json")))
    sched_path = os.path.join(wdir, "scheduled.json")
    sched = json.load(open(sched_path)) if os.path.exists(sched_path) else []
    day = json.load(open(os.path.join(wdir, "videos.json"))).get("date", date)
    tag = time.strftime("%H%M%S")
    want = {}
    for service in ("tiktok", "twitter", "threads"):
        for p in posts.get(service, []):
            want[p.get("video") or p["id"]] = (service, p)
    drop = [n[1:] for n in names if n.startswith("-")]
    keep = [n for n in names if not n.startswith("-")]
    unknown = [n for n in keep if n not in want]
    if unknown:
        raise SystemExit(f"not in posts.json: {unknown}")
    files = {}
    for n in keep:
        service, p = want[n]
        if service == "tiktok":
            files[f"{n}-{tag}.mp4"] = os.path.join(out, f"{n}.mp4")
        elif p.get("card"):
            files[f"{p['card']}-{tag}.jpg"] = os.path.join(out, "cards", f"{p['card']}.jpg")
    missing = [f for f in files.values() if not os.path.exists(f)]
    if missing:
        raise SystemExit(f"missing: {missing}")
    remote, slug = remote_and_slug()
    urls = host.publish(remote, slug, day, files) if files else {}
    chans = buffer.channels()
    edit = """mutation($input: EditPostInput!) { editPost(input: $input) {
      ... on PostActionSuccess { post { id dueAt status } } ... on MutationError { message } } }"""
    for n in drop:
        for old in [x for x in sched if x["what"] == n]:
            buffer.delete(old["post_id"])
            sched.remove(old)
            print(f"  deleted {old['service']:8} {n}")
    try:
        _update_posts(keep, want, urls, tag, sched, chans, edit)
    finally:   # Nov 30: a refusal mid-way used to lose the record of posts already created (a retry duplicated them)
        sched.sort(key=lambda x: x["at"])
        json.dump(sched, open(sched_path, "w"), indent=1)


def _update_posts(keep, want, urls, tag, sched, chans, edit):
    import datetime as dt
    for n in keep:
        service, p = want[n]
        when = dt.datetime.fromisoformat(p["at"])
        if service == "tiktok":
            text, assets, meta = p["text"], [buffer.video(urls[f"{n}-{tag}.mp4"], 1200)], None
        else:
            items = [{"text": t, "assets": []} for t in p["thread"]]
            if p.get("card"):
                items[0]["assets"] = [buffer.image(urls[f"{p['card']}-{tag}.jpg"])]
            m = {"thread": items}
            if service == "threads" and p.get("topic"):
                m["topic"] = p["topic"]
            text, assets, meta = p["thread"][0], items[0]["assets"], {service: m}
        old = next((x for x in sched if x["what"] == n and x["service"] == service), None)
        if old:
            inp = {"id": old["post_id"], "text": text, "assets": assets, "mode": "customScheduled",
                   "schedulingType": "automatic",
                   "dueAt": when.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")}
            if meta:
                inp["metadata"] = meta
            res = buffer.gql(edit, {"input": inp})["editPost"]
            if "post" not in res:
                raise SystemExit(f"{n}: {res}")
            old["at"] = res["post"]["dueAt"]
            print(f"  edited  {service:8} {n}")
        else:
            res = buffer.create(chans[service]["id"], text, when, assets, meta)
            sched.append({"service": service, "at": res["dueAt"], "post_id": res["id"], "what": n})
            print(f"  created {service:8} {n}")


def stats():
    """Every sent post's numbers from Buffer, written to social/stats.json and printed best first.

    TikTok is ranked by average watch time, the number that decides whether
    TikTok shows a video to more people: most videos lose viewers in the
    first two seconds, and the ones that hold them get pushed. X and Threads
    are ranked by views. The daily run reads this before choosing ideas.
    """
    import datetime as dt
    from zoneinfo import ZoneInfo
    import glob
    tz = ZoneInfo(json.load(open(os.path.join(SOCIAL, "config.json")))["timezone"])
    remote, _ = remote_and_slug()
    history = json.loads(host.read_file(remote, "history.json") or "{}")
    ids, due = {}, {}
    for group in ("days", "weeks", "batches"):
        for key, b in (history.get(group) or {}).items():
            for p in b.get("posts", []):
                ids[p["post_id"]] = (p["service"], p.get("what") or key)
                due[p["post_id"]] = p.get("at") or key
    for f in glob.glob(os.path.join(SOCIAL, "batches", "*", "scheduled.json")):
        for p in json.load(open(f)):
            ids[p["post_id"]] = (p["service"], p["what"])
            due[p["post_id"]] = p.get("at") or ""
    # The last pull's numbers, by post: a post Buffer won't answer for (its API allows only so many
    # requests in a window, one per post here) keeps what it had instead of vanishing from the file.
    try:
        prev = json.load(open(os.path.join(SOCIAL, "stats.json")))["posts"]
    except (FileNotFoundError, ValueError, KeyError):
        prev = []
    old = {r["id"]: r for r in prev if r.get("id")}
    old_by_what = {(r["service"], r["what"]): r for r in prev}      # rows from before posts carried their id
    query = """query($id: PostId!) { post(input: {id: $id}) { id status sentAt text externalLink
      metrics { name value } } }"""
    rows, kept, missing, limited = [], 0, 0, False
    # Buffer's API allows 3,000 requests per 30 days (150 per 15 min, 600 per day). Pulling every post
    # every run used them all up by Nov 21, which stopped posting until Nov 30. So: only ask about posts
    # whose numbers are still moving (TikTok from the last 10 days, X/Threads from the last 3), and never
    # more than 60 requests in one run. Older posts keep their last numbers.
    now = dt.datetime.now(dt.timezone.utc)
    stamp = now.isoformat(timespec="minutes")
    def posted_at(pid):
        try:
            d = dt.datetime.fromisoformat(str(due.get(pid) or "")[:25].replace("Z", "+00:00"))
        except ValueError:
            return None
        return d if d.tzinfo else d.replace(tzinfo=tz)
    def settled(pid, service):
        d = posted_at(pid)
        return d is None or (now - d).days > (10 if service in SHORT_FORM else 3)
    def last_row(pid):
        service, what = ids[pid]
        return old.get(pid) or old_by_what.get((service, what))
    # Dec 8: this used to ask about the newest posts first, and the newest are the ones still waiting in Buffer's
    # queue, which have no numbers yet: about half of each run's requests went to them, and 68 sent posts (most of
    # Dec 1-6) never got numbers. Posts read minutes after going out kept those first numbers (0-20 views) for good,
    # and the lab learned from them as if they were days old. Now each row records when it was read ("asked"), and
    # a run asks, TikTok first (the lab learns from TikTok): posts out 12+ hours never read, then one last read of
    # each TikTok past its 10 days whose readings all came before then, then the posts still gaining views whose
    # numbers are oldest. Posts Buffer says never went out (or no longer has) are not asked again ("unsent").
    unsent = {}
    try:
        unsent = json.load(open(os.path.join(SOCIAL, "stats.json"))).get("unsent", {})
    except (FileNotFoundError, ValueError):
        pass
    def read_at(row):
        try:
            return dt.datetime.fromisoformat(row["asked"])
        except (KeyError, TypeError, ValueError):
            return None
    def out_for(pid, hours):
        d = posted_at(pid)
        return d is not None and d <= now - dt.timedelta(hours=hours)
    def tier(pid):
        service, last = ids[pid][0], last_row(pid)
        if pid in unsent or not out_for(pid, 12):
            return None
        if not settled(pid, service):
            return (0, "") if last is None else (2, (last or {}).get("asked", ""))
        when = read_at(last) if last else None
        if service == "tiktok" and (when is None or when < posted_at(pid) + dt.timedelta(days=10)):
            return (1, "")
        return None
    waiting = sum(1 for pid in ids if not out_for(pid, 12) and not last_row(pid))
    to_ask = sorted((pid for pid in ids if tier(pid) is not None),
                    key=lambda pid: (ids[pid][0] != "tiktok", tier(pid), due.get(pid) or ""))[:STATS_CAP]
    asked = len(to_ask)
    to_ask = set(to_ask)
    for pid in ids:
        service, what = ids[pid]
        p = None
        if not limited and pid in to_ask:
            try:
                p = buffer.gql(query, {"id": pid}, retries=4)["post"]
            except buffer.BufferError as e:
                if "HTTP 429" in str(e):        # out of requests for now: stop asking, keep the old numbers
                    limited = True
                elif "not found" in str(e).lower():
                    unsent[pid] = "not found"
                else:
                    print(f"  could not read {service} {what}: {str(e)[:120]}")
            except Exception as e:               # a network hiccup
                print(f"  could not read {service} {what}: {e}")
        if p is None:
            last = last_row(pid)
            if last:
                rows.append({**last, "id": pid})
                kept += 1
            elif out_for(pid, 12) and pid not in unsent:
                missing += 1
            continue
        if p["status"] != "sent":
            unsent[pid] = p["status"]       # 12+ hours past its time and not sent: it failed or was removed
            last = last_row(pid)
            if last:
                rows.append({**last, "id": pid})
            continue
        m = {x["name"]: x["value"] for x in p.get("metrics") or []}
        rows.append({"id": pid, "service": service, "what": what, "sent": p["sentAt"], "link": p.get("externalLink"),
                     "text": p["text"].split("\n")[0][:90], "views": m.get("Video Views", m.get("Views", m.get("Impressions", 0))),
                     "avg_watch_s": m.get("Avg. Watch Time (sec)"), "shares": m.get("Shares", m.get("Reposts", 0)),
                     "likes": m.get("Reactions", 0), "comments": m.get("Comments", 0), "metrics": m,
                     "asked": stamp})
    rows.sort(key=lambda r: r["sent"])
    # Dec 7: this used to say "rate limit" whenever any post kept old numbers, which every run does (posts past
    # their 10 days are never asked again, and at most STATS_CAP are asked), so it read as a 429 that never came.
    if limited:
        print(f"Buffer's rate limit stopped the pull: {kept} posts keep their last numbers, {missing} have none yet. "
              f"Run `make_day.py stats` again in an hour for fresh numbers.")
    elif kept or missing:
        print(f"Asked Buffer about {asked} recent post(s) (at most {STATS_CAP} a run); {kept} older or capped post(s) "
              f"keep their last numbers, {missing} have none yet ({waiting} out less than 12 hours or not yet, not asked).")
    with open(os.path.join(SOCIAL, "stats.json"), "w") as f:
        json.dump({"pulled": stamp, "posts": rows, "unsent": unsent}, f, indent=1)
    for service, key in (("tiktok", "avg_watch_s"), ("threads", "views"), ("twitter", "views")):
        part = sorted((r for r in rows if r["service"] == service), key=lambda r: -(r[key] or 0))
        if not part:
            continue
        print(f"{service} ({len(part)} sent), best first by {key}:")
        for r in part:
            when = dt.datetime.fromisoformat(r["sent"].replace("Z", "+00:00")).astimezone(tz)
            watch = f"{r['avg_watch_s']:.1f}s watched" if r["avg_watch_s"] is not None else ""
            print(f"  {when:%a %m/%d}  {r['views']:>5.0f} views  {watch:>12}  {r['shares']:>3.0f} shares  "
                  f"{r['likes']:>3.0f} likes  {r['what']}")
    return rows


def maps(date, parallel=2):
    """Rank maps for a batch: reuses a school's map from any earlier day and renders only the missing ones."""
    import glob, shutil
    from concurrent.futures import ThreadPoolExecutor
    out = subprocess.run([sys.executable, os.path.join(HERE, "lab.py"), "maps", date], capture_output=True, text=True).stdout
    lines = [l.split() for l in out.splitlines() if re.match(r"^[a-z0-9-]+ -?[0-9.]+ -?[0-9.]+", l)]
    dest = os.path.join(SOCIAL, "out", "rankmaps", date)
    os.makedirs(dest, exist_ok=True)
    todo = []
    # Nov 30: a map is done only when its map.json exists (rankmap.py writes it last). A process killed for memory
    # left map.png half-written and no map.json, and the old "folder not empty" test counted that as done.
    def done(path):
        return os.path.exists(os.path.join(path, "map.json"))
    for slug, lat, lng, *_ in lines:
        d = os.path.join(dest, slug)
        if done(d):
            continue
        if os.path.isdir(d):
            shutil.rmtree(d)
        prev = [p for p in glob.glob(os.path.join(SOCIAL, "out", "rankmaps", "*", slug)) if done(p)]
        if prev:
            shutil.copytree(sorted(prev)[-1], d, dirs_exist_ok=True)
        else:
            todo.append((slug, lat, lng))
    print(f"{len(lines)} maps: {len(lines) - len(todo)} reused, {len(todo)} to render")
    def one(t):
        slug, lat, lng = t
        with open(os.path.join(dest, slug + ".log"), "w") as log:
            r = subprocess.run([sys.executable, os.path.join(HERE, "rankmap.py"), slug, lat, lng, os.path.join(dest, slug)], stdout=log, stderr=log)
        print(f"  {slug}: {'ok' if r.returncode == 0 else 'FAILED'}", flush=True)
        return r.returncode
    with ThreadPoolExecutor(parallel) as ex:
        bad = sum(1 for rc in ex.map(one, todo) if rc)
    return bad


def handoff(date, more=()):
    """A posting sheet for when Buffer can't be used (its API was out of requests Nov 21-30): every post
    for the day in time order, with the file to attach and the text to paste. Writes POST-THESE.txt next
    to the rendered videos and cards."""
    import datetime as dt
    out_dir = os.path.join(SOCIAL, "out", "batches", date)
    items = []
    for b in (date, *more):                    # several batches for one day (e.g. 2026-11-21 and 2026-11-21b)
        items += handoff_items(json.load(open(os.path.join(SOCIAL, "batches", b, "posts.json"))))
    lines = [f"Posts for {date[:10]} (Eastern time). Attach the file, paste the text. In a thread, each part is a reply to the one before.", ""]
    for at, where, f, parts in sorted(items):
        t = dt.datetime.fromisoformat(at)
        lines += [f"=== {t:%-I:%M %p}  {where}  ·  attach {f}"]
        for i, part in enumerate(parts):
            lines += ([f"--- part {i + 1}"] if len(parts) > 1 else []) + [part]
        lines += [""]
    path = os.path.join(out_dir, "POST-THESE.txt")
    open(path, "w").write("\n".join(lines))
    print(path)


def handoff_items(p):
    items = [(x["at"], "TikTok", x["video"] + ".mp4", [x["text"]]) for x in p.get("tiktok", [])]
    items += [(x["at"], "X", x["card"] + ".jpg (in cards/)", x["thread"]) for x in p.get("twitter", [])]
    items += [(x["at"], "Threads", x["card"] + ".jpg (in cards/)", x["thread"]) for x in p.get("threads", [])]
    return items


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "maps":
        sys.exit(1 if maps(sys.argv[2]) else 0)
    if cmd == "handoff":
        handoff(sys.argv[2], sys.argv[3:])
        sys.exit(0)
    if cmd == "sounds":
        sounds(sys.argv[2])
    elif cmd == "build":
        build(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5] if len(sys.argv) > 5 else None)
    elif cmd == "qa":
        qa(sys.argv[2])
    elif cmd == "render":
        render(sys.argv[2])
    elif cmd == "cards":
        cards(sys.argv[2])
    elif cmd == "publish":
        publish(sys.argv[2], sys.argv[3], "--dry-run" in sys.argv, "--force" in sys.argv)
    elif cmd == "verify":
        sys.exit(1 if verify(sys.argv[2]) else 0)
    elif cmd == "stats":
        stats()
    elif cmd == "update":
        update(sys.argv[2], sys.argv[3:])
    elif cmd == "topup":
        topup(sys.argv[2], "--dry-run" in sys.argv)
