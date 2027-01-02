# The daily batch

Every day SavorScout posts **6 short videos** (4 countdowns and 2 skits from Dec 15; `perf.py mix` moves the split
with the numbers) to TikTok, YouTube Shorts and Instagram Reels
through Buffer, all new. No X or Threads (retired Nov 22). The one thing that repeats is the soundtrack. The
library on the `social-media` branch (`sounds/`) rotates, least recently used first.

A scheduled Claude session runs this every afternoon. These are its steps. A person can run them the same way.

## Posting is automatic. The owner never posts by hand.

The owner said so on Nov 26. Never hand over videos, cards or posting sheets (`make_day.py handoff` is retired).
If Buffer can't be used, hold the batch and re-slot it to the next empty day in the queue: move
`social/batches/<date>`, `social/out/batches/<date>`, `social/out/rankmaps/<date>` and the hook takes
(`social/show/takes/cd-<date>-*`), change "date" in videos.json and the post times in posts.json, and re-date the
videos' rows in experiments.json and lab/videos.jsonl, so the 14-day no-repeat rule counts them on the day they post.
That is what happened to Nov 26-29: never posted, so on Nov 26 they became the 4 main videos of Dec 4-7.

Each day is 6 videos: 4 in `<date>` and 2 in `<date>b`, posted between the main times and at least 90 minutes
from every other post. From Dec 15 the b batch holds the day's skits (`show.py batch <date>b ... --times auto`). Each run schedules every built batch whose posts are still in the future and that has no
`scheduled.json`, so the next few days are always in Buffer; a time that has passed is never scheduled.
`make_day.py publish` no longer needs card images.

## Buffer's API budget (it ran out Nov 21-30)

Buffer allows 3,000 API requests per 30 days (150 per 15 minutes, 600 per day). The old stats pull asked
about every post ever made (~190 requests a run) and used the month up on Nov 21; it reset on Nov 30 at 9:18 am,
and posting through Buffer resumed that morning. `stats` asks only about posts still gaining views and never more
than 25 requests a run (`STATS_CAP`). Keep each day well under 600 requests: about 3 per post (one per channel)
plus the reads. If the budget runs out again, stop calling Buffer until it resets and keep building.

## Lessons from the Nov 25 run (read before building)

- **Which schools count.** `four_year()` in lab.py decides who is in a state, region or city list. Community
  colleges whose names don't say so ("College of Southern Nevada", "College of DuPage", City Colleges of
  Chicago, FSC Jacksonville) are listed in `TWO_YEAR_SLUGS`; "University and ... College" names (LSU,
  Southern University) count as four-year. When a list shows a "College of ..." school or misses a big
  university, fix the rule, then re-check every built video that is not posted yet.
- **Conference lists are 2026-27 full members** (Texas State and Gonzaga are in the new Pac-12, Louisiana
  Tech in the Sun Belt, UMass in the MAC, Delaware and Missouri State in Conference USA). Check memberships
  again every July. Leave a conference out while a member is missing from the data (the Mountain West:
  Air Force, Grand Canyon), or say "n of the N" in the title.
- **A "b" batch posts between the main slots, at least 90 minutes from every other post that day.** Only a
  gap of 180+ minutes fits one; check all six times before saving posts.json.
- **Re-scripting a date:** delete its videos.json and posts.json first. `lab.py script --force` counts the
  old file as "used in the last 14 days" and quietly picks other rankings.
- **Rebuilding one finished video:** pin its `"track"` and each footage scene's `"clip"` (ids from
  `out/batches/<batch>/reels.json`) first, or the rebuild picks a new soundtrack that can clash with another
  video that day. Then `python reel.py ../batches/<batch>/videos.json /tmp/sounds ../out/rankmaps/<batch> <id>`
  and `node render.mjs ../out/batches/<batch>/manifest.json <id>` (from social/video). Do it before any later
  day's render: `make_day.py render` prunes render inputs more than 3 days older than the date it renders.
- **Spoken "St."**: write "Saint" in `say` lines ("Saint Cloud State", "Saint Germain Street"); the street
  expander reads "St" as "Street".

## Lessons from the Nov 26 run

