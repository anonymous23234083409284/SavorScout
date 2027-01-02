# Screening a skit with the test audience

The owner, Jan 2 2027: "this is a tool which should be designed for you to test the reel against a fake, but extremely
accurate, audience. Based on the feedback of this audience, you need to change the joke of the skits or whatever needs
to be changed accordingly." He does not want a virality score. The job is: find the bad joke, change it, test again.

## The loop (every new skit, before it can post)

1. **Screen it.** `python social/pipeline/skitlab.py screen <script id> [<script id> ...]` builds what a viewer sees
   (a rendered mp4 if there is one, else a storyboard from rendered stills) and writes one prompt per viewer.
   Put at most one version of each skit in a session; the tool refuses two.
2. **Run the viewers.** One sub-agent per viewer, all at once, each told only:
   "Read <prompt file> and do exactly what it says. Don't use any mcp__hearthbot tools."
3. **Read it.** `python social/pipeline/audience.py tally <session>`; the full notes are in
   `show/audience/runs/<session>/report.md` (beat by beat, their explanation of the joke, what they'd change).
4. **Change what they say is broken**, in a new bank script `<id>-r1` (file 06, with a comment on why), its joke in
   one sentence in the ledger, `skitlab.py check` passing. Fix the biggest problem first:
   - swiped in the first 1.5 s -> the first line or the first picture (what worked: opening on the picture);
   - "joke doesn't read" -> read their explanations against the intent and make the logic hold;
   - a beat where a quarter of them left -> cut it or shorten it;
   - score under the bar -> the punchline: read "funniest moment" (keep that) and "one_change" (look for the same
     idea from 3 or more viewers; one viewer's idea is one person's taste).
   Change the joke, the setup, the timing or the picture; keep the situation everyone has lived.
5. **Test the new version** in a fresh session, then `audience.py compare <old session> <new session>` and
   `audience.py record <skit> <version> <session> "what changed"`.
6. **Stop** when a version passes, or after 3 rewrites. Keep the best-scoring version, not the last. Under about 10
   points, or fewer than 6 of 10 viewers moving the same way, is noise: don't call it better.
7. **The owner decides.** A pass only means it may be shown to him. His verdict goes in with
   `skitlab.py taste <id> good|bad "why"` and outranks the panel both ways; when he and the panel disagree, write it
   in `calibration.json` and fix the panel's instructions (panel.json) before the next run.

`show.py batch` refuses a skit that has no pass and no "good" from the owner (`--unscreened` overrides, only when he
asks for a skit as it is).

## How far to trust it

- It agreed with the owner: it ranked the Day 4 script above the three he called terrible, in a feed of 14 scripts
  (cal-1). That's four judgments, so it's a start, not proof.
- It does not predict real TikTok watch time (rank correlation -0.39 on 10 older skits). Don't use it for that.
- Identical openings got 100% and 60% "stayed" in two sessions: single runs are noisy.
- It's one model playing ten people: it reads frames and a sheet, not sound or motion, and it is kinder than real
  viewers ("smiled" is cheap; laughing out loud and wanting to send it are what separated good from terrible).
- Storyboards reuse stills from rendered skits: a new face, pose or prop shows as a sketch panel, and a face can be
  wrong for the line. Re-screen the real render before it posts.

## Calibrating again

`audience.py packet <anchor id> --text` for each anchor in anchors.json plus the posted skits, one session, then
`audience.py calibrate <session>`. Add each new owner verdict to anchors.json as it comes.
