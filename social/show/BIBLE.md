# The show: how SavorScout's videos are written, made and judged

SavorScout's videos are short comedy scenes with our own cast. A stressed student has a food
problem, Scout (our flame) turns up with one real number from SavorScout's data, and the plug
for the site is a joke inside the scene. This file is the taste: anyone (a person, or any
assistant running the daily job) who follows it can write, check and ship an episode.

- Shapes: `social/show/FORMATS.md` (formats found on TikTok, why they work, the trojan-horse rules).
- Scripts: `social/show/gold/*.json` (hand-written; the standard to match): `four-dollars` (the
  Rescue), `no-way` (the Withheld Reveal), `five-stages` (a no-face video: narrator over memes).
- Engine: `python social/pipeline/show.py lint|build <episode.json>` (voices, timing, sound,
  captions, render). `show.py`'s header documents every kind of beat.
- Voices: the local open-source voice (Kokoro, `tts.py`) reads every line, in each character's voice
  from `cast.json` (section 10). ElevenLabs is retired for the show since Dec 13.
- Drawings: `social/video/src/skit/` (cast, sets, props) and `Skit.tsx` (shots, captions, memes).
- Memes: `social/pipeline/klipy.py` finds them for `{"meme": ...}` beats.

The owner's direction (Nov 15): forget polish, be funny. Paper-cutout animation, acted voices,
specific and slightly unhinged lines ("Breakfast: one three-week-old stale peanut"), and the
site gets one or two lines at the end.

The owner's direction (Dec 13): skits come back beside the countdowns, "funny, attention-grabbing skits in
the style of Cluely or Duolingo's social videos", made from what the numbers say performs, and "no team member
names, because there is no team". So:

- **The mascot leads** (`bank/04-scout-mascot.txt`, format `mascot`). Duolingo's account works because its
  mascot is a character with one too-strong trait, not a logo. Scout's is attachment: it knows what you ate,
  it turns up in your fridge, your room and your calendar, it is "not mad", and it takes your dinner
  personally. The menace stays calm ("I don't leave. I glow."), so Scout is still Scout: flat, then one
  blow-up.
- **Cold opens** (Cluely): an accusation or a question mid-scene ("You left me on read."). Nobody says
  hello, and the first line is 7 words or fewer.
- **Faster.** The Nov skits lost viewers in the first 2 seconds (average watch 1.9-5.9 s against 8.4 s for the
  countdowns). A mascot skit runs 12-28 seconds, its hook is on screen from the first frame (6 words or fewer,
  set big), and the first cut comes inside 2 seconds.
- **No team.** No intern, boss, founder, coworker, office or "our app": `show.py lint` refuses the words. The
  students are made up and Scout is the mascot; nobody in a video works for SavorScout.
- **Measured.** `python social/pipeline/perf.py report` scores every format against the countdowns from the
  Buffer numbers, and `perf.py mix <date>` gives each day's split and formats (DAILY.md, "The daily mix").

## 0. The fast path: the script bank

`social/show/bank/` holds 138 finished scripts that pass the rules (16 of them the Dec 13 mascot skits). On a normal day nobody
writes anything: pick from the bank, make, build (the build voices it).

```
python social/pipeline/show.py bank list                      every script, its cast, length, and how often it's been made
python social/pipeline/show.py bank make <id> <campus> <date> writes social/show/episodes/<date>-<id>-<campus>.json
python social/pipeline/show.py build <episode> --render
```

- **Four files, no cost.** `01-june-theo` (two voices), `03-series-and-scout` (the one-voice
  series), `02-no-face` (the narrator over Klipy memes; parked since Nov 18) and `04-scout-mascot`
  (Scout and one student; the lead format from Dec 13). Every voice is the local one, so there is no
  character budget: make as many as the day's mix asks for (`perf.py mix`).
- **Repeatable.** A script that states a number takes any campus, so the same script makes a
  new video for every school (`bank list` shows "campus"). Don't reuse a script for the same
  campus, and leave two weeks before reusing a script at all (`made Nx` in the list).
- **Pick by variety.** In one day never use two scripts with the same format or the same
  opening shape. Rotate the casts: June and Theo are the main duo now; Milo appears rarely.
- **Memes.** After `bank make` for a no-face script, build it and look at every meme frame. A
  wrong meme (a person, a film or TV scene, or just not funny) is fixed in the episode file:
  `"meme": {"q": "...", "pick": 1}` takes the next result; `klipy.py search "..."` lists them.