- **Lists of 13 or 14 schools now show every row.** They used to be cut to 12 under an "All 18 ACC schools"
  title, silently dropping the place just below the countdown (SMU in the ACC, UNC Charlotte in North
  Carolina). `reel.list_size` shrinks the type for 13-14 rows so the list ends where 12 rows did. After any
  change to a list, check that the list's positions run straight into the countdown's (…7, 6, then #5).
- **Ids repeat across dates** ("20-countdown" ran Nov 12 and again Dec 5). `lab.batch_of()` matches a post
  to the latest batch with its id on or before the day it went out. Matching by id alone had scored the
  Dec 5 video with Nov 12's numbers and trained the model on the wrong scripts for 7 posts.
- **Online-only schools stay out of walking rankings** (`ONLINE_ONLY`: Penn State World Campus, UA
  Grantham, Thomas Edison State, Empire State, Franklin). Long names get a short form in `EXTRA_NAMES`.
  A non-flagship must never shorten to a bare state name ("University of North Carolina at Pembroke"
  read as "North Carolina"); scan for that when adding schools.
- **Ties are said as ties:** "Tied for dead last: Wake Forest and Notre Dame, with just 6 each" and
  "Also number 3: Mizzou. 98."
- **New groups before repeats.** The Ivy League's first video had 4,448 views, the re-run 10 days later 462.
  Before pinning a grouping, search every batch for it (`grep -l '"conf:sec"' social/batches/*/videos.json`);
  a state's `state:` and `state5k:` lists count as one grouping (`lab.grouping()`), and the hand-off batches
  of Nov 22-25 count too. Already run: SEC, ACC, Big Ten, Big 12 (Nov 19-20), UC (Nov 13, 21), Ivy League,
  Big East, DC, Boston, Georgia, Alabama, Michigan. New on Nov 26: SUNY and the UAA (`NEW_GROUPS`).
- **Spread schools across a day.** Before pinning a b batch, check its schools against the same day's
  main videos (a conference that shares 4 schools with the day's famous-20 list goes on another day).
- **One build at a time.** `make_day.py build` now takes a lock (`social/out/.build.lock`) and a second build
  exits: two at once can pick the same clip and race on shared downloads. Renders can run beside a build.

## Lessons from the Nov 27 run

- **Seven mid-major conferences are in `NEW_GROUPS`** (2026-27 full members, checked Nov 27): Missouri Valley,
  Horizon, SoCon, America East, MEAC, CAA, Big Sky. Members missing from our data are named in the comment
  above them, and those titles say "n of the N". They run Dec 8-9.
- **A partial group with no list on screen puts its title in the hook's sub-line** ("5 of the 8 MEAC
  schools"), so a 5-school countdown never reads as the whole conference (`lab._video_spec`).
- **Respell acronyms in the ElevenLabs prompt only, never in the script**: "Mee-ack" (MEAC), "So-Con",
  "C-A-A". `cdvoice.py cut-hooks` saves each cut under the script's own line, in order, so the screen still
  says MEAC. Four hooks per take cut cleanly (8 hooks in two takes, 749 characters).
- **Fresh groups left after Dec 9:** the Big West (all 12 in our data; it shares 4 campuses with the UC
  videos of Nov 13 and 21) and the Summit League (all 8), both added Nov 27 with their 2026-27 members;
  South Carolina (4 schools; College of Charleston is #1 in the CAA on Dec 9, so Dec 11 or later), Chicago
  (8; DePaul is #1, as in Illinois on Dec 4, so Dec 11 or later) and New York (26 universities: only the
  bottom 12 fit, and it shares schools with SUNY Dec 5b, CUNY Dec 4b and New York City Dec 7). Every other
  grouping in `lab.all_groups()` has run (the Sun Belt ran Dec 2b). Weak options: SWAC (7 of 12 in our data),
  ASUN (4 of 8), Patriot League (4 of 10). Check the Southland, OVC, Big South, UAC and MAAC next.
- **A caption names a shared place as shared:** "Northern Illinois is tied for 2nd" (`lab.posts_for`).
  Three captions already written were fixed by hand (Nov 30 Great Lakes, Dec 6 A-10, Dec 8 Horizon).
- **`crawl.py record` keys video lengths by id and date.** Keyed by id alone, each re-used id (pa-countdown on
  Nov 22 and Dec 7) overwrote the earlier video's length; re-running it restored 12 lost lengths.

## Lessons from the Nov 28 run

- **Six more groups are in `NEW_GROUPS`** (2026-27 members, checked Nov 28; the comment above them names who is
  missing from our data): OVC (all 9), UT System (all 9, Stephen F. Austin included), Mountain West (8 of 10),
  Southland (11 of 12), SWAC (7 of 12) and PASSHE (9 of 10). With the Big West and Summit League they filled Dec 9,
  9b and 10.
- **A direction letter with only a suffix is a street name:** "N St" is North Street. Said as "Busiest food street:
  Street." it broke a line; `lab.street_label` now shows "North St" and the voice says "North Street".
- **New pronunciations** (`tts.SAY_AS`, local voice): SWAC "Swack", FAMU "Fam-you", UTEP "You-tep", PASSHE
  "Pass-ee". Acronyms of 2-5 capitals are otherwise spelled out (OVC, UTRGV, UNLV), which is right for those.
- **Finishing a partly filled main day:** script the pinned groups into a scratch folder with `lab.py script <date>
  --out ../batches/_fill-<date>`, keep the pinned videos, append them to `batches/<date>/videos.json` and
  `posts.json` at the open slot times, and drop the lab's own picks from `experiments.json`. Then build only the new
  videos (`make_day.py build <date> <sounds> <rankmaps> <video id>`), so the videos already rendered keep their clips
  and renders. Slot times can move a minute or two so the b batch fits: two b posts need main-slot gaps of 180+
  minutes (Dec 9's third slot moved from 18:18 to 18:20).
- **Fresh groups left for Dec 10b-11b:** Chicago and South Carolina (Dec 11 or later; College of Charleston tops
  the CAA on Dec 9, so South Carolina is better on Dec 12+), then Nashville (Dec 12+: Vanderbilt topped Tennessee on
  Dec 6), the University of Louisiana System (Dec 13+: it shares 5 schools with the Southland on Dec 10) and New York
  (shares schools with SUNY, CUNY and New York City). Los Angeles is out: our data files CSUN under Northridge, so a
  "Los Angeles colleges" list would leave out a school that is in the city. Still to check before adding: Florida's
  State University System (12), the Texas A&M System (12), and repeating a ranking that ran 14+ days earlier (the
  lab allows it, but repeats did far worse).

## Lessons from the Dec 1 run

- **Four more team-name groups** (`NEW_GROUPS`, checked Dec 1): Bears (9), Owls (7), Cardinals (6) and Lions (7). None
  shares a school with the land-grant list or with each other, so Dec 12 runs land-grant, Bears, Owls and Cardinals,
  and Dec 12b runs Lions. Too thin in our data: Pirates (2), Hornets (3), Broncos (4), Mavericks (4), Jaguars (4),
  Bearcats (3), Titans (3), Falcons (3), the Patriot League (4 of 10), Nashville (4 four-year schools; city lists
  need 5) and South Carolina (4). Cougars, Rams, Bobcats and Aggies each include a land-grant school (WSU, Colorado
  State and URI, Montana State, Texas A&M), so they never run on a land-grant day.
- **Dec 12b's second video repeats Cal State** (last run Nov 25, 17 days earlier, so the 14-day rule allows it):
  no other new list with 5+ schools fitted that day without sharing a school. Next fresh lists: Panthers and the UL
  System (Dec 13+, never with the Lions: Southeastern Louisiana), then Florida's SUS (Dec 14+) and more team names.
- **A hint outside the shown rows went unanswered.** The land-grant hook says "it's not MIT", but MIT (tied for 10th)
  is neither in the bottom-12 list nor in the top five. `lab.narrate` now says "And MIT? Only tied for tenth." when the
  teased school is not on screen. Five earlier scripts had the same gap (Nov 20 and Dec 1 Texas, Nov 25 Jesuit,
  Dec 5 "20 famous schools" (Harvard), Dec 7 California (Stanford)); Dec 5 and Dec 7 are rendered but not yet in
  Buffer, and re-voicing them needs a rebuild and re-render, so they went out as built unless a later run redoes them.
- **A build running while you repick another batch can take the clip you just repicked.** Dec 12b's build gave Lions
  the clip Owls had just been repicked to (7683453). After every repick, compare the clip ids of all of the day's
  batches before rendering.
- **Recognizable places are repicked:** the first Owls clip had a large bronze sculpture before a stone campus
  building (Columbia's look) in a video with no Columbia in it.
- **Buffer is still the bottleneck:** on Dec 1 at 1:25 pm ET the top-up added only one post (Dec 2b Pac-12) before
  the 10-post limit refused the next. Stock now runs to Dec 12b; the queue reaches only into Dec 2b.

## Lessons from the Dec 5 run

- **Run `make_day.py topup` early in every run, before anything else.** Nothing was scheduled after Dec 4b went out,
  so Dec 5's 12:19 pm Massachusetts countdown missed its slot (the run started at 1:23 pm ET). It moved to Dec 14b
  (batch files, its `lab/videos.jsonl` row and its hook take re-dated; its maps and rendered video copied to the new
  batch), so it still posts. The other 26 posts of Dec 5-6 went in and read back OK.
- **YouTube takes only 3 posts a day through Buffer** ("You have already scheduled the maximum number of posts YouTube
  allows in a day (3)"), so each day's first three videos go to YouTube and all six to TikTok and Instagram. TikTok
  and Instagram are each capped at 10 queued posts.
- **`topup` used to stop at any refusal**, so YouTube's cap (and a post whose time had passed, which `publish` tried
  anyway) read as a full queue and each run got one batch further. Now `publish` skips posts whose time has passed,
  a video counts as scheduled once TikTok or Instagram has it (one only YouTube took is retried on the others), and
  only "Scheduled posts limit reached" stops the run.
- **Run `make_day.py stats` once a run and save its output** (`> file`), then read the file. A second run to see the
  top of the list hit Buffer's 15-minute rate limit after the top-ups. Stats had not been pulled since Dec 1.
- **ElevenLabs is out of characters until Dec 15** (64 left of 10,000; it resets Dec 15 at 2:10 am ET), so Dec 14's
  four videos and Dec 14b's Golden Eagles were built with the local voice for the hook too (the Massachusetts video
  keeps the hook it recorded on Nov 30).
- **Five new groups** (`NEW_GROUPS`, checked Dec 5): the UL System (8 of 9; UL Monroe is not in our data), 9 Texas A&M
  System universities (never "all": Texarkana, Central Texas and Victoria are missing), Cougars (9), Bobcats (5) and
  Golden Eagles (5). They share no school with each other or with the Massachusetts list, so all six ran on Dec 14.
  Too thin on Dec 5: Bison, Pioneers, Mustangs, Mountaineers and Hawks (3 each), Bulls (2), Knights (1); New Orleans
  (2) and San Antonio (3) as cities. Still open: Florida's State University System (10 of 12 in our data; the Florida
  list ran Nov 30b) and lists tied to the College Football Playoff field once it is set.
- **A tie for last with no list on screen is said as a tie**: "Tied for dead last: Oral Roberts, with 14." then "Also
  tied for last: Cal State LA. 14." (`lab.narrate`; it said "Dead last" then "Also number 4"). No built video had it.
- **Check every day's six times for 90-minute gaps**, not just the new day: Dec 13's 7:51 pm post sat 88 minutes from
  its neighbours (main posts moved to 6:21 and 9:21 pm). Dec 14 runs 12:23, 3:18, 4:48, 6:20, 7:51 and 9:22 pm.
- **Check every video's length after the build** (frames / 30, printed by `build`): five schools with no list and no
  end card ran 27.9 s (Bobcats). Fix it with real content, never slower pacing: Bobcats got a sixth school (St. Thomas
  University in Miami Gardens, whose teams are the Bobcats; shown as "St. Thomas (Florida)" because "St. Thomas" is
  already the Minnesota school) and ran 33.6 s. Dec 7's Idaho video (4 schools, scripted Nov 26) was 27.9 s too: it
  now uses today's wording ("Dead last: Boise State, with 15.") and ends with "Find your campus on Savor Scout dot
  net." after the state question, 30.5 s, with its recorded hook and its end clip pinned (`"clip"` in the spec).
  A fifth Idaho school would have meant dropping "big" from the hook, which would then read as every Idaho school.
- **Look at clips full size, not only on the QA sheet**: an Apple logo on a laptop lid and a branded drink bottle were
  too small to see there (`ffmpeg -ss 1.5 -i <scene>.mp4 -frames:v 1 frame.png`). Three of six first picks went back.
- **`reel.py repick` now checks every batch's clips and rejects** (`other_batches_clips`): it used to read only its
  own batch's list from build time, so two repicks a minute apart gave Golden Eagles (14b) and Texas A&M (14) the same
  clip, and Texas A&M then got the pizza clip just rejected in 14b. A reused end scene now records its new clip too.
- **"School trip" titles are children**: "school-trip-in-park" was schoolgirls in uniform. `clips.CHILDREN` now also
  catches school or field trips and school uniforms.

## Lessons from the Dec 6 run

- **Pull stats before the top-up, or 15+ minutes after it.** `stats` ran right after a top-up and two verifies and hit
  Buffer's 15-minute limit (150 requests): no new numbers, and stats runs at most once a day, so the lab still has
  nothing for the Dec 1-6 posts.
- **A dropped lab pick can stay in `experiments.json`.** A `big-east-short` row dated Dec 13 matched no video in any
  batch (left from the Dec 4 scripting of Dec 13). It would have kept the Big East out for 14 days and been scored as
  a post that never went out; it was removed. `lab.py script --out <scratch>` does not write `experiments.json`, so
  after finishing a day, compare that day's rows with the videos in both its batches.
- **Hints and captions in a list about one state:** `tease_name` knew the place only for state lists, so "10 of
  Florida's 12 public universities" hinted "it's not Florida". It now takes a state named in the hook's question as
  the place ("the University of Florida"; the built video says "UF" on the hint, the #2 card and the caption), and a
  caption with no tease names the #2 school the same way.
- **Six new groups** (`NEW_GROUPS`, Dec 6), no school shared within the day: the 12 College Football Playoff schools
  (field set Dec 6, first round Dec 18-19; ESPN, NBC Sports and CBS Sports agree), the old Big Eight (1960-96), 6 big
  Dallas-Fort Worth universities, 8 of the 13 Universities of Wisconsin (the UW System's name since 2023), 10 of
  Florida's 12 public universities and 6 of the 7 schools that founded the Big East in 1979 (Providence is not in our
  data). Every city with 5+ four-year schools in our data has run, the WCC ran Dec 4b, and team names wait for their
  first numbers (they post from Dec 10b). Too thin: Vikings (4), NESCAC (1), SIAC (2), CIAA (4); Penn State's branch
  campuses are not in our data. The UNC System's top five are Dec 1b's North Carolina top five, and Florida's and
  Wisconsin's systems share four of five with the Nov 30b and Nov 24 state lists, so few fresh lists are left: New York
  (its top five are Dec 7's New York City five), more team names once their numbers are in, or a repeat of a top
  grouping 14+ days on.
- **Spoken streets and names:** St. John's "Union Tpke" was in a say line; `STREET_SAY` now expands Tpke to Turnpike,
  and `tts.SAY_AS` says Eau Claire as "Oh Claire".
- **ElevenLabs had 64 characters left** (resets Dec 15, 2:10 am ET), so Dec 15 and 15b use the local voice for the hooks.
- **The weekly crawls did not run:** the YouTube Data API key is refused as invalid (400), and Apify has $0 to spend
  this month.
- **Dec 15 runs 12:17, 3:20, 4:51, 6:23, 7:53 and 9:23 pm**: the 9:21 pm main post moved to 9:23 so the 7:53 pm b post
  sits 90 minutes from both neighbours.
- **Three of six first picks went back, each for a brand seen only at full size**: Wisconsin (an Apple logo on a
  MacBook lid), Florida (a Nike swoosh on white sneakers) and the Big East founders (a red-label water bottle in the
  foreground). The first Florida repick came from the same Zen Chung shoot as the rejected Wisconsin clip, with the
  same MacBook, so the second was chosen by eye: list unused candidates with `clips.search(query)` (skip ids in every
  batch's `used-clips.json` and `rejected-clips.json`, and anything with face masks), look at their `image`
  thumbnails, then `reel.py repick <videos.json> <video id> '{"1": <pexels id>}'`, which pins the clip in the script.

## Lessons from the Dec 7 run

- **Every group in `NEW_GROUPS` had run by Dec 15b**, and repeats did far worse, so six historical line-ups went in
  (checked Dec 7; no school is in two of them): the old Pac-10 (1978-2011, all 10), the 7 schools that founded the Big
  Ten in 1896, the ACC's 7 charter members (May 1953; Virginia joined that December), 12 of the SEC's 13 founders
  (1932; Sewanee is not in our data), the old Southwest Conference's 8 members when it ended in 1996, and 7 of the
  Mountain West's 8 founders (1999; Air Force is not in our data). Dec 16 runs the first four, Dec 16b the last two.
  Still unused: the Big South, ASUN and NEC (check 2026-27 members first), the original Big 12 of 1996 (8 of its 12 are
  the old Big Eight of Dec 15, so not before Dec 29), and team names once their first numbers are in.
- **Buffer at 1:25 pm ET:** the top-up added Dec 7b's Pennsylvania, Dec 8's four and Dec 8b's MEAC (TikTok and
  Instagram; YouTube took three of Dec 8's) before the 10-post queue filled. Dec 8b's St. Louis waits for the next
  top-up; it posts at 1:49 pm Dec 8 (this said 7:5x pm; the Dec 8 top-up caught it 24 minutes before). All 17 posts read back OK.
- **`stats` said "rate limit" on every run** whenever a post kept old numbers, which is always (posts past 10 days are
  never asked again, and at most 25 are asked). It now says that only after a real 429.
- **ElevenLabs still has 64 characters** (resets Dec 15, 2:10 am ET), so Dec 16 and 16b use the local voice for the hooks.
- **Dec 16 runs 12:22, 3:20, 4:51, 6:23, 7:53 and 9:23 pm**: the 9:22 pm main post moved to 9:23 so the 7:53 pm b post
  sits 90 minutes from both neighbours (12:22 to 3:20 is 178 minutes, too short for a b post).
- **Abbreviated directions on a card:** Vanderbilt's busiest street showed as "W End Ave"; it reads "West End Ave" now.
  An address prefix is fine and has run on dozens of cards ("N Broad St", "E University Blvd"); spell the direction out
  only where it is part of the street's name, as in West End Avenue, where the letter reads like a typo.
- **A brand printed on packaging counts too:** the first Big Ten 1896 clip (40304280, a snack tray) had a large printed
  mark on the tray's paper liner, plain only at full size; it went to a Margherita cheese pull (29543382) picked by eye
  from a contact sheet of unused candidates. Look at full-size frames for liners, cups, napkins and bags, not just signs.
- **Dec 16b's tracks are pinned before the build:** Dec 16 plays disco-102, 120, 123 and 126, so Southwest Conference
  gets disco-129 and the Mountain West disco-132 (the two least recently used upbeat tracks).
- **Both of Dec 16b's first clips went back.** The Southwest Conference got "burger and fries with a sparkler"
  (4676745): an American flag pick and a sparkler, a Fourth of July look in December. `clips.UNSUITABLE` now refuses
  titles with flags, banners, sparklers or the Fourth of July. The Mountain West got 6420982, the same picnic shoot as
  Dec 16's Pac-10 clip (6421455: same creator, near id, same spread) with an ancient amphitheatre behind it. The build
  only refuses the same id, so check the day's clips for the same shoot too (same creator, ids a few hundred apart).
  They went to a taco with lime at a bar (18007710) and raclette on a burger (19121680).

## Lessons from the Dec 8 run

- **`stats` was asking about the wrong posts.** It went newest first, and the newest posts are the ones still waiting
  in Buffer's queue: about half of each run's 25 requests went to posts with no numbers, so 68 sent posts (most of Dec
  1-6) were never read and the lab learned nothing from that week. Rows read about an hour after going out (Nov 18
  three-places-michigan, Dec 1 Texas, Dec 7 New Jersey, Dec 8 Missouri Valley: 0 views) were kept for days and
  learned from as if days old, because the lab aged every row from the file's `pulled` time. Now each row records
  when it was read (`asked`, backfilled for every TikTok row from `lab/snapshots.jsonl`: the first snapshot holding
  its number), the lab ages a row from that read and skips reads under a day old, `snapshot` records only rows read
  in that pull, and a run asks (TikTok first): posts out 12+ hours never read, then one last read of each TikTok past
  its 10 days whose reads all came before then, then the stalest of the rest. Posts Buffer no longer has, or that
  never went out, go in `unsent` and are not asked again. The Dec 9 pull reads 25 of the Dec 1-6 TikToks; until then
  the report learns from Nov 1-30 only (69 TikToks).
- **Dec 6's posts read at about a day old had 3-18 views** (UAA, Kentucky, Arkansas, A-10, Public Ivies), while Dec
  7's had 144-276 at the same age (Idaho, Connecticut, California, Pennsylvania, New York City). Check whether Dec 6
  caught up once its numbers are read again; if not, something held those five back.
- **Top up first, every run.** Dec 8b's St. Louis posts at 1:49 pm; the run started at 1:23 pm and the top-up
  scheduled it at 1:27 pm (the Dec 7 note said 7:5x pm). Dec 9b's UT posts at 4:50 pm Dec 9 and waits for that day's
  top-up; the queue is full through Dec 9b's OVC.
- **New groups for Dec 17** (`NEW_GROUPS`, checked Dec 8): the 9 colonial colleges (all chartered before 1776, all in
  our data; Yale 223 edges Columbia 214), every men's basketball champion since 2000 (13 schools; Michigan won on
  April 6, 2026; Louisville's vacated 2013 title is left out; Duke is 12th) and the NCHC's 10 hockey schools of
  2026-27 (St. Thomas joined July 1; Colorado College and St. Cloud State are not in our data, so "8 of the 10").
  Too thin: the Big South (4 of 9 in our data), the NEC (4 of 9; Saint Francis left for Division III) and the ASUN
  (5 of 8: on July 1 Austin Peay, Central Arkansas, Eastern Kentucky, North Alabama and West Georgia moved to the
  UAC and West Florida joined), as are the Seven Sisters (0), senior military colleges (3) and Little Ivies (1).
- **The Nov 21 groups count as run on Nov 23-25** (their hand-off batches, though the posting history on the media
  branch never shows them), so HBCUs, Jesuit and tech schools went on Dec 17 as repeats 3+ weeks on, beside the three
  new groups. Still unused: the Big East (10 of 11; its top five share three schools with Dec 15b's Big East founders,
  so Dec 19+), state flagships (UC Berkeley and Michigan, its top two, were #1 on Dec 12 and 16; Dec 19+), the AAU's
  14 founders of 1900 (UC Berkeley #1; shares five with the colonial colleges), Hockey East (10 of 11; shares UConn
  with the champions and Boston College with Jesuit), ECAC Hockey (8 of 12; Yale #1, like the colonial colleges),
  College Football Playoff champions (Michigan #1) and the team names once their first numbers are in (Dec 13+).
  Set aside as awkward on screen: "directional" schools (North Texas, Western Michigan) and "University of [City]".
- **ElevenLabs still has 64 characters** (resets Dec 15, 2:10 am ET), so Dec 17 and 17b use the local voice for the
  hooks.
- **Dec 17 runs 12:17, 1:49, 3:21, 6:17, 7:49 and 9:21 pm** (b posts at 1:49 and 7:49 pm, 90+ minutes from every
  main post; 3:21 to 6:17 is 176 minutes, too short for a b post).

## Lessons from the Dec 9 run

- **Never re-script a day with `--force`.** `past_videos()` reads every batch folder, including the one being
  rewritten, so the day's own groups count as "used recently": re-scripting Dec 18 skipped all four pins and picked UC,
  a part 2, the Big East and the Great Lakes. To re-script, delete the day's `videos.json` and `posts.json` and run
  `script` again (a b batch: delete, `--out` again, trim to its two videos, reset `batch` and the times). Then check
  `experiments.json`: the bad run had added two rows for Dec 18 (removed by hand).
- **Two new groups** (`NEW_GROUPS`, checked Dec 9): every NCAA women's basketball champion since 2000 (10 schools; UCLA
  won on April 5, 2026; no tournament in 2020) and Hockey East (10 of its 11 schools; Providence is not in our data).
  They share UConn, so they never run on one day. No other new list with 5+ schools fitted Dec 18 without sharing a
  school or a recent #1, so the rest of Dec 18 are repeats 14+ days on: Colorado (last Dec 2), DC (Nov 22) and Alabama
  (Nov 25), and for Dec 18b Ohio and Georgia (Nov 24). Left for Dec 19: Hockey East and the mid-Atlantic (the lab's
  top repeat, "retry"; it shares Maryland with the champions, so not on Dec 18).
- **Clearer names on screen** (`EXTRA_NAMES`): "American University" (was "American"), "University of Denver" (was
  "Denver", beside MSU Denver), "George Washington" (was "GW"), "University of North Georgia" and "University of West
  Georgia" (they read as regions). DC's city group now says "Washington, D.C." and "another D.C. college": our data
  files those schools under the city "Washington", which read as the state.
- **The 1:23 pm top-up scheduled Dec 9b, Dec 10 and Dec 10b's capitals**, then TikTok and Instagram were at 10 of 10.
  A second top-up at about 2:10 pm, after the 1:50 pm post went out, scheduled Dec 10b's wildcats (7:49 pm Dec 10) and Dec
  11's first three YouTube posts (publishing Dec 11 hosted its media); Dec 11's TikTok and Instagram posts wait for the
  Dec 10 top-up. YouTube refused past 3 a day, as expected. All new posts read back OK.
- **The Dec 9 stats pull** (25 requests) brought the report to 94 TikToks (Nov 1 to Dec 6). Last 7 days: 25 videos,
  median 40 views, 2 of 25 at 1,000+.
- **ElevenLabs still has 64 characters** (resets Dec 15, 2:10 am ET), so Dec 18 and 18b use the local voice for the
  hooks. The weekly crawls were skipped again (YouTube key refused as invalid; Apify at $0).
- **Dec 18 runs 12:21, 1:51, 3:22, 6:17, 7:50 and 9:23 pm** (b posts at 1:51 and 7:50 pm, 90+ minutes from every
  main post).

## Lessons from the Dec 10 run

- **Dec 19 (a Saturday)** runs UC (#1 UC Berkeley 277), the Great Plains (#1 Iowa 132; experiment), Hockey East (new;
  #1 Northeastern 133) and Indiana (#1 IU Bloomington 138). Dec 19b runs the Pacific Northwest (#1 Portland State 119;
  experiment) and Virginia (#1 VCU 130), both last run 18+ days before. No school is in two of them. Waiting: the
  mid-Atlantic (it opens with George Washington at 280, the same #1 and number as Dec 18's DC video) and the Big East
  (#1 DePaul 488; it shares UConn with Hockey East, so Dec 20 at the earliest). Skipped: the SEC (Vanderbilt again, a
  near copy of Dec 16's SEC founders), Florida (Dec 15b's Florida system), New York (#1 Touro, Dec 7's NYC top five)
  and the Penn State and IU campus lists (156 or 138 at the main campus, under 30 everywhere else).
- **`script --out` writes no `experiments.json` row**, so the Pacific Northwest's (a b-batch experiment) was added by
  hand with the lab's prediction (2,038 views).
- **A school named like its state reads as the state in that state's list:** Indiana's #1 card said "Indiana" in a
  ranking of Indiana universities. `card_name` now puts the hint's name on the card and in the voiceover ("IU
  Bloomington"), and `ACRONYMS` gained IU Bloomington, UMD, UMich, UMN Twin Cities, OU, UW Seattle and UW-Madison.
  Dec 19 was scripted before the change, so its Indiana card and say line were patched by hand.
- **A bare number is not a street:** Rexburg's grid addresses ("W 2nd S" and "S 2nd W", two streets) lose their
  directions in the data and merged into "2nd" as BYU-Idaho's busiest food street. A card whose street is only an
  ordinal now says "Within half a mile of campus".
- **UC has 10 campuses, but UCSF has no undergraduates:** the UC list says "All 9 undergraduate UC campuses" (the lab's
  title now counts the members; Dec 19's was patched by hand).
- **Three of six first clips went back, each plain only at full size:** UC's teppanyaki chef wore a face mask
  (29561895; its Pexels title doesn't say so, so `UNSUITABLE` let it through), the Great Plains' spread of dishes had a
  branded water bottle (41313066), and Hockey East's street cook stood before a fridge with a Panasonic logo and a
  promo poster (40383693). Picked by eye from a contact sheet of unused candidates: a wok flambé (34129124), a pancake
  stack at an outdoor café (40047446) and a cheeseburger with a sauce pour (19106944). An end scene with `"reuse": 1`
  replays scene 1's clip by design; that is not a repeat to repick.
- **Tracks:** Dec 19 plays disco-105, 108, 111 and 114; Dec 19b is pinned to disco-117 (Pacific Northwest) and
  disco-135 (Virginia), last played Dec 17b.
- **Buffer at 1:25 pm ET:** the top-up scheduled Dec 11's four (TikTok and Instagram; YouTube already held three) and
  Dec 11b's Eagles (4:48 pm Dec 11) before TikTok and Instagram were full. `topup` then said "NOT SCHEDULED:
  eagles-countdown huskies-countdown": it names a video if any channel refused it, and Eagles was refused only by
  YouTube (3 a day). Dec 11b's Huskies (7:48 pm Dec 11) waits for a second top-up after the 3:17 pm post.
- **The Dec 10 stats pull** (25 requests) brought the report to 102 TikToks (Nov 1 to Dec 9). Last 7 days: median 35
  views, 3 of 27 at 1,000+. Philadelphia was promoted and the public Ivies dropped.
- **ElevenLabs still has 64 characters** (resets Dec 15, 2:10 am ET), so Dec 19 and 19b use the local voice for the
  hooks.
- **Dec 19 runs 12:18, 1:49, 3:19, 6:19, 7:51 and 9:23 pm** (b posts at 1:49 and 7:51 pm, 90+ minutes from every
  main post).
- **Next:** the Big East on Dec 20; the mid-Atlantic once its #1 is not a fresh repeat; and the schools of recent
  Heisman winners after the Dec 12 ceremony (check the winner first).

## Lessons from the Dec 12 run

- **The Dec 11 run never ran, and Dec 12's started late:** the session sat idle while both scheduled runs queued.
  Two posts missed their slots without ever reaching Buffer (land-grant, Dec 12 at 12:22 pm, and Huskies, Dec 11b);
  `topup` reports these as "never scheduled and its time has passed". They were moved to the next day with free
  slots, Dec 20b (4:48 and 7:51 pm), rather than squeezed into a day already full. Dec 12's run then built two days
  (Dec 20 + 20b and Dec 21 + 21b), so the batches run through Dec 21 again.
- **YouTube took 2 posts a day on Dec 12, 13 and 14**, not 3 (Buffer: "the maximum number of posts YouTube allows
  in a day (2)"). `topup` already treats a YouTube refusal as "not a full queue" and goes on; TikTok and Instagram
  still get all six. YouTube gets each day's first two posts, so it never has a free day for a missed one.
- **Buffer at the end of the Dec 12 run (23:50Z):** a worker restart cost the 20:18Z top-up, so one ran at 23:50Z.
  MAAC (Dec 13b, 7:51 pm) went on TikTok and Instagram; UL and Bobcats (Dec 14) on all three; `verify` read all 10
  back with no problems. Texas A&M and Cougars (Dec 14) were refused for a full 10-post queue; the next `topup`
  adds them (it finishes a part-scheduled day with `add_posts`), and the Dec 13 run's top-up comes after the
  12:23 pm post frees a slot.
- **Dec 20 (a Sunday)** runs Houston (12:20), Hawks (3:16, #1 Hunter 388), Devils and Demons (6:19, #1 DePaul 488)
  and the mythical-creature names (9:23, Dragons, Phoenix and Thunderbirds, #1 Drexel 135), with Dec 20b's
  land-grant and Huskies. Tracks disco-123, 126, 129 and 132; 20b keeps 120 and 117. Keiser is left out of the Hawks:
  its Seahawks play at its West Palm Beach campus and our data has only its Fort Lauderdale address.
- **Dec 21 is all new groups:** the WAC's six 1962 founders (12:23, #1 Arizona 84, hint "it's not Utah"), the six
  senior military colleges (3:20, #1 Virginia Tech 64, hint "it's not Texas A&M"), the Centennial Conference (6:21,
  10 of 11, #1 Johns Hopkins 76) and all 11 NESCAC schools (9:22, #1 Amherst 46). Dec 21b: the Big Sky's six 1963
  founders (4:50, #1 Gonzaga 38) and all 11 Liberty League schools (7:51, #1 Union 23). Tracks disco-102, 105, 108
  and 111; 21b disco-114 and 135. Each b post sits 90+ minutes from every main post.
- **A list row is on screen too:** Norwich (1 place, the senior military list) and Wyoming (14, the WAC list) count as
  shown that day, so no other video on Dec 21 or 21b may name them. Big East football's 1991 line-up shares
  Virginia Tech with the senior military colleges, so it waits for Dec 22.
- **Small colleges now have names and map points:** the NESCAC, Liberty League, Centennial and senior military lists
  need schools that are only in `campuses-third.json` (708 small colleges). `lab.py` reads it as `CAMP3`, used
  through `camp(slug)` for names and map points only. Loading it into `CAMP` changed the day's candidates (Caltech
  joined the guess rounds), so it stays separate; the candidate list was the same before and after.
- **Write the say text for the ear:** Utah's busiest street shows as "S 1300 E" on screen, and its say line spells
  it out as "Busiest food street: 1300 East"; the NESCAC list says "Trinity, 13" while the screen keeps
  "Trinity (Conn.)".
- **A clip can be shorter than Pexels says:** the 21b build stopped on Pexels 4828264 (4.6 s; the scene needs 5.9 s),
  which the search listed as long enough. Adding it to the batch's `used-clips.json` and `rejected-clips.json` and
  building again picked another.
- **A printed liner is a logo:** the WAC list's first clip (40304286, a tray of fried snacks) sat on a paper liner
  with a printed mark, seen only at full size. Repicked by eye to eggplants in a bowl (37489515). The senior military
  clip from the same shoot (40304285) never shows the liner, so it stays.
- **ElevenLabs still has 64 characters** until the Dec 15 reset, so Dec 20, 21 and 21b use the local voice.
- **Waiting:** Big East football 1991 (Dec 22), ECAC Hockey (Yale #1, which topped Dec 17: after Dec 31), the
  basketball blue bloods (Indiana #1, a recent #1) and the schools of recent Heisman winners (check the Dec 12
  winner first).

## STOP: no skits (owner, Dec 16)

"Don't post the skit ... don't do the skit, it's too much resource allocation." No skits of any kind are built or
scheduled. All scheduled skit posts were deleted from Buffer on Dec 16, and the skit days (Dec 16b-25b) were moved to
`social/batches/_parked/*-skits`. Instead, try the other short-video forms the owner asks for, as experiments.

## Lessons from Dec 13 (skits come back; the pipeline reads the numbers)

- **What the numbers say** (`perf.py report`, Buffer pull of Dec 12, TikTok posts 3+ days old). By kind:
  rankings (the early `*-walkable` videos) median 2,144 views over 25 posts, watch 8.6 s; countdowns median 203
  over 70, watch 8.4 s; the Nov 16-19 skits 0-320 views, watch 1.9-5.9 s. By week, the median fell from about
  3,000 (rankings, week of Nov 2) and 1,200 (countdowns, week of Nov 9) to 81 (week of Nov 30) and 15 (week of
  Dec 7). Six near-identical countdowns a day are not holding reach, so a different format is worth the slots.
- **Why the Nov skits flopped:** viewers left in the first 2 seconds (watch 1.9-5.9 s). The mascot format answers
  that: a cold-open line of 7 words or fewer, a big hook on screen from the first frame (`Skit.tsx` TitleChip,
  68 px), 12-28 seconds, and the school's own hashtag first in the caption (`#nyu`).
- **Skits start on Dec 15, not Dec 22.** The b batches of Dec 15-21 were built but never scheduled, so they
  became skits (two a day, at the same b times), giving the numbers a week sooner. Their 14 countdowns are parked
  in `batches/_parked/` and `out/batches/_parked/` (renders kept). The lab doesn't read `_parked`, so those groups
  can be planned again; nothing in them ever posted.
- **The 14 skits** (7 mascot, 2 hotline, 2 read, a reveal, a rescue, a premise), each at a big school no other
  video names that day: Dec 15b NYU (1,462 places) and Ohio State; 16b Columbia and Yale; 17b UC Berkeley and
  George Washington; 18b Michigan and Rutgers; 19b Northwestern and Harvard; 20b Indiana and Pitt; 21b Penn
  State and Northeastern.
- **A skit renders in about 3.5 minutes** (local voice, map, Remotion). Run renders one at a time, with stdin
  closed in a loop (`< /dev/null`): the renderer reads stdin and ate the rest of a `while read` loop's list.
- **`show.py batch --times auto`** puts a day's b posts in the middle of its widest gaps between main posts
  (90+ minutes from each), the first gap and the last. It matched the hand-picked b times on 6 of 7 days.
- **Voices went fully local** (the owner, later on Dec 13; "Voices (from Dec 13)" above). The Dec 15-21 skits
  were built just before, with the local voice at the old speeds and without POLISH; they stay as built. Videos
  built from Dec 22 on get the new voice. A test rebuild of the NYU mascot skit came out 0.4 s shorter, at the
  same -14 LUFS, with mouths moving as before.
- **Voice choices are measured, not heard.** This session can't listen, so voices were compared on numbers: words
  a minute, pitch movement in semitones (a YIN pitch track with octave jumps removed), loudness and crest. Kokoro's
  own quality grades (af_heart A, af_bella A-, most others C) ruled out the lively but rough voices (af_kore,
  af_sky), and a blend kept most of af_heart's clarity. If the owner hears a problem, `tts.VOICE` and `tts.SPEED`
  change the countdown voice in one place.

## Lessons from the Dec 13 run (Dec 22: the first videos in the new voice)

- **The numbers** (`perf.py report`, Buffer pull of Dec 13 at 18:24Z, TikTok posts 3+ days old): rankings
  median 2,144 views over 25 posts (watch 8.6 s); countdowns median 293 over 71 (watch 8.7 s), and 169 over the
  60 of the last 14 days, best wa-countdown 2,444. YouTube countdowns median 36 (5 posts), Instagram 119.5 (12).
  No skit has numbers yet (the first posts on Dec 15b), so `perf.py mix` kept 4 countdowns and 2 skits.
  `lab.py score` dropped 20-part2 (467 views).
- **Dec 22 is four line-ups never posted:** the old Southwest Conference (#1 UT Austin 115), Big East
  football's first season, 1991 (#1 Rutgers 182), the original Mountain West (#1 UNLV 85) and a short of
  Florida's public universities (#1 Florida State 50, 2 ahead of Florida). No school is in two of them, every
  number matched `scripts/data/food-scene.json`, and all four QA sheets were clean (no repicks).
- **"The last 8 schools of the old Southwest Conference."** Arkansas was a member until 1991, so "the 8
  schools" was wrong for anyone who remembers it. The title is fixed in the group in lab.py.
- **`lab.py script --force` re-planned against its own batch.** It read the day's own videos as "used 0
  days ago", dropped every pin, scripted four other videos and left their entries in experiments.json. Fixed:
  the planner leaves out the batch it is planning, and a re-script replaces that batch's experiment entries. A
  forced re-script into a scratch folder (`--out`) now gives the same four videos.
- **The new voice, measured:** the three countdowns run 37-40 s at -14.2 to -14.3 LUFS, about a second
  shorter than the parked Dec 7 builds of the same Southwest Conference and Mountain West line-ups (38 and 39 s).
  The skits are 18.7 s (Scout, "we have food at home", UGA) and 21.4 s (June's confession, Illinois), at -14.1
  and -14.2 LUFS, and each took 1.5-2.5 minutes to build and render. The short has no voice (music only,
  -12.9 LUFS).
- **Dec 22b:** the seasonal Scout script (home for winter break) and the least-tried format, a confession,
  at two schools in no Dec 22 list and no skit since Dec 15. `--times auto` put them at 1:48 pm and 7:51 pm
  ET, about 90 minutes from the countdowns on each side.
- **Buffer:** the queue was full. Topup added 3 posts (Dec 14's tamus and cougars, Dec 14b's golden-eagles
  on TikTok and Instagram) and stopped at the 10-post limit; ma-countdown (Dec 14b) waits for the next
  topup. YouTube's refusal now names a cap of 2 scheduled posts a day, not 3.

## Lessons from the Dec 14 run (Dec 23: state lists come back)

- **The numbers** (Buffer pull of Dec 14 at 18:37Z, TikTok posts 3+ days old): rankings median 2,144 over 25
  posts (watch 8.6 s); countdowns median 293 over 77 (watch 8.6 s), and 187.5 over the 66 of the last 14 days,
  best philadelphia-pa-countdown 3,353. YouTube countdowns median 36 (5 posts), Instagram 119.5 (12). The lab's
  last 7 days: 27 videos, median 160, none at 1,000+. No skit in the Dec 13 formats is 3 days old yet (Dec 15b
  is the first), so `perf.py mix` kept 4 countdowns and 2 skits. `lab.py score` dropped 20-countdown (343) and
  chicago-il-countdown (1) and kept houston-tx-countdown (582) for a retry.
- **State and city lists are what still works.** Since Nov 28 the best were Philadelphia 3,353, Washington
  5,000+ 2,678, Indiana 1,591, Colorado 5,000+ 1,382, SUNY 1,135 and Florida 5,000+ 1,094; the conference lists
  were mostly 366 or less. Dec 23 is three state lists never posted in the 5,000+ form, each with a #1 that
  hasn't topped a list since Dec 9: Georgia (Georgia State 194), Ohio (Cincinnati 101, Ohio State 86) and
  Kentucky (Kentucky 69). The fourth is a second short top-3 cut: the Big East's 1979 founders (Georgetown 52,
  Syracuse 47, St. John's 43; Providence is not in our data). No school is in two lists, every number matched
  `scripts/data/food-scene.json`, and all four QA sheets were clean (no repicks).
- **Repeats keep doing worse, so 14 days is a floor, not a licence:** Pennsylvania 5,914 then 754, the famous
  21 11,337 then 467 then 343, Kentucky 351 then 24, New York City 463 then 399. Kentucky 5,000+ is the nearest
  thing to a repeat on Dec 23 (the same #1 as Dec 6's Kentucky list, which got 24). If it does as badly, count a
  5,000+ list whose #1 matches the state's 10,000+ list as a repeat. Still waiting: the Huskies and land-grant
  lists (their #1s topped Dec 19), New York 10,000+ (#1 Touro, the same as Dec 7's New York City list),
  Massachusetts 5,000+ (Dec 14b ran Massachusetts) and the Heisman list (winner not confirmed).
- **"Hint: it's not Ohio State University."** In a state's own list, `tease_name` gave the full name to any
  school whose short name *contains* the state, so the hint said "Ohio State University" while its card said
  "Ohio State". Fixed in lab.py: only a short name that *is* the state ("Kentucky", "Kansas") gets the full
  name, the same test `card_name` uses. Fixed by hand in the Dec 23 hint and caption.
- **The lab's picks are a guide, not the answer.** Its top predictions were all shorts of famous groups whose #1
  is NYU or UC Berkeley (repeats, or a #1 from Dec 16 and 19), and every candidate it scored, pinned or not, won
  0% of its draws. R² is still 0.43, so read its predictions against the per-list results above.
- **Build, measured:** the countdowns run 42-45 s at -14.0 to -14.1 LUFS and took about 3.5 minutes each to
  render. The short is 25.9 s (music only, -13.6 LUFS; Dec 22's was 24.3 s), not the lab's "15-20 seconds":
  its opening question and its end card each stay up 5+ seconds. If shorts do well, try trimming both. The
  skits are 19.1 s (Scout, "always listening", Penn, 125) and 17.2 s (Theo's week of rice, no campus), at -14.1
  and -14.3 LUFS, about 70-80 seconds each to build and render.
- **Dec 23b:** a mascot script and a series script, both never made: Scout "always listening" at Penn (in no
  Dec 23 list, no skit since Dec 15) and "he meal prepped" (no campus). `--times auto` put them at 1:52 pm and
  7:50 pm ET, about 90 minutes from the countdowns on each side.
- **Buffer:** topup added 6 videos (Dec 14b's ma-countdown, all four Dec 15 countdowns and Dec 15b's
  scout-notification-nyu) and stopped at the 10-post limit; hotline-cereal-ohio-state (Dec 15b) waits for the
  next topup. YouTube refused 4 for its cap of 2 a day (ma, uw, dfw and scout-notification-nyu), which is not a
  full queue. `verify` read back 16 posts with 0 problems. The topup message still said YouTube "takes 3 a
  day"; it now says 2.

## Lessons from the Dec 15 run (Dec 24: new place lists)

- **The numbers** (Buffer pull of Dec 15 at 18:34Z, TikTok posts 3+ days old): rankings median 2,144 over 25
  posts (best uc-walkable 22,067); countdowns median 307 over 81 (watch 8.6 s, best big-ten-countdown 11,986),
  and 237 over the 70 of the last 14 days (best philadelphia-pa-countdown 3,353). YouTube countdowns median 36
  (5 posts), Instagram 119.5 (12). The lab's last 7 days: 30 videos, median 187, none at 1,000+ (R² 0.41).
  `lab.py score` dropped tigers-countdown (4) and bulldogs-countdown (359). No skit in the Dec 13 formats has
  numbers yet (0 of the 6 needed), so `perf.py mix` kept 4 countdowns and 2 skits (a mascot and a reveal).
- **Nearly every state has run, so Dec 24 is new place lists.** Between Nov 21 and Dec 23 almost every state
  list ran once, and repeats did worse (Pennsylvania 5,914 then 754, Kentucky 351 then 24). Four lists in the
  shape that works (a place, schools of a size), none posted before, added to `NEW_GROUPS`: LA-area
  universities with 10,000+ students (USC 94, CSUN 79; USC last topped a list Dec 13), the 11 power-conference
  "State" schools (Penn State 156; last #1 Dec 7), upstate New York 10,000+ (Cornell 69, in no list before) and
  a Central Valley short (Chico State 88, never a #1). No school is in two lists, every number and street
  matched `scripts/data/food-scene.json`, and all four QA sheets were clean (no repicks). Passed over: the Bay
  Area (#1 UC Berkeley topped Dec 19), Jesuit (#1 Seattle U topped Dec 17; LMU is in the LA list), HBCUs (#1
  Howard topped Dec 17), South Florida (FIU was in Dec 22's Florida short) and the Ivy League by street
  (Cornell is in the upstate list). Still waiting: the Huskies, land-grant, New York 10,000+ and the Heisman
  list (winner not confirmed).
- **Read each hint against the days before.** The lab gave the State list "Hint: it's not Ohio State.", the
  same hint as Dec 23's Ohio list, so it says Michigan State (3rd, 84) and the caption leads "Michigan State is
  3rd". The LA hint repeats Dec 19's UCLA, five days apart; kept, since UCLA tied 4th at 14 is the surprise.
  `pick_tease` doesn't know what ran before, so check the hints of the last three days by hand.
- **Words a first-time viewer needs:** "Rochester" next to RIT reads as the city, so the card says "U of
  Rochester" and the voice "University of Rochester". The voice says ties plainly ("Long Beach State and Cal
  Poly Pomona, tied at 11"). "Pack a lunch." closed a dead-last line on every day from Dec 19 to 23, so the
  upstate list says "Hope you like the dining hall." The quote marks in 'State' stay on screen and are left
  out of the voice line.
- **Build, measured:** LA 39.9 s, State 39.3 s, upstate 35.7 s (loop end, no end card) and the Central Valley
  short 23.8 s (music only), at -13.7 to -14.3 LUFS; they took 154, 133, 97 and 80 s to render. RIT's subtitle
  wraps to a third line ("Lomb Memorial / Dr"); readable, so left as is.
- **Dec 24b:** two scripts never made: Scout's "2 a.m. fridge check" (mascot) at UT Austin (115) and "the line
  is 40 people long" (reveal) at UW-Madison (86). Neither school is in a Dec 24 list or a skit in 14 days. The
  seasonal scripts couldn't run: scout-year-in-food ran Dec 19 and scout-food-at-home Dec 22, and scout-new-pan
  starts Dec 28. The skits are 19.3 s and 16.3 s at -14.2 and -14.5 LUFS, 93 s and 54 s to build and render.
  `--times auto` put them at 1:51 pm and 4:51 pm ET, 90 minutes after the 12:21 and 3:21 pm countdowns.
- **Buffer: YouTube now takes 1 post a day.** Its refusals on Dec 15 named "(1)", down from 2 on Dec 14 and 3
  on Dec 4-5. Topup added 6 videos (Dec 15b's hotline-cereal-ohio-state, Dec 16's four countdowns and Dec 16b's
  scout-not-mad-columbia) and stopped at the 10-post limit; the-read-order-history-yale (Dec 16b) waits for the
  next topup. YouTube refused 5 of them (all but pac10-old-countdown), which is not a full queue. `verify` read
  back 15 posts with 0 problems. The topup message now names the cap Buffer gives instead of a fixed number.

## Lessons from the Dec 16 run (Dec 25: city lists with small colleges, and a Christmas list)

- **The numbers** (Buffer pull of Dec 16 at 18:35Z, TikTok posts 3+ days old): rankings median 2,144 over 25
  posts (best uc-walkable 22,067); countdowns median 276 over 87 (watch 7.7 s, best big-ten-countdown 11,986),
  and 162 over the 76 of the last 14 days (best philadelphia-pa-countdown 3,353). YouTube countdowns median 36
  (5 posts), Instagram 119.5 (12). The lab's last 7 days: 25 videos, median 154, none at 1,000+ (R² 0.41).
  `lab.py score` dropped four mascot lists: bears (111), owls (143), cardinals (0) and panthers (125), after
  tigers (4) and bulldogs (359) on Dec 15. **Add no more mascot-name lists.** No skit in the Dec 13 formats has
  3 days of numbers yet (0 of the 6 needed), so `perf.py mix` kept 4 countdowns and 2 skits (a mascot, a rescue).
- **Small colleges were in the food data all along.** `campuses-third.json` (CAMP3 in lab.py: 708 small colleges,
  kept out of CAMP on purpose) has their names and map points, and `food-scene.json` has their counts. A scan over
  CAMP alone said Pittsburgh had 3 schools; with `lab.camp()` it has 6 four-year schools inside the city. City
  lists can now be "every four-year school in <city>", which opens cities that looked too small.
- **Dec 25 is four groups never posted.** Only seven groups had never run, and each one's #1 topped a list in
  the last week or repeats an old #1, so four new ones went into `NEW_GROUPS`: Pittsburgh (#1 Point Park 239,
  Pitt 135, Carnegie Mellon last at 26; La Roche, in McCandless, left out), New Orleans (#1 Xavier of Louisiana
  38, Tulane 33), the 14 private universities of the Big Ten, SEC, ACC and Big 12 (#1 Northwestern 162, last a #1
  on Dec 10; Stanford tied 8th; the other half of Dec 24's "State" schools) and, for Christmas Day, the 8
  colleges with "Santa" in their name (#1 Santa Rosa Junior College 46; UC Santa Cruz 1). No school is in two
  lists, all 33 numbers and streets matched `food-scene.json`, and all four QA sheets were clean (no repicks).
  Passed over: Boston (a city list ran Nov 23, and #1 Suffolk topped Dec 13's Rams), the Southwest (#1 UNLV
  topped Dec 22), the Carolinas (#1 UNC topped Dec 16), the Virginias (#1 VCU, Dec 1's Virginia #1 again),
  Detroit (4 schools unless Ann Arbor and Ypsilanti count). **Unused city lists for later days:** Milwaukee (#1
  MSOE 156, Marquette 44), Worcester (#1 Clark 51, WPI 30), San Antonio (#1 Incarnate Word 34, UTSA 16), Saint
  Paul (#1 Macalester 30). Brooklyn (#1 St. Francis College 426) needs a check that the school is still open
  first. Still waiting: Huskies, land-grant, New York 10,000+, the Heisman list (winner not confirmed).
- **Names a first-time viewer would misread:** "Xavier" alone is the Cincinnati school and "Southern" alone reads
  as Baton Rouge, so `EXTRA_NAMES` now says "Xavier of Louisiana", "Loyola New Orleans" and "Southern University
  at New Orleans" (it fits on one line of the list card).
- **"W End Ave" was read "End Avenue"** (Vanderbilt's street): the voice drops compass letters. `street_label` now
  spells out the direction when the next word is "End", so the card says "West End Ave" and the voice "West End
  Avenue". "E Carson St" still reads "Carson Street", which is how Pittsburgh says it.
- **Hand edits:** the 'Santa' hook's voice line drops the quote marks (as with 'State' on Dec 24). Both "Pack a
  lunch." lines are gone: New Orleans' last place just gets its number, and the Santa list says "Bring cookies."
  and reads the UCSB and Santa Fe College tie plainly ("tied at 2"). Captions tag the city (#pittsburgh,
  #neworleans, #xula) in place of a third school; the Santa caption opens "Merry Christmas 🎄" and tags #christmas.
- **Build, measured:** Pittsburgh 36.2 s, private Power Four 41.4 s, New Orleans 33.1 s (loop end, no end card)
  and Santa 42.4 s, at -14.1 to -14.4 LUFS; renders took 144, 153, 92 and 146 s. `make_day.py maps` took over 10
  minutes for 10 new campuses, the slowest step today, so start it first. Cards count up: a frame grabbed early
  in a scene shows a lower number (Chatham "22" on its way to 28), so check the settled frame.
- **Dec 25b:** two scripts never made: Scout's "Have you eaten?" (scout-half-bar, mascot) at Michigan State (84)
  and Milo's 2019 coupon (milo-coupon, rescue) at Iowa (132). Neither school is in a Dec 25 list or a skit since
  Dec 11. 20.6 s and 19.7 s at -14.1 and -14.0 LUFS, about 90 s each to build and render. `--times auto`
  refused: Dec 25's countdowns are 2 h 57 min to 3 h apart, so there is only one 3-hour gap. Times were given by
  hand: 1:52 and 4:50 pm ET, 90 minutes after the 12:22 and 3:20 pm countdowns. scout-new-pan waits for Dec 28;
  the December seasonal scripts ran Dec 19 and 22.
- **Buffer:** topup added 6 videos (Dec 16b's the-read-order-history-yale, Dec 17's four countdowns and Dec 17b's
  scout-group-chat-uc-berkeley) and stopped at the 10-post limit; scout-pizza-count-george-washington (Dec 17b)
  waits for the next topup. YouTube refused 4 (jesuit, colonial, mbb-champs and the UC Berkeley skit) for its
  1-a-day cap, which is not a full queue. `verify` read back 16 posts with 0 problems.

## Lessons from the Nov 30 restart (read first)

- **A container restart keeps only what git holds.** On Nov 30 the container restarted at 9:30 am and lost every
  rendered video (Nov 30 to Dec 11, 72 videos), the rank maps, `reels.json`, the voice, the Python packages,
  `social/video/node_modules` and `/tmp/sounds`. Scripts, posts, pinned tracks and pinned clips survived. Nov 30 and
  Dec 1 were rebuilt, rendered and scheduled that morning; **Dec 2 to Dec 11 must be rebuilt** before they post
  (`make_day.py maps`, `build`, `qa`, render, `publish`, `verify`, one day at a time, earliest first).
- **Reinstall after a restart:** `pip install -r social/requirements.txt`; `npm ci` in `social/video`; the voice:
  `python3 -m venv ~/.local/share/savorscout-tts/venv`, then `venv/bin/pip install kokoro-onnx soundfile`, then download
  `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the `model-files-v1.0` release of github.com/thewh1teagle/kokoro-onnx
  into `~/.local/share/savorscout-tts/`; `make_day.py sounds /tmp/sounds`. `tts.py check` must say "voice ready".
- **Keep the stock in Buffer, not on disk.** A day that is scheduled survives a restart (its media is on the
  `social-media` branch); a day that is only rendered does not. Schedule each day as soon as it is rendered, as far
  ahead as the media branch allows: `host.py` keeps 3 days of media, so publishing day D deletes the media of day D-3
  and earlier. Never publish more than two days past the earliest day that still has posts waiting.
- **Buffer holds at most 10 scheduled posts per channel** (its free plan): "Scheduled posts limit reached. You have
  10 scheduled posts out of 10 allowed." At 6 posts a day the queue reaches only about a day and a half ahead, and
  every post that goes out frees one slot. **Run `python social/pipeline/make_day.py topup /tmp/sounds` at the start of
  every daily run** (and after posts go out, e.g. 2:37 pm and 9:37 pm ET, when you can): it schedules every
  not-yet-scheduled future post, batch by batch in date order, until Buffer refuses one (publish for a batch with
  nothing scheduled, add_posts for a partly scheduled one), stops at a batch that isn't rendered, and reports posts
  whose time passed before they were scheduled. `--dry-run` lists what it would schedule. A once-a-day top-up keeps
  pace exactly (6 slots free up between runs, 6 posts go in) but leaves no margin: if a run fails, that evening's last
  post is missed. Publish never writes an empty `scheduled.json` (the next run would skip the day) and saves it after
  each post, so a refusal can't lose the record of posts already created (`update` crashed before saving).
- **One `make_day.py maps` at a time.** Each map process holds about 4 GB; two maps commands at once (4 processes) were
  killed for memory and left empty map folders (re-run the same command; it redoes only the missing ones). One command
  renders about 20 maps in 12 minutes.
- **Pin a soundtrack on every video before a rebuild.** A rebuild picks the least recently used track per video without
  looking at the day's other videos: Great Lakes got Deep South's track on Nov 30.
- **Rebuilt clips need QA again.** The rebuild re-picked three clips from one Keira Burton shoot for Dec 1 (one with
  NYU flags in frame), a "teenage girl" clip (`clips.shows_children` now skips "teenage" and "adolescent"), and
  Dec 1b's earlier pin was an aerial of Northern Michigan's Superior Dome in a North Carolina video. Pick by eye.
- **A map is done only when its `map.json` exists.** A map process killed for memory left a half-written
  `map.png` and no `map.json`; the old "folder not empty" check counted it done, so the retry skipped it and the build
  died on the missing file (Rice, Dec 5). `make_day.py maps` now checks for `map.json` and redoes the rest.
- **Rebuilt days can repeat a clip that a later, not-yet-rebuilt day has pinned.** The bookkeeping that keeps clips
  unique across batches lives in the lost `out/` folders, so a rebuild cannot see later batches' picks. Before
  building each later day, compare its pinned clips with every rebuilt day's `reels.json` (Dec 7's California pin was
  Dec 5's new Massachusetts clip; Dec 7 got a new pin).
- **Hints never name the bare state.** "Hint: it's not Tennessee." in a Tennessee ranking came from `ACRONYMS`
  mapping UT Knoxville to plain "Tennessee" (now "UT Knoxville"); Utah's "it's not Utah" was scripted before the rule.
  Both were fixed with `reel.py refit` (captions only) and re-rendered.
- **Clips the rebuild picked and QA caught:** a Cyrillic "university" sign over a door (SUNY), an aerial of a stadium
  (Houston), and a truck with a readable brand name passing through (Atlantic 10). Look at all three frames of every
  clip, not just the first.
- **Channels:** Buffer has TikTok as the only short-form channel (no YouTube or Instagram yet; X and Threads are
  connected but never posted to). A Short's title is its hook plus #Shorts (`make_day.youtube_title`), ready for when
  YouTube is connected. A day costs about 14 Buffer requests (2 to list channels, 6 posts, 6 read back).

## Lessons from the Nov 29 run

- **Nine more groups are in `NEW_GROUPS`** (checked Nov 29; the comments above them say who is left out and why):
  the UAC (all 9 of its 2026-27 members: the WAC renamed, plus five schools from the ASUN and Little Rock from the OVC;
  the ASUN is no longer worth a video, with 4 of its 2026-27 members in our data), 17 big universities in state
  capitals, six team-name lists (Tigers 14, Bulldogs 13, Wildcats 12, Eagles 11, Panthers 11, Huskies 7) and the 51
  land-grant universities. They filled Dec 10b (capitals, Wildcats), Dec 11 (Chicago, UAC, Tigers, Bulldogs) and
  Dec 11b (Eagles, Huskies). The MAAC (5 of 13 in our data) and the Big South (3 of 9) are too thin.
- **Team-name lists are new; read their numbers before adding more.** Five run Dec 10b-11b. Their titles never say
  "all" ("14 schools whose teams are the Tigers"), because many small colleges with those names are not in our data.
  Before adding a school, check its team name (Golden Eagles are not Eagles) and that its point is its main campus.
  Panthers is ready for Dec 13 or later: its #1 is Georgia State, which is #1 of the capitals on Dec 10b.
- **Look at a school's point before putting it in a place-based group.** CU Denver/Anschutz is filed under Denver, but
  its point is the Anschutz Medical Campus in Aurora, so it is not in the state-capitals list. DePaul's point is its
  Loop campus (busiest food street Michigan Avenue), not Lincoln Park.
- **Ties at the tease are said as ties:** "And Ohio State? Only tied for sixth." (`lab.narrate` used to say "Only
  sixth"; no built video was affected.)
- **A leading "St" in a street is a saint:** `lab.street_say` read St. Cloud State's "St Germain St" as "Street
  Germain Street"; it now says "Saint Germain Street". The Dec 11b script was fixed by hand.
- **Unconfirmed: how "National Louis" is said.** The local voice says "Louie" (Dec 11, Chicago). It may be "Lewis";
  no source found on Nov 29 says which. If one does, add it to `tts.SAY_AS` before NLU is in another list.
- **A clip with a big number in it fights the countdown.** A hallway with a large "5" on the wall sat behind a list of
  places 12 to 6 (Dec 10b Wildcats); it was repicked.
- **No children in campus footage.** "students on campus lawn" picked two clips from a Pexels series titled "young
  schoolgirls…" for lists of colleges. `clips.shows_children` now skips any clip whose Pexels title says it shows
  children (schoolgirls, kids, teens, young girl…). Read each clip's Pexels title in `reels.json` during QA too.
- **`reel.py repick` with queries only avoids its own batch's clips:** one repick put Dec 11's Chicago clip into Dec 10b.
  Pick by eye instead: a contact sheet of unused candidates, then `repick … '{"1": <Pexels id>}'`.
- **Two b posts in one day:** Dec 11's second slot moved from 15:22 to 15:18, so the day runs 12:23, 15:18, 16:48,
  18:18, 19:48 and 21:18, each post 90+ minutes from the next.
- **Fresh groups left for Dec 12 on:** land-grant (Dec 12 or later, and never on the same day as the Tigers, Wildcats,
  Bulldogs or capitals: it shares 2 to 5 schools with each), Panthers (Dec 13+), South Carolina and Nashville
  (Dec 12+), the University of Louisiana System (Dec 13+) and New York. Still to check: Florida's State University
  System (it overlaps the Florida list of Nov 30b) and the Texas A&M System. More team names work the same way
  (Cougars, Bears, Aggies, Rams, Bobcats, Owls): check each school, and keep a day's lists free of shared schools.

## The daily mix (from Dec 13): countdowns and skits, chosen by the numbers

The owner's direction on Dec 13 (it replaces "countdowns only"): "Build an end-to-end marketing pipeline: pull
Buffer data and analytics, use what performs to write video scripts, and make the videos. Add funny,
attention-grabbing skits in the style of Cluely or Duolingo's social videos, which replaces the current
countdowns-only rule. Use no team member names, because there is no team."

The pipeline, every run:

1. **Numbers in.** `make_day.py stats` (Buffer, at most 25 requests), `lab.py snapshot`, `crawl.py record`.
2. **What performs.** `python social/pipeline/perf.py report` groups every post 3+ days old by kind (countdown,
   ranking, each skit format) and channel: posts, median and mean views, TikTok watch time, best video.
   `python social/pipeline/perf.py mix <date>` gives the day's split and the skit formats to make:
   - 4 countdowns + 2 skits until 6 skits (posted from Dec 14) have 3 days of numbers;
   - 3 + 3 once the skits' TikTok median matches the countdowns' over the last 14 days; 2 + 4 at twice;
   - 5 + 1 if, after 10 skits, they sit under half the countdowns' median, and tell the owner (they asked for
     skits, so skits never drop to none without the owner's say);
   - formats: one slot to the format with the best median (2+ posts), one to the least tried; a format whose
     last 3 posts all scored under half the countdowns' median rests 14 days.
3. **Countdowns** for `<date>` exactly as below (steps 0-5): the lab plans and scripts them, build, QA, render.
   There is no hook step any more: the build voices every line, the hook included, in the local voice (see
   "Voices" below).
4. **Skits** for `<date>b` from the script bank (`social/show/`, BIBLE.md section 0):
   ```bash
   python social/pipeline/show.py bank list                         # scripts, formats, times made
   python social/pipeline/show.py bank make <script> <campus slug> <date>
   python social/pipeline/show.py build social/show/episodes/<date>-<id>.json --render
   python social/pipeline/show.py batch <date>b social/show/episodes/<date>-<id>.json ... --times auto
   ```
   - Pick from the formats `perf.py mix` names. Never reuse a script within 14 days, never two of one format in
     a day, never a campus another video that day names (search that day's `videos.json` for it), and prefer
     big, well-known schools with a high count (NYU 1,462; UC Berkeley 277; Michigan 224).
   - Look at the opening frame, the map and the end card of every skit before batching. A skit with a lint
     problem is fixed or swapped, never shipped.
   - `--times auto` puts the b posts in the middle of the day's widest gaps, 90+ minutes from every main post.
   - The new **mascot** format (`bank/04-scout-mascot.txt`) is the Duolingo-style one: Scout, the brand's
     flame, is a little too attached (it read your calendar, it's in your fridge, it's "not mad"), with
     Cluely-style cold opens. Short: an opening line of 7 words or fewer, a hook on screen of 6 or fewer,
     12-28 seconds. Seasonal: `scout-year-in-food` in December, `scout-food-at-home` in winter break (Dec 20 to
     Jan 10), `scout-new-pan` from Dec 28 to Jan 15.
   - **No team.** There is no SavorScout team: no intern, boss, founder, office or "our app" in any script.
     `show.py lint` refuses those words. Scout is the mascot; the students are made up.
   - Skits use the local voice too. Narrator-over-meme formats (spiral, stages, withheld, search) stay parked
     under the Nov 18 rule; the owner brought back skits, not meme videos.
   - When `perf.py mix` says "none fresh: write one", write a new script in that format's shape (FORMATS.md,
     BIBLE.md) and pass `show.py bank lint` before making it.
5. **Post.** `make_day.py topup /tmp/sounds` schedules every built future batch, b batches of skits included,
   then `make_day.py verify <batch>` for each. `crawl.py record` and `lab2.py check` are for countdowns only.

### Voices (from Dec 13): the local open-source voice only, tuned to grab attention

The owner on Dec 13: "Use an open-source voice model run locally for the skits and hooks, so voices can be
generated in bulk without the ElevenLabs character limit. The goal is a Cluely-style, very attention-grabbing tone
that pulls people to the website."

- **The model:** Kokoro v1.0 (open source, Apache-2.0), run here on the CPU by `tts.py`. No character limit, no
  account, about a second a line. ElevenLabs is no longer used for any video: `cdvoice.py`'s hook commands and
  `show.py lines`/`takes` are retired and say so. Never spend ElevenLabs characters on hooks or skits.
- **Countdowns, hook included:** a blend of 60% `af_heart` (Kokoro's clearest voice) and 40% `af_sarah`, at
  1.25x (`tts.VOICE`, `tts.SPEED`). Chosen on Dec 13 by measuring 22 voices, blends and speeds on a real hook:
  about 20% more pitch movement than `af_heart` alone (3.25 vs 2.73 semitones), a brighter pitch (about 200 Hz),
  a question that rises instead of falling flat, about 195 words a minute. A 38.4 s countdown read now takes 36.9 s.
- **Skits:** each character keeps their voice in `cast.json`, faster: Scout 1.08 (was 1.0), Milo 1.18, June
  1.12, Theo 1.15, the narrator 1.2. Faster is better: fewer quiet gaps in the first two seconds, when the Nov
  skits lost their viewers.
- **Every local line goes through `tts.POLISH`:** rumble cut, presence (3.5 kHz) and air (9 kHz) up, then a firm
  compressor and a limiter, so the voice sits forward of the music like creator audio. Mouths in the skits follow
  the line before the compressor (`speak(..., raw=True)`); after it, mouths hung open on 79% of frames instead of
  59%.
- **Old takes still play:** a line recorded with ElevenLabs before Dec 13 (countdown hooks up to Dec 9, one on
  Dec 14b, and the Nov skits) is used when that old video is rebuilt. No new takes are made.
- Can't download other models here: huggingface.co is blocked by this environment's network, so Kokoro (from
  GitHub releases) is the open-source voice available.

## The daily mix (Nov 18 to Dec 12): countdowns only, with a girl-voice hook (superseded on Dec 13)

The owner's direction on Nov 18: stop the meme format. No skits, no meme videos and no meme-based
"where to eat near X" search videos (they lean on Klipy memes). Items 1 and 2 still describe the countdowns;
item 3 ended on Dec 13, when the owner brought skits back. Each day:

1. **Four countdowns** from the lab (steps 0-5 below), 30-60 s each. Prefer famous schools, university
   systems, big states and rivalries (rivalry week is Nov 27-28); no part 2s. Improve the countdown
   itself: sharper hooks, a surprise named in the hook ("Hint: it's not X"), head-to-head rivalries.
2. **The hook in the ElevenLabs social-media girl voice** on every countdown: `python social/pipeline/cdvoice.py hooks <date>`
   prints each opening line; generate each once with the ElevenLabs connector (voice "Laura - Enthusiast,
   Quirky Attitude", FGY2WhTYpPnrIDTdsKH5, eleven_v4, one take, ~80-110 characters), download it, then
   `python social/pipeline/cdvoice.py hook <date> <id> <file>`, then build. The rest of each countdown is read by
   the local voice. If ElevenLabs refuses (the free tier was briefly disabled for "unusual activity" on
   Nov 18), build with the local voice and say so in the report.
3. The show bank (`social/show/`) and search videos stay parked; do not post them unless the owner asks.

## 0. Read the numbers first, then ask the lab

```bash
python social/pipeline/make_day.py stats    # writes social/stats.json, best first
python social/pipeline/lab.py snapshot      # adds today's numbers to social/lab/snapshots.jsonl
python social/pipeline/crawl.py record      # exact video lengths, so the lab can learn completion rate
python social/pipeline/crawl.py weekly      # niche crawls (YouTube + TikTok, with footage) + model, once a week
python social/pipeline/compete.py weekly    # competitors: their latest videos, hits vs. flops, once a week
python social/pipeline/lab2.py analyze      # after a crawl: Lab v2 rebuilds the playbook from the footage
python social/pipeline/lab.py score         # scores experiments 3+ days old (promote / retry / drop)
python social/pipeline/lab.py report        # writes social/lab/report.md: read it
python social/pipeline/perf.py report       # every kind side by side: countdowns, rankings, each skit format
python social/pipeline/perf.py mix <date>   # the day's split (countdowns vs skits) and the skit formats to make
```

**The lab** (`social/pipeline/lab.py`) is the producer's notebook. It turns
every posted TikTok into features (format, how famous the schools are,
whether the hook names an upset, #1's lead, how many schools, posting time)
and learns, with honest uncertainty, what drives views, watch time and shares.
Then it generates candidate videos from SavorScout's data (conferences,
states, systems, cities, famous schools, rivalries, guess-the-campus, short
cuts, part 2s, two metrics) and picks by **Thompson sampling**: it draws one
plausible version of what it has learned and picks the best ideas under it,
so untested ideas get tried and failures stop being picked. It penalizes
groupings, teases, regions and formats used recently, so it varies itself
instead of copying a template. `report.md` says what it believes and what it
hasn't tested yet.

**The crawler** (`social/pipeline/crawl.py`) feeds the lab better data. Once
a week it pulls short-form videos in SavorScout's niche from the official
YouTube Data API and, through an Apify actor, public TikTok videos from niche
hashtags (college food, campus food, dining halls, food rankings). It judges
each against its own channel (YouTube) or after allowing for the creator's
followers (TikTok), and learns which hooks, lengths and sounds over-perform. Those findings become the lab's starting
beliefs for matching features (a named upset, a guessing game, X vs Y, a
part 2, a short cut); our own results then overrule them. Raw API data stays
in `social/lab/crawl/` (git-ignored, deleted after 30 days); only the learned
findings (`social/lab/niche.json`) are kept. TikTok's terms forbid scraping, so
the TikTok crawl is kept small and impersonal: public video numbers only, no
comments, creators reduced to an anonymous code and a follower count, footage
downloaded only to be measured and reduced to one small frame strip, then
deleted (Apify's copy too). Before each run the crawler reads Apify's meter
and splits what's left of the free $5 a month over the weeks left in the
cycle: competitor tracking first, the niche search gets the rest, and the last
$0.25 is never spent. Keys live in the environment's network secrets
(www.googleapis.com and api.apify.com); a missing one just skips that source,
and the lab carries on with its own data.

**Private lab data survives restarts.** Everything git-ignored that the labs
learn from (`social/lab/crawl/`, the review strips) is saved to a private,
named key-value store in the owner's Apify account (`crawl.py sync up`) and
brought back after a container restart (`crawl.py sync down`; the weekly
steps do both). It never goes into git.

**Competitors** (`social/pipeline/compete.py`, watchlist in
`social/competitors.json`). The accounts closest to ours, each checked before
joining (active, mostly in our niche): state-by-state college countdowns, a
city school-ranking countdown, college-ranking slides, food spots near NYU and
three college-food series. Each week it pulls their newest videos (enough to
reach back ~9 days of their posting) and compares every video with **its own
account's typical video**, so audience size drops out and what separates a
hit from a flop is the content. It measures the footage of each account's top
3, bottom 3 and typical videos, and writes `social/lab/compete-report.md`
(hook types, topics, length and pacing that win inside accounts, how many
accounts agree, and us vs. their hits). To add an account: `compete.py
discover` (search) and `compete.py validate <handle>`, then add it to the
watchlist. Their captions, opening lines and frame strips stay private and are
deleted after 30 days; we learn patterns, never copy their content.

**Lab v2** (`social/pipeline/lab2.py`, with `vision.py`) learns from the
footage itself. Each week ~100 recent, top-performing food TikToks (all food,
not just college) are downloaded, measured and deleted: shot lengths and
cuts, hard cuts vs. dissolves and fades, motion and zooms, the opening frame
(words on screen, faces, brightness), how much of the video carries text,
whether the end loops to the start, and loudness. Performance is a breakout:
views after allowing for followers and age. Lab v2 compares winners with
losers, fits one model of everything at once, finds the sweet spots for the
settings we control, and writes `social/lab/playbook.json` and
`social/lab/lab2-report.md`. The targets come from videos we could make (no
on-camera person carrying the video). The scripter reads the settings: punch-in
cuts on map scenes to reach the target shot length, the hook length, and
looping endings when the evidence is clear. One video in four flips one
setting so our own results can confirm it. After rendering, `lab2.py check
<date>` scores every video against the playbook; fix anything it flags that
you can before publishing.

**Expert review (weekly, with the crawl).** Numbers alone can't say *why*, and our own videos
alone can't say what's possible. Once a week run `python social/pipeline/review.py` and read the
whole pack in `social/out/review/` next to `lab2-report.md` and `compete-report.md`:
- **Ours:** `table.md` (views, completion, shares per 1,000, hook, tease) and frame strips of our
  best and worst countdowns at 0-10 s.
- **Competitors:** `compete/sheet-<account>.jpg` (each account's best videos above its worst, the
  same six moments, labelled against the account's typical video), `compete/hits.jpg` and
  `compete/flops.jpg` across accounts, and `compete/index.md` (captions, opening lines, links).
- **The food niche:** `niche-top.jpg` / `niche-bottom.jpg` (biggest and smallest breakouts).

Then rewrite `social/lab/expert-review.md`: what works and what flops **for competitors and for
us**, the mechanism, how sure (high / medium / low), and what to change in order of impact. Look at
the frames, not just the tables: what happens in their first second, how fast the first reveal
comes, how they frame the ranking, what makes people share. Turn each conclusion into an action
(a trends.json boost, an experiment, or a script change) and check last week's conclusions against
the new numbers. Describe their patterns in our own words; never reuse their footage, text or
music.

**Trends.** After the research step (1), write `social/lab/trends.json` when
something in the news should lift an idea (a school in the headlines, a big
game, a viral campus moment):

```json
{"date": "2026-11-12", "boost": [{"match": "Ohio State|Michigan", "weight": 0.2, "why": "The Game is in two weeks"}]}
```

`match` is a regex over the schools' names and the grouping key; `weight` is
in log-views (0.1 small, 0.3 large). The lab also knows a calendar (rivalry
week, Thanksgiving, finals, conference championships).

To make sure a specific video runs on a date (the part 2 of a hit, a story in
the news), pin its candidate id: `"pin": ["system:uc|mile|part2"]` beside
`"date"`. Pins take their slot first; the draw fills the rest. Ids are
`<grouping key>|<metric>|<format>`, as `lab.py plan` prints them.

**Plan and script:**

```bash
python social/pipeline/lab.py plan <date>     # 2 proven countdowns + 2 one-change experiments, with reasons
python social/pipeline/lab.py script <date>   # writes batches/<date>/videos.json and posts.json
python social/pipeline/lab.py maps <date>     # "slug lat lng [street]" lines for rankmap.py
```

Use the lab's picks unless one is wrong: bad data (check every map), a
grouping that reads badly, or a fact you can't stand behind. Then take the
next candidate from `social/lab/plan-<date>.json` or write one by hand, keep
the `"lab"` field on every video (it's how the lab learns), and say why in the
report. Then do steps 4 and 5 as always: every line read as a first-time
viewer, every clip checked.

TikTok decides how far a video travels mostly by **average watch time**:
it shows each new video to a small test audience and keeps pushing only the
ones people stay with and share. What the account's first week showed:

- Most videos held viewers for **1.3 to 3 seconds** of 37 to 50. People left
  before the second scene, so nothing after second two mattered.
- The **Big Ten countdown** (schools ranked by places to eat within half a
  mile, last place to first) held them about **9.5 seconds**, got **9 shares**
  and drew 395 views on Threads, against 0 to 57 for every other Threads post.
- "How to tell cheap food from bad food" was second (about 5 seconds, 10 likes).
- Generic explainers (ramen broths, eating alone, late-night food) did worst.
- X showed most posts to 0 to 4 people. A new account with no followers gets
  almost no reach there, so keep X posts short and don't spend effort on it.

Re-read this every day and follow the numbers, not this list: whatever holds
people longest and gets shared is what to make more of.

## The daily mix: 2 proven + 2 experiments (from Nov 12)

The goal is an average of **1,000+ views per video**. By Nov 11, 15 of 17
countdowns had passed 1,000 (median about 2,400), while every "how to tell"
tip stayed at 230–390 with no shares. So the tip slot is gone. Each day:

- **2 countdowns** (the proven format below), keeping the floor high. Vary
  them: a new grouping or a new metric, a different tease, never the same
  hook wording two days running.
- **2 experiments**, each changing **one thing** from the countdown so the
  result says what caused it. Pick from the backlog in
  `social/experiments.json` (or add a new idea there first), never the same
  experiment twice in one day.

**Scoring, 72 hours after posting** (use `make_day.py stats`):
- 1,000+ views and 9+ seconds average watch: **promote**. It joins the proven
  rotation and can take a countdown slot.
- Under 500 views: **drop** it, and note why you think it missed.
- In between: **retry once** with one tweak.

Every run starts by scoring the experiments that are 3+ days old and writing
the result into `social/experiments.json` (`results`), then picks today's
two. The famous-name groupings (UC, Ivy, Penn, the old Pac-12) have done best,
so lean on recognisable schools in both slots.

## The proven format: countdowns

**Countdowns of named schools.**
People stay to see where their school lands, argue in the comments and send
it to friends at the other schools. Group the schools by something people
identify with: a conference (Big Ten, SEC, ACC, Big 12, Big East, Ivy
League, Mountain West...), a state ("every big university in Texas"), a
system (UC, Cal State, SUNY, CUNY), a city, HBCUs, or schools with famous
rivalries. Rank by a number from `food-scene.json`: places to eat within a
10-minute walk (`w`), the share on one street (`st`), coffee shops (`cof`),
local restaurants (`loc`), fast food (`ff`), cuisines (`cz`, `top`). Don't
repeat a grouping and metric within two weeks (Big Ten Nov 1; SEC and Ivy
League Nov 4).

How a countdown is built (`social/batches/2026-11-04/videos.json`, `sec-walkable`):

1. **The hook, about 4 seconds, over the #1 school's map** (`"style": "hook",
   "map": <slug>`): a question naming the group and the measure, plus a
   tease. "Which SEC school has the most restaurants within a 10-minute
   walk?" with "Guess before it shows." or "Hint: it's not Columbia." The first
   scene's words are on screen at frame 0, and the map fills with dots while
   people read. Never open on stock footage.
2. **The bottom of the ranking as a list**, last place first (`list`, rows
   paced about 0.75 s each).
3. **The top five as full-screen maps**, #5 down to #1 (`rank` scenes with
   `num`, the count, and the busiest food street as the sub line). Ties share
   a rank ("Tied with Georgia for 3rd").
4. **The end**: "Did we rank your school right? Comment below." with "Which
   conference should we rank next?"

Keep it to 30 to 40 seconds. For a single-campus number (NYU's 1,462), open
on that campus's `rank` scene with the question as its title
(`"text_style": "maptitle"`), so the count climbs from the first frame.

**The voice (from Nov 12).** Every countdown is read aloud: the closest
competitor countdowns talk and move from the first frame, ours sat silent
and static for 5.7 s. The scripter writes a `say` line on each scene
(`lab.narrate`): the question from frame 0, last place called out ("Dead
last ... Pack a lunch."), the hinted school's surprise, each reveal with its
busiest food street, #1 with its margin, and an end question asking what to
rank next. The build fits each scene to its line (the first entry now lands
at ~4.5 s), mixes the voice over the music (ducked ~10 dB, -14 LUFS), and the
hook map pushes in from frame 0. Read every `say` line like the captions:
names spoken the way students say them (`python social/pipeline/tts.py say
"line" /tmp/x.wav` speaks one; `tts.speakable` shows how acronyms are read).
`tts.py check` says whether the voice is installed here; without it, videos
build as before and the report must say so.

**Part 2s.** A grouping that pulled 1,500+ views can come back as a part 2,
re-ranked by its busiest street or within a mile ("You asked for part two"),
with the school that moved called out ("UCLA jumps from 5th to 2nd"). They
follow a hit while its audience remembers it: worth pinning.

**Swap weak picks.** Groupings need 5+ schools. Plain lists of small states
(and shorts of them) have been our weakest (400-1,200 views): when the lab
picks one, take the next candidate from a big state, a big city, a famous set,
a part 2 of a hit or a conference, and say why in the report.

## 1. Research what will do well tomorrow

- Search the web, as text, for what is working right now: TikTok and food
  trends this week, what college students are talking about (exams, weather,
  holidays, campus events, game days), and formats that earn saves, shares
  and comments.
- Check tomorrow's calendar: day of the week, exams, breaks, holidays, weather,
  game day. Timing is half of reach.
- Read `history.json` on the `social-media` branch (`batches`, and `weeks`
  from before) so no topic, campus or format repeats from the last two weeks.

## 2. Pick four ideas SavorScout can stand behind

Every claim has to come from SavorScout's own data or guides:

| Source | What it gives you |
|---|---|
| `scripts/data/situations.js`, `situations-more.js` | 30+ guides (`/what-to-eat/<slug>`): finals week, cold night, on a budget, late night, first date... |
| dish guides (`/food/<slug>`, `scripts/data/dishes*.js`) | how to spot a good one, what to order |
| `scripts/data/food-scene.json` | per campus: places within a mile (`n`), within half a mile (`w`), % local (`loc`), busiest food streets (`st`) |
| `scripts/data/campus-cuisine.json`, `social/pipeline/combos.js` | the closest places of one food to one campus |

Never claim what the data can't back: no "best", "cheapest", "open now",
prices or ratings. Follow "The daily mix" above: two countdowns of named
schools and two experiments from `social/experiments.json`.
Use the X and Threads posts for the same rankings (with a ranking card), and
for the guides' tips.

## 3. Write the scripts

`social/batches/<date>/videos.json` holds the videos (`"date"` is the day they
post; a day's second batch goes in its own folder, like `2026-11-02b`, with
`"batch": "2026-11-02b"` beside the date). Each scene has a length in beats, a style, the words (`*star*`
highlights a word) and Pexels searches:

- `hook`: the first 3–4 seconds. Short, specific, a little surprising. Its
  words show from frame 0. With `"map"` it opens on a campus map instead of footage.
- `cap`: a caption line. `item`: a numbered or named point with a `sub` line.
- `word`: one big word over a quick montage shot. `small`: a white subtitle box.
- `list`: ranked rows over blurred footage. A row can carry a fourth item,
  a small line under the name (`["1", "UNC Chapel Hill", "70%", "Franklin St"]`).
- `rank`: a full-screen map (`rankmap.py <slug> <lat> <lng> <dir>` builds it).
  Give it a street (`rankmap.py <slug> <lat> <lng> <dir> "Franklin St"`) and
  the map covers a mile, dims every other place, and lights up that
  street's places one by one. The scene's `label` and `suffix` replace the
  default "places to eat within ½ mile" under the number (`"suffix": "%"`).
- `end`: the call to action ("Save this...", "Send this to...", "Where should
  your school be?"), over a reused clip.

`social/batches/<date>/posts.json` holds the X threads, Threads posts, TikTok
captions, posting times (ISO with offset) and share-card specs.
`social/batches/2026-11-02/` is the model.

- **X:** a thread of 3–5 posts. The first one has to stand alone. No hashtags, the
  link only in the last reply, every post under 280 characters.
- **Threads:** one conversational post of up to 500 characters that ends in a
  question, one topic tag, and the link in a reply.
- **TikTok:** a question, a "save this" or "send this", 4–5 specific hashtags,
  no links.
- **Times** (`social/config.json` `slots`, New York time, a few minutes of
  jitter):
  - TikTok at about 12:20, 3:20, 6:20 and 9:20 PM
  - X an hour apart at about 4:40, 5:40, 6:40 and 7:40 PM
  - Threads an hour apart at about 5:10, 6:10, 7:10 and 8:10 PM

## 4. Check every word

Read every caption, sub line, card and post as someone scrolling past who has
never heard of SavorScout. Fix anything that could be read two ways:

- **One plain sentence per line.** No headline-ese or stacked modifiers. The
  owner flagged "Big Ten schools ranked by how much food you can walk to": it
  reads as "the top ten schools" or "big ten tips". "Which Big Ten campus has
  the most restaurants within a 10-minute walk?" says what it means.
- **Name the thing.** Say restaurants, places to eat, campus. Avoid vague
  stand-ins like "food you can walk to", "spots" or a bare "it".
- **No insider words.** Spell out or drop jargon like "turnover",
  "leoparding" or a conference name with no context.
- **Every number gets its unit and its scope:** "within half a mile of
  campus", "38% of 910 campuses".
- **The hook has to make sense on its own,** before the next scene explains it.

After rendering, read the captions again on the actual frames, at phone size.

## 5. Build, check every clip, render, publish

```bash
cd social/pipeline
python make_day.py sounds /tmp/sounds
python make_day.py build <date> /tmp/sounds <rank maps dir>
python make_day.py qa <date>
```

Look at every QA sheet. Each clip appears at its start, middle and end. Replace
any clip that:

- doesn't show what its caption says, at any point in the clip
- shows a real business's name or logo
- looks dated (face masks) or is low quality

If Pexels has no honest match for a label, change the label to something it
does have, or show what defines the thing instead (soy sauce for shoyu, salt
for shio). Only put real candidates in front of yourself: preview sheets of a
few searches, then start/middle/end frames of the finalists, before you pick.

```bash
python reel.py repick ../batches/<date>/videos.json <video> '{"3": ["better query", "another"]}'
python reel.py repick ../batches/<date>/videos.json <video> '{"3": 8448265}'   # a Pexels id picked by eye
python reel.py refit ../batches/<date>/videos.json                            # after small word edits
python make_day.py render <date>
python crawl.py record <date>        # store each video's length for the lab
python lab2.py check <date>          # score each video against the playbook; fix what it flags
python make_day.py cards <date>
python make_day.py publish <date> /tmp/sounds
python make_day.py verify <date>     # reads all 12 posts back from Buffer
```

`verify` checks every post against `posts.json`: text, thread parts, Threads
topic, time, and that each video or card is attached and served. A post
that has already gone out shows its live link.

A Pexels id picked by eye is pinned in the script (`"clip": 8448265` on the
scene), and a video can pin its soundtrack (`"track": "disco-105"`). If only
part of a clip works (someone lifts the glass out of frame at 7 seconds), set
`"clip_from"` to the second the scene should start from. So when the
words change enough to need new timing, just run `build` again: pinned clips and
tracks come back exactly as reviewed. `refit` only re-fits captions into the
old timing. Rejected clips (wrong subject, a business name or logo) go into
the batch's `rejected-clips.json`, and publishing adds them to `history.json`
so no later day picks them again.

Watch a few frames of each finished video before publishing. Then commit
`social/batches/<date>/` (including `scheduled.json`).

## Soundtracks

`music.py` makes original tracks in three moods: `cozy` (lo-fi), `groove` (deep
house) and `upbeat` (nu-disco). Each script names a mood, and the least recently
used track of that mood plays. Four videos a day work through the library
fast, so add tracks as it repeats:

- **More original tracks:** `python music.py build <library dir> <count>`, then
  publish.
- **Tracks you own or have licensed:** put the files in `sounds/` on the
  `social-media` branch with an entry in `library.json`. Give it a `bpm`, plus
  `offset` (seconds to the first downbeat) and a `mood`. A TikTok Business
  account should only use music cleared for business use.

## Skits that learn (from Jan 1, 2027)

The owner, Jan 1: "can you just iterate based on what works and stop what doesn't in terms of skit scripts?" He
called "Day 4" decent and three other scripts terrible; `social/show/taste.md` has his words and the rules that follow.
Each run, before writing any skit:
1. `python social/pipeline/skitlab.py score` (after `make_day.py stats`): every bank script gets keep, rerun, kill or
   trial in `social/show/ledger.json`, judged on TikTok against the same week's countdowns (views, share of the video
   watched, shares). The owner's verdict outranks the numbers. A killed script never posts again; a shape whose last
   three scripts were killed rests 30 days.
2. `python social/pipeline/skitlab.py brief` and read all of it. Write 8 one-line premises, drop any that break the
   taste rules, write the best 2 as bank scripts (one in a keep shape, one in a new shape), add each to the ledger
   with its shape, and run `show.py bank lint` and `skitlab.py check <file>`.
3. When the owner says a skit is funny or not, record it: `skitlab.py taste <script> good|bad "his words"`.
File 5 of the bank (`05-picture-punchline.txt`) needs new stage pieces before it builds: a CARD beat (a paper title
card), a PIC beat (the cast in a changed look: skeleton, beard, snow, an empty tray, spinach soup), and two sets
(car, booth).

Posting changed too: the day's finished batch is shown to the owner for one yes before it is queued in Buffer.


## The test audience (from Jan 2 2027)

Every new skit is screened before it can post: `skitlab.py screen <id>`, one sub-agent per viewer, `audience.py tally`,
rewrite what they say is broken, test again, 3 rewrites at most. `show/audience/SCREENING.md` has the steps and how far to
trust it; `show/audience/lessons.md` is what it has taught so far (skitlab.py brief prints it). `show.py batch` refuses a
skit without a pass. The owner's yes on the day's finished videos is still what lets them queue.
