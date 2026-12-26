# Passive growth: how each piece works

A proposal for the owner's review, Dec 25, 2026. Nothing in it is on the live site, and nothing has been sent.

The owner, Dec 25: "we could make the badge act as a backlink if done right, and then we could run a couple other
passive growth methods as well, including the scout thing, but I think we should design it and how it's going to
fundementally work before we put it on the website, because we don't really have much traffic right now."

## The starting point

- **Little traffic means nothing can wait to be found.** Every method below borrows someone else's audience:
  a restaurant's customers, a student's group chats, a campus office's visitors. Savor Scout is where those people
  land, not where they start.
- **Asking for a link hasn't worked.** About 250 campus offices were emailed from late November asking them to link the
  campus map: 7 replies, 5 no's, no links recorded. So each method here hands people something they'd want to
  show off, instead of asking a favor.
- **Each one is an experiment** with a number to watch and a point where we stop.
- **Same rules as always:** no money, no link swaps, every claim from Savor Scout's data, published email addresses
  only, never guessed.

## 1. Restaurant badges (built; waiting on the owner)

How it works:

1. A Savor Scout page shows a restaurant as the closest of its kind to a campus (or near the top of its list). 1,903
   independents qualify and publish an address that is plainly their own. The page marks each one with a small label
   beside its name ("Closest to campus", "2nd-closest to campus"; at most 3 a page, Dec 26).
2. One email: we've marked you on our page, and here's something you can share on your website (the badge), and
   here's something you can share on social media (an image, in post and story sizes), both attached to the email.
   There is no kit page on the site. No follow-up.
3. The restaurant decides. If they post the image, their followers (often the same students) see Savor Scout. If
   they add the badge, every visitor to their site sees it, and it links to the page that proves the claim.

Why the badge can count as a real link (built Dec 25):

- one plain link, with no script and no frame, to the page's own address with no tracking tags, so any credit goes
  to that page;
- it says what it is ("Savor Scout · Closest coffee shop to DePaul University · 0.1 miles from campus"), not a phrase
  written for search;
- free, no strings: we never ask for the link, never give anything for it, never say where to put it;
- the badge goes as an image to add and link, never as code to paste: Wix, Square and GoDaddy put pasted code in a
  frame, which search engines don't credit to the page.

What it can't promise: Google decides how much a badge link counts. A plainly worded link from a real local business
is the safest kind, but it may count for little. The sure part is their customers seeing Savor Scout.

- **Watch:** GA4 visits referred by restaurant sites and socials; replies; Search Console's Links report.
- **Stop:** if fewer than 3 of the first 300 restaurants use the badge or post the image, stop and rethink the offer.
- **Needs:** a mailing address for the email footer (required for bulk email in the US), and the go-ahead to push the
  kits to main and send 20 a day.

## 2. Scouts (built on the dev branch, never run; changes proposed)

What's built: sign-up at /scouts; a personal link (`savorscout.net/campus/<school>?ref=<handle>`); a dashboard; three
tiers; a public profile for Campus Food Leads; a weekly deals crawler and a daily link checker. A visit counts only
when a real browser stays on the page a few seconds. The scout's own clicks, bots and link previews don't count, and
one network adds at most 3 a day.

### The loop

1. **Find.** We invite the first scouts ourselves (see "Starting with no traffic").
2. **Equip.** A scout gets their campus's food card, its Scout Facts (1,563 of 1,729 campuses have them, e.g. Indiana
   University: "One of just 26 US campuses with a Burmese restaurant within a mile"), ready-to-send messages, and
   their own link.
3. **Share.** They post where students already talk: group chats, class Discords, Instagram stories. Their audience
   matters here, not ours.
4. **Count.** A friend who opens the link and stays a few seconds counts.
5. **Recognize.** The rewards are status, which costs nothing and isn't a link:
   - Food Scout at sign-up;
   - their own Scout card, with their handle, at 5 friends;
   - Campus Food Lead at 25 friends, with a profile page and their name on the campus page; at most 3 per campus, so
     it means something;
   - Founding Scout for the first scout at each campus.
6. **Report.** Scouts tell us what the map can't see: a place that closed, a new one that opened. After the owner
   approves each report, it goes on the campus page with the scout's credit and the date. That keeps pages current
   and gives them something no template has.
7. **Repeat.** Friends who land see that their campus has a Food Scout and can become one. Sign-up already records
   who referred whom.

### What changes before launch

- **Remove "get a site to link to us" as a way to become Campus Food Lead.** Rewarding people for placing links is
  what Google's link-spam rules describe, and it's close to the no-link-swaps rule. A scout who gets their club or
  campus paper to link to us is welcome; it just doesn't earn anything. (Club links we show are already marked
  nofollow, so we don't hand out links as rewards either.)