- **Adding to the bank.** New scripts go in the same short form (the header of
  `bank/01-june-theo.txt` explains it), in the shape of a hunted format (FORMATS.md), and must
  pass `show.py bank lint`. Everything below is how to write one that's funny.

## 1. Where the format comes from

The owner's reference (a two-person skit about college essays, about 40 seconds) beat by beat:

| time | what happens | what it does |
|---|---|---|
| 0-3 s | Student, head in hands: "Oh my god. Why is writing college essays so hard?" | The hook is the viewer's own problem, said the way they'd say it. |
| 3-6 s | He throws the page; a bin overflowing with crumpled drafts; a hand picks one up. | A wordless visual gag that shows how bad it is. |
| 6-9 s | The helper, calm: "Hey man, is everything okay?" | Opposite energy: panic meets deadpan. |
| 9-17 s | "You're the wooden desk guy! Goku's Guide!" / "Actually it's—" / "Gohan's Guide!" | He gets the brand's name wrong twice. The plug is a running joke. |
| 17-24 s | "Come on, they can't be that bad." He reads it. Four seconds of silence. Drops it. | The biggest laugh has no words. |
| 24-31 s | "Here. Take this." / "What's this?" / "A guide I made..." (the product on screen 2.5 s) | The product is a prop handed over inside the story. |
| 31-34 s | "Wow, thanks! Not as good as Mahad's guide, but..." | The rescued one is ungrateful: status flips. |
| 34-40 s | To camera: "What? Oh, so you want the guide too? Well, fine. Follow me, link in bio." | The call to action is said in character, as a joke. |

Why it works, and what every episode of ours must keep:

1. **It's a scene, not a list.** Someone wants something, something is in the way, someone
   arrives. People stay for a story.
2. **The problem is the hook**, in the first second, in the viewer's words.
3. **Two characters with opposite energy.** One spirals, one doesn't react.
4. **The laughs come from character, not wordplay**: a wrong name, a silence, an ungrateful
   thank-you. No puns.
5. **The product is a prop and the plug is a bit.** The brand is named three times and every
   time is a joke.
6. **Rhythm:** a cut every 1-3 seconds, lines under 9 words, one long silence, captions of 1-3
   words with one word in colour.

## 2. The cast (`cast.json`)

**Milo, the student.** Broke, dramatic, one meal from disaster. Treats a small food problem as
the end of the world, then commits to a terrible plan with total confidence. Never learns. Never
says thank you properly.
- Talks in exact, sad specifics: "four dollars", "a single free sample", "it's Tuesday".
- Exaggerates the stakes, never the facts. He believes everything he says.
- Gets SavorScout's name wrong (Flavor Scout, Sailor Scout, Saver Scout...). Always.

**Scout, SavorScout's flame.** Calm, dry, unbothered. Knows every place to eat near every campus.
- Answers panic with one exact number. Short sentences.
- Never explains a joke, never says "actually", never sells. It states facts and lets them land.
- Loses its composure exactly once an episode, when it sees how bad things are: "What the HELL
  is this?!" The flame flares, the plan catches fire, and one line later it is calm again as if
  nothing happened. The blow-up is the biggest laugh; don't spend it twice.

**June and Theo, roommates** (the main duo; outside on the quad). June says unhinged things in
a completely normal voice and is never surprised. Theo has a system for everything, none of them
work, and every disaster proves to him the system works. Theo is proud, June is done, nobody
learns. Scout visits them with the number and, once an episode, loses it.

**The narrator** (no-face videos only). The fast, punchy voice of a friend telling you
something outrageous. Never an announcer. Talks to "you".

The contrast is the engine: **Milo exaggerates, Scout understates.** If both are joking, nothing
is funny. If a line could be said by either of them, rewrite it.

## 3. What makes a line funny here

- **The game.** Each scene has one unusual thing, and every beat pushes it further. In the
  pilot: Milo's plan for surviving on $4. Find the game before writing lines.
- **Specific beats general.** "Dinner: sleep" beats "I can't afford dinner". A number, a day of
  the week, a brand of sadness.
- **Three, with the third one wrong.** Breakfast: a free sample. Lunch: smelling someone's
  fries. Dinner: sleep. Two set the pattern, the third breaks it.
- **Silence, then the explosion.** One beat per episode has no words and no music: Scout reads
  the plan for two full seconds. Then the calm one loses it. Quiet makes the shout funny.