- **Hold the deals feed for the pilot.** It needs the weekly crawler running from main. Restaurants' deals quote
  prices (the no-prices rule). And a deal that has ended sends a student to an offer that isn't there. Bring it back
  later if scouts ask for it.
- **Don't re-date 1,777 campus pages for an invite line.** The built invite on campus pages would change every campus
  page's date in the sitemap. It should load with the page script, outside the content we date, and only on pilot
  campuses at first.
- **Keep it voluntary.** No quotas, no hours, no assigned work: a way to share your campus and get recognized for it,
  not an unpaid job.
- **Owner's call:** a LinkedIn recommendation, or a short reference, from the founder for each Campus Food Lead after
  a semester. It's free, and it's what students in ambassador programs value most.

### Starting with no traffic

- **Pilot at 10 campuses, invite-only.** /scouts goes up, kept out of the sitemap, and nothing links to it except our
  invites.
- **Who to invite:** campus food clubs and student-run food accounts that publish an email address on their club
  page or profile. One personal email each, with the same rules as every other email: published addresses only,
  paced, a mailing address and "reply stop" line, no follow-up.
- **Which campuses:** where we already have the most going on: restaurant kits sent, search impressions, Scout
  Facts.
- **When:** the start of spring semester (mid to late January), when students are back and group chats are busy.
- **After 4 weeks:** if at least 5 scouts are active and bring 10 or more friends each on average, open it up
  (invite line on every campus page). If not, stop and keep the code parked.

What to expect, honestly: small. A good scout might bring 10 to 50 friends a semester. Ten good scouts is a few
hundred visits from students at the campuses we have pages for. It won't fix search, but those are visits that don't
depend on Google, plus fresher pages from their reports.

## 3. Campus pride kits (new; reuses the restaurant kit)

The same idea one level up: give a campus something to show off. Campus pages already print their rank (places to
eat within a ten-minute walk), for example:

- Indiana University-Bloomington: 127, "#1 of 33 in Indiana" and "#66 of the 1,727 campuses we count";
- University of Michigan-Ann Arbor: 209, "#1 of 48 in Michigan";
- DePaul University: 424, "#12 of the 1,727 campuses" and "#2 of 62 in Illinois";
- 154 campus pages print a top-3 rank in their state ("#1 of 33 in Indiana"), and most campuses also have Scout Facts.

- **Who would share it:** campus offices that already show "dining near campus" (admissions and visitor centers,
  orientation, student government, off-campus housing) and campus social accounts. Student newspapers would fit
  best, but cold pitches to journalists stopped on Dec 13, so they're out unless the owner says otherwise.
- **What they get:** the same two things as restaurants: a badge for their page and an image for their socials. The
  badge links to the campus page, and the claim must appear on that page; it already does, since every campus page
  prints its national and state rank. (An earlier draft of this doc said they didn't; that was wrong.)
- **Why not first:** the college-office emails haven't produced links, so test the pride idea on restaurants first.
  If restaurants use their kits, build this (about a day, since it reuses the kit) and send it through the
  college-pages channel in place of the plain request.

## 4. Built already, waiting to be used

- **Share tracking** (waiting for the push with the kits): every share from our pages is tagged by where it went,
  so GA4 shows which shares bring visits.
- **The embeddable map** (live at /embed/): no one has been asked to use it. Off-campus apartment buildings and
  hotels near campus have "neighborhood" pages it fits. Its credit link is a plain "Savor Scout" outside the frame,
  which is the clean way. Lower priority than the three above.

## Recommended order

1. **Now:** push the kits and share tracking to main (the growth branch, which doesn't include Scouts). Then send
   restaurant kits at 20 a day once there's a mailing address.
2. **Early January:** make the Scouts changes above on the dev branch, pick the 10 pilot campuses, and find invite
   contacts.
3. **Mid January (spring semester):** run the Scouts pilot, invite-only.
4. **Late January:** read the restaurant kit results; if they work, build the campus pride kits.
5. **Every 4 weeks:** keep what works, stop what doesn't.

## Decisions for the owner

1. Scouts: drop "get a link, become Campus Food Lead"? (Recommended.)
2. Scouts: hold the deals feed for now? (Recommended.)
3. Scouts: will you give Campus Food Leads a LinkedIn recommendation or reference after a semester?
4. Scouts: let scouts report closures and openings, shown on campus pages with credit after your approval?
5. Scouts pilot: 10 campuses, invite-only, by email to food clubs and student food accounts with published
   addresses, starting mid-January?
6. Campus pride kits: build them if restaurant kits work? Campus offices only, or student papers too?
7. Still open: push the kits to main, a mailing address, and starting the restaurant emails.