- **Status.** Milo acts superior while being helped ("I was going to work that out"). Scout
  never fights for status, which is why it always has it.
- **The callback.** Bring one earlier phrase back near the end ("Dinner: sleep is still plan B").
- **The stat is a punchline.** The true number lands hardest right after a silence or right
  before an undercut: "277 places within a 10-minute walk. You've been to two."
- **The plug is in character.** Milo turns to the camera, annoyed that you're still here:
  "What? You're broke too? Fine. SavorScout dot net. It's free. Which is also my budget."

## 4. The corny test

Read every line and cut it if any of these is true. `show.py lint` catches the words; the rest
is judgment.

- It's a pun or food wordplay ("lettuce", "nacho average", "taco 'bout").
- It uses ad words or filler ("foodie", "yummy", "hidden gem", "game changer", "you won't
  believe").
- It borrows slang to sound young ("no cap", "slay", "bussin"). Slang dates in weeks.
- It explains the joke, or a character laughs at their own line.
- It's random instead of specific ("a llama ate my homework"). Absurd is fine; unmotivated isn't.
- It's mean about a school or its students. We joke about being broke, hungry, lazy and
  indecisive, which everyone is. A campus with few restaurants is a fact, never an insult.
- It sounds like an advert. Scout never says "check out", "amazing" or "the best".
- It needs an exclamation mark to work.
- Either character could have said it.

## 5. What Scout is allowed to say

Every number comes from SavorScout's data through a slot, so a script can't state a wrong one:
`{w}` places to eat within a 10-minute walk, `{n}` within a mile, `{street}` and `{street_n}`
(the busiest food street and its count), `{pizza}`, `{coffee}`, `{campus}`. Never claim what the
data can't back: no "best", no "cheapest", no prices, no "open now", no ratings. Milo's money
troubles are his own; Scout answers with how many places there are, and the site is free.

## 6. The formats

A format is a skeleton of beats. The cast, the rules above and the data stay the same.

**The Rescue** (built; `gold/four-dollars.json` is the model). 35-47 s, about 95 words.

| beat | seconds | who | what |
|---|---|---|---|
| Cold open | 0-3 | Milo | The problem in 9 words or fewer, plus a prop gag (the bank balance). |
| Spiral | 3-9 | Milo | His plan: three items, the third one wrong. |
| Entrance | 9-11 | Scout | "Hey. You good?" Flat. |
| Wrong name | 11-16 | both | Milo gets the site's name wrong; Scout starts to correct him; he gets it wrong again. |
| Verdict | 16-23 | Scout | "Your plan can't be that bad." Reads it in silence. "What the HELL is this?!" It burns. |
| The fix | 21-27 | Scout | The real map and the real number, then one dry line about it. |
| Undercut | 27-30 | Milo | Ungrateful, with a callback. |
| Plug | 30-36 | Milo | To camera: the site's name, said as a joke. End card. |

`FORMATS.md` section 3 has the other shapes with their skeletons (the Withheld Reveal, the
Second-Person Spiral, the Deadpan Survival Series, the Talking Object). Only the Rescue must
have the map; every format must say the site's name once, show it once, and end on the card.

Formats sketched earlier and not built yet (each needs its own skeleton and, where noted, drawings):
- **The Group Chat.** A text thread: nobody can decide where to eat, Scout joins with a number.
  Needs a chat screen.
- **The Intervention.** Milo's Wallet and Stomach argue; Scout settles it. Needs two characters.
- **Hunger Hotline.** "Hunger emergency line, what's your situation?" A phone call.
- **Campus Court.** Two schools argue over who eats better; Scout reads out both counts.

## 7. Writing an episode

1. **Pick the situation** (broke until Friday, ten minutes between classes, 2 a.m., the dining
   hall just closed, a date on a budget, parents visiting, a group that can't decide, rain).
2. **Write ten opening lines** for it, each 9 words or fewer. Keep the one that sounds most like
   a real student complaining. That's the hook.
3. **Find the game:** the one unusual thing Milo does about it (his plan, his excuse, his list).
4. **Write the plan as three items**, the third one wrong. This is usually the best joke; spend
   time on it.
5. **Choose a campus and the stat.** Use the slots. Pick the number that's funniest next to the
   plan (a huge count for someone who's eaten at two places).
6. **Write Scout's lines last.** Fewer words than you think. One line after the number.
7. **Write the undercut and the plug.** The plug says the site's real name once, correctly.
8. **Cut.** Every line under 9 words where possible, 16 at most. 55-125 words in all.
9. **Say it out loud, fast.** If a line trips you, it trips the voice. No capitals in `say`
   (the local voice would spell them out): mark the caption's coloured word with `*stars*`, and
   put a shouted word in capitals in `"cap"` only. The local voice reads punctuation, not tags:
   a question mark rises, a full stop lands, a short line hits harder than a long one.
10. **Direct with the words.** `"act"` and `"voice"` were ElevenLabs directions; the local voice
    ignores them (keep them if you like, for the record). Milo is always a little too much; Scout
    is flat until the blow-up: write that into the lines themselves.
11. `python social/pipeline/show.py lint <file>`, `build <file> --render`,
    then look at the frames: the opening frame must show the problem, and no caption may be
    cut off.

## 8. Judging an episode

Score each from 0 to 2 and ship at 8 or more of 10. Below that, rewrite the weakest beat.

- **Hook:** would a student stop scrolling for the first three seconds?
- **Game:** is there one clear unusual thing, pushed further each beat?
- **Best joke:** is there a line you'd repeat to someone? (If not, it isn't ready.)
- **Truth:** is the number real, and is it used as a punchline rather than read out?
- **Plug:** is the site's name a joke and not an advert?

## 9. The look and the memes

Paper cutouts: flat shapes with a paper grain and a drop shadow, big round eyes with dot
pupils, poses that hold for three frames and snap, three mouth shapes, heads that hop when they
talk. It's meant to look handmade and a bit cheap; don't smooth it. When Scout is shocked the
flame flares (`face: "shock"`). People share one puppet with their own colours and hair
(`PEOPLE` in `Cast.tsx`): a new character is a new palette. Sets: `dorm`, `door`, `wide`, `quad`. New props go in `Stage.tsx` in the same style.

A meme beat (`{"meme": {"q": "shocked cat"}, "who": ..., "say": ..., "top": "text above"}`)
cuts a reaction clip in full-frame, like a photo taped to the page. `klipy.py search "..."`
lists candidates; pick with `"pick": n`. A meme is a reaction held under four seconds, never
the joke. Prefer animals and anonymous reactions to film, TV and celebrities.

## 10. Voices

Since Dec 13 every line is the local open-source voice (Kokoro v1.0, Apache-2.0, run by `tts.py`).
The owner: "Use an open-source voice model run locally for the skits and hooks, so voices can be
generated in bulk without the ElevenLabs character limit. The goal is a Cluely-style, very
attention-grabbing tone that pulls people to the website." So:

1. `cast.json` gives each character a Kokoro voice, a speed and a pitch: Scout `af_heart` at 1.08,
   Milo `am_puck` at 1.18 (pitch 1.05), June `af_bella` at 1.12, Theo `am_fenrir` at 1.15 (pitch
   1.04), the narrator `am_michael` at 1.2. Faster than before on purpose: the Nov skits lost their
   viewers in the first two seconds.
2. `show.py build` voices the episode itself: each line is spoken, pitched, then put through
   `tts.POLISH` (compressed, bright, close, like creator audio), and levelled. Lines are cached by
   voice, speed and words, so a rebuild is quick and a reworded line is simply spoken again.
3. The mouths follow each line before the compressor, so they open and close as before.
4. `show.py lines` and `show.py takes` (the ElevenLabs steps) are retired and say so. Takes recorded
   before Dec 13 stay in `social/show/takes/<id>/` and still play in those old episodes.

To change how a character sounds, change `cast.json` and rebuild; to try a voice first,
`python social/pipeline/tts.py say "line" out.wav` with `SAVORSCOUT_TTS_VOICE` and
`SAVORSCOUT_TTS_SPEED` set (a blend is written `af_heart:0.6+af_sarah:0.4`). Never ElevenLabs.

## 11. How the show learns

Each built episode records its ingredients (`out/show/<id>/episode.json`: format, situation,
campus, voice, lines). Views, watch time and shares come from the daily stats
(`make_day.py stats`). Judge a format by its share rate first (the hunted hits were shared by
about 3% of viewers), then views against our median. Each week: `hook_hunter.py hunt` brings new
shapes (FORMATS.md section 5), write more in the shapes that earned shares, retire a shape after
three episodes under the median, and note what happened at the end of FORMATS.md.
