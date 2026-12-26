# Link outreach: college pages, journalist requests and local newsletters

> **The Dec 9 to Dec 13 pause has ended.** The owner, Dec 9: "For the next four days, I want you to stop making
> emails and not send anything whatsoever, and spend most of your time doing sitewide SEO checks and making more
> pages." No email went out from Dec 9 afternoon through Dec 13. At 7:31 am ET on Dec 14 the reminder switched the
> four email tasks back on (8:47 am newsletters, 10:43 am journalist requests, 12:11 pm and 3:37 pm college pages),
> with the Dec 13 changes below; the 8:47 am newsletter run is the first to send.

> **From Dec 14 (the owner, Dec 13):** "Keep the campus pitches going. Cut journalists to 6 a day, and only answer
> open journalist requests posted online that fit SavorScout's niche. Stop cold journalist outreach." And: "Add
> Substack and Beehiiv newsletter outreach to the automated workflow, about 10 personalized pitches a day", each
> offering "a pre-filtered SavorScout link that fits its readers". "Keep the existing safety gate and Gmail limit
> checks." So:
> - **College pages** (12:11 pm and 3:37 pm) carry on as below, and take only college follow-ups
>   (`followups-due --kind college`).
> - **Journalists** (10:43 am): at most 6 a day, and only answers to open requests posted online that fit (see
>   "Journalist requests: up to 6 a day"). No cold pitches, and no follow-ups to the cold pitches already sent
>   (41 were owed on Dec 13; they stay unsent). Replies from journalists are still answered.
> - **Newsletters** (8:47 am): about 10 personalized pitches a day to local Substack and Beehiiv newsletters, plus
>   their one follow-up (see "Local newsletters: about 10 a day").
> - **Every email waits 3 to 5 minutes after the one before**, from any run, replies and follow-ups included (the
>   owner, Dec 13: "Space out email sends so Gmail's limits don't trip. Sends going out seconds apart are the likely
>   cause. Add a real wait between each send in every email routine, a few minutes rather than seconds."). See
>   "Pacing" under "Gmail sending limits".

The goal is backlinks to savorscout.net from pages people trust: student newspapers first, then
local food writers, campus blogs and "where to eat near X" guides. Ten personal emails every
weekday, each asking plainly for a mention with a link, none sounding like a pitch.

## The daily routine

1. `python outreach/outreach.py status`, then `python outreach/outreach.py next 10`: the next
   newspapers nobody has emailed, each with its true number.
2. **Find one real article to mention** for each (this is what gets replies). Ask the Featured
   connector for one 2026 article per paper about food, dining, restaurants near campus, dining
   halls or student food costs: title, URL, author, date, and one specific checkable detail.
   Open nothing you can't verify: if Featured returns nothing for a paper, or the detail can't
   be confirmed by a web search of the paper's site, send the version without an article.
   Never write "I enjoyed your piece on..." about a piece that wasn't found and read.
3. `python outreach/outreach.py draft <slug> --title "..." --author "..." --detail "..." --url "..."`
   (leave the options off for the no-article version). Read the draft: every number in it comes
   from the rankings data, so don't add any others.
4. **Check for a duplicate twice:** `python outreach/outreach.py seen <address>` and a Gmail
   search `in:sent to:<address>`. If either finds something, skip that target.
5. Send with the Gmail connector (plain body plus `htmlBody`, one email per call, from the owner's account), then at once
   `python outreach/outreach.py log <slug> <address> "<subject>"`.
6. When the newspapers run out, use Featured to find people instead: writers and editors who
   published a "where to eat near <campus>" guide, a student-budget food piece or a college-town
   restaurant roundup in the last year, with a public work address. Their addresses are personal
   data: never write them in a committed file (`outreach.py log - <address> "<subject>"` keeps
   only a hash). Match each to the campus page or ranking that fits their article.
7. Check replies: Gmail `in:inbox newer_than:7d`. Answer questions the same day; if someone
   says no or asks not to be contacted, don't write again. Note links won in the report.
8. Commit `outreach/sent.jsonl` and push. Report: who was emailed, with or without an article,
   replies, links won, and how many newspapers are left.

## The email

```
Subject: Quick question about your "<article title>" piece

Hi <name or "<Paper> team">,

Really enjoyed <author>'s piece "<title>", especially <one specific detail from it>.

It got me wondering how <School> compares on the basics, and I had the numbers to check.

I run Savor Scout, a free site that maps places to eat near campuses. We just finished counting
every place to eat within a 10-minute walk of all <n> <group> campuses, using open map data, and
found that <School's true ranking and count>.

The full breakdown is here: <ranking page>
And every place near <School>: <campus page>

Would you be open to adding a link to it in that piece, or the next time you write about eating
near campus? It would give your readers something they can check for themselves.

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

## Rules

- **Send every email with an HTML body as well as the plain one (Nov 30).** The Gmail connector rewrites every
  link in a message into a google.com/url redirect ("https://www.google.com/url?q=https://www.savorscout.net/...
  &ust=..."), in the plain part and in HTML hrefs; a test on Nov 30 showed every form is rewritten, even a bare
  savorscout.net/... The redirect expires into a Google "Redirect Notice" page, and in a plain-text email it is the
  text people copy. In an HTML part only the href changes and the visible text stays the real address, so pass
  `htmlBody` too (the same paragraphs in `<p>`, each link as `<a href="URL">URL</a>`), for new emails and
  follow-ups alike. Every email before midday Nov 30 went out with redirect links. **Check it every day (Dec 7):**
  spot checks showed the Dec 4-6 emails went out with no `htmlBody`, so the redirect text was what people saw.
  After the first send each day, open it with `get_message` (FULL_CONTENT) and confirm `htmlBody` holds the `<p>`
  paragraphs with the real address as each link's text; if it doesn't, fix the call before sending more.
- **No money, ever (the owner's rule, Nov 17).** Never offer payment, a fee, a sponsored post or a
  link exchange. Skip any target whose page asks for payment to be featured. If a reply asks for a
  fee, thank them, say we can't do paid placements, and leave it there.
- One email per address, unless they reply, except the single follow-up 7 or more days later, for college pages
  and journalists alike (the owner's direction, Dec 7; see "Volume, follow-ups and the safety gate").
- One at a time: each email in its own send call, waiting for the result before the next (never parallel sends,
  never bcc, never a mail merge). Parallel bursts got 26 emails stopped by Gmail on Dec 7 (see "Gmail sending
  limits").
- Only true things: the article was really read, every number is from `scripts/data/rankings.js`,
  and we never claim prices, ratings, "best" or anything the data doesn't hold.
- Ask for the link once, plainly, in the last paragraph. No "just circling back", no flattery
  beyond the one specific detail, no exclamation marks, no attachments.
- The owner chose not to include an opt-out line. US law (CAN-SPAM) expects commercial email to
  carry a postal address and a way to opt out; a request for editorial coverage is a grey area.
  If volume ever grows past this hand-sized list, add both.
- What works gets written here: which subject lines and which kinds of fact earned replies.

## Journalist requests (Featured, HARO, Connectively, Qwoted, Substack)

Every request we look at goes in `outreach/requests.jsonl`, pitched or skipped, so nothing is answered
twice and nothing is re-judged. Before drafting: `python outreach/outreach.py req-seen "<outlet>" "<question>"`
(exit 0 = already handled). After sending or deciding: `python outreach/outreach.py req-log <platform> "<outlet>" "<question>" <pitched|skipped|drafted> "note"`.
`req-list` shows the log. Answer only as what Charan is: a student founder of a free campus-food map
site. Never pose as a chef, restaurateur, dietitian, or PR rep, and never send an answer with an
opinion or personal story he hasn't approved. One answer per outlet per story; for outlets that post
many near-identical questions (College Recruiter), answer at most two, each with a different story.
- **No personal exposure (the owner's rule, Nov 21).** Skip any request that needs a headshot, photos,
  a bio with personal details, a recorded interview, video or TV. Only text answers or data-led pitches
  that cite Savor Scout's numbers.

- **What Nov 23-24 showed.** Featured's free plan allows about one full search run a day: the opportunity search
  and its page reader both run out after one pass and renew in about 3 hours (the page reader in about a day). The
  open HARO requests that take email replies were almost all gift guides, video spots or "no AI answers", so few
  journalist requests fit; resource pages are the better use of the budget. University sites are blocked by this
  environment's network unless their host is on the allowed list (20 were added Nov 23); WebSearch can confirm an
  office's published email without Featured.

## Journalist requests: up to 6 a day (the owner's direction, Dec 13)

"Cut journalists to 6 a day, and only answer open journalist requests posted online that fit SavorScout's niche.
Stop cold journalist outreach." The daily task "SavorScout journalist requests (up to 6 a day)" runs at 10:43 am ET.
From Nov 24 to Dec 9 this task cold-pitched 20 journalists a day (title, outlet, a local number, a request for a link);
that ended on Dec 13, and so did the follow-ups to those pitches.

- **What counts:** a request a journalist or writer posted online for sources, open now (deadline not passed), that
  takes a reply by email (an address printed on the request itself or on the outlet's own site) and fits what our data
  measures: places to eat near US campuses, venues or neighborhoods; campus dining and student food; student money and
  food; college towns; restaurant counts, food data and trend lists; local "where to eat" guides. Where they are
  posted: Featured (one connector run a day: search and report only), HARO and Qwoted listings that show a reply email,
  SourceBottle callouts, and public "looking for sources" posts (WebSearch). See "Journalist requests" above for the
  log and the personal-exposure rules: text answers only, never posing as anyone but the student founder of a free site.
- **At most 6 answers a day**, never padded. Most days fewer will fit (Nov 23-24: almost every open HARO request was a
  gift guide, a video spot or "no AI answers"); send what fits and say how many.
- **Before drafting:** `outreach.py req-seen "<outlet>" "<question>"` (exit 0: handled already). Every request judged
  goes in the log: `req-log <platform> "<outlet>" "<question>" <pitched|skipped> "<reason or angle>"`.
- **The answer** (short, to the question asked):

```
Subject: <the request's own subject line, or "Re: <its title>" when it asks for that>

Hi <first name>,

<Two to four sentences that answer the question, as the founder of a free site that maps places to eat near
campuses and venues. One to three numbers from Savor Scout's data (campus_numbers.py --ranks, or the count on a
live page), each with what it counts: "within a 10-minute walk", "within a mile".>

<The live page those numbers come from (www.savorscout.net/...), if they want to link it.>

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

- No money, no "best", prices, ratings or "open now", no claims about why people eat where they do, no attachments,
  no photos. Only pages that load on www.savorscout.net today (the site serves main; everything built up to Dec 13
  went live when the owner had the branch pushed to main that day, and later pages go live at the next push).
- **After each send:** `outreach.py log - <address> "<subject>"` (hash only), `req-log ... pitched "<angle>"`, and
  `jour-log "<name>" "<outlet>" <request-url|-> sent "request: <topic>"` so replies can be matched. A reply is answered
  the same day with numbers from the same sources and logged `replied`, `linked` (after checking the link is live)
  or `declined` (never contact again). No follow-up to an unanswered request: requests have deadlines.

## College resource pages: 20 a day (the owner's direction, Nov 24)

Claude sends these now (before Nov 24 the owner sent them). Goal: 15 backlinks by Dec 31. The daily task
"SavorScout daily link outreach (20 college pages)" runs at 12:11 pm ET every day.

- **Target:** an official page on a US university site (or a city visitor bureau page about dining near the
  university) that names off-campus restaurants or links to a local dining guide. One page per school, never a
  school twice: `outreach.py page-seen <slug>`; every page handled goes in `outreach/pages.jsonl` with
  `outreach.py page-log <slug> <url> <sent|skipped|replied|linked|declined> "note"` (no addresses in that file).
- **Numbers:** `python outreach/campus_numbers.py "<school>"` gives the slug, the counts, a ready number line and
  the campus URL. Skip schools that are not in our data or have no campus page.
- **Contact:** an address printed on the university's own site (the page, or that office's contact or staff page).
  Prefer the person who runs the program; else the office that owns the page. Never guess or construct one.
  Site-printed obfuscation may be decoded ("info [at] honors [dot] umass [dot] edu", Cloudflare data-cfemail).
- **Verifying pages:** the environment blocks university hosts unless they are on its allowed list (20 were added
  Nov 23). For other hosts, WebSearch summaries of the page and its contact page work; Featured can verify a list
  of URLs once a day. If the owner allows `*.edu` in the environment's network settings, fetch pages directly.
- **The email** (the Nov 24 batch, all 20 sent):

```
Subject: A free map of places to eat near <School>, for your "<page title>" page

Hi <Name or Office team>,

I came across your "<page title>" page<, one true detail from the page>.

I run Savor Scout, a free site that maps every place to eat near a college campus, using open map data.
Near <School>, <number line from campus_numbers.py>.

Here is the full list, with a map:
<campus URL>

Would you consider adding it to the page as an extra resource for <audience>? It is free, and it covers
every place in the open map data.

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

- **After sending:** `outreach.py log - <address> "<subject>"` (hash only) and `page-log ... sent "<office>"`.
- **Replies:** answer questions; when a link goes up, confirm it on the page and log `linked`; a "no" is logged
  `declined` and never contacted again; bounces are logged `skipped "bounced"`. Bounces also arrive as
  "Undeliverable" notices from a postmaster sender (Microsoft-hosted schools), in their own thread; count them too.
  An auto-reply saying the person has left the job is logged `skipped "left the role"` the same way. A school
  whose latest status is `skipped` gets no follow-up; retry it only with another address printed on its own site.
- **Volume note:** at 20+ cold emails a day, watch for bounces (keep them under ~5%) and replies marked as spam.
  US law (CAN-SPAM) expects bulk commercial email to carry a postal address and an opt-out; these are
  one-to-one requests, but if replies ask how to stop, add a one-line opt-out (the owner's call).

## Local newsletters: about 10 a day (the owner's direction, Dec 13)

"Add Substack and Beehiiv newsletter outreach to the automated workflow, about 10 personalized pitches a day." The
daily task "SavorScout newsletter outreach (about 10 a day)" runs at 8:47 am ET from Dec 14.

- **Who** (the owner's list): local newsletters on Substack or Beehiiv (or their own domain, if they publish there) in
  a US city or college town: city weekend and "things to do" roundups; independent local food critics and writers;
  local real estate and relocation newsletters; date-night, parent and social club newsletters; university and
  alumni newsletters. Active: a post in the last ~60 days. Not national newsletters, not ones whose only way in is a
  paid placement or sponsorship form (no money, ever).
- **Finding them:** WebSearch, varied by city and kind: `site:substack.com "<City> restaurants"`,
  `site:beehiiv.com "<City> guide"`, "<City>" weekend newsletter substack, "moving to <City>" newsletter, "<City>"
  parents newsletter, "<University>" alumni newsletter, date night "<City>" newsletter. The owner also suggested each
  writer's Recommendations tab for more writers in the same city; this environment's network blocks substack.com and
  beehiiv.com, so read only what search results show (names in a result that says "recommended by" count as leads).
  Prefer cities where our pages are strongest (big college towns, cities with venue pages).
- **Verify:** the newsletter exists and is local (its name, city, and one recent post's title and date, from search
  results of its own pages); the contact address is one the newsletter publishes on its own site (about, contact or
  footer text in a result from that site). Never guess or construct an address, never use one from a reply-to or a
  sponsorship form, and skip it when no address can be confirmed. `outreach.py news-seen <newsletter-url>` (exit 0:
  handled already), `outreach.py seen <address>` and Gmail `in:sent to:<address>` must all come back empty.
- **The link: pre-filtered for its readers.** Pick the one SavorScout link that fits what the newsletter covers, and
  say plainly what it opens:
  - a university or alumni newsletter: the campus page, `https://www.savorscout.net/campus/<slug>` (numbers from
    `campus_numbers.py`), or a campus-and-cuisine page when the newsletter is about one kind of food;
  - a things-to-do roundup: the page for a venue it covers, `https://www.savorscout.net/near/<slug>` (an arena, a
    ballpark, a theater, a museum: "every place to eat within a mile of <venue>, closest first");
  - a city food writer or a relocation newsletter: the city page, `https://www.savorscout.net/eat/<city-st>`;
  - a parent, date-night or late-night angle for a neighborhood: the site's search, already filled in,
    `https://www.savorscout.net/#near=<Neighborhood, City, ST>&craving=<the situation guide's query>&go=1` (encode
    both values; the queries live in `scripts/data/situations*.js`: with-a-toddler "family friendly, fast service,
    booths, something to snack on straight away", date-night, late-night, with-teenagers, new-in-town...). Never
    describe what it will show beyond the search ("opens Savor Scout's search for family-friendly places near X").
  Every static link must load on www.savorscout.net today (`curl -s -o /dev/null -w "%{http_code}"` gives 200): the
  live site serves main (pushed on Dec 13, with 2,387 new campus and venue pages), so a page built later works
  only after the next push to main. Numbers come only
  from the live page or `campus_numbers.py`; never "best", "cheapest", prices, ratings or "open now".
- **The email** (one per newsletter, personal, short):

```
Subject: <specific to them, e.g. "For your <Newsletter> readers: places to eat near <Venue or Campus>">

Hi <first name, or "<Newsletter> team">,

I read your <Newsletter> post "<title>"<, and one true detail from it if the search result shows it>.

I run Savor Scout, a free site that maps places to eat using open map data. I set up a link for your readers
that opens <what it opens, e.g. "every place to eat within a mile of the Moody Center, closest first">:
<link>
<One true number from that page, if it has one: "It lists 119 places within a mile, with addresses and distances.">

If it's useful, would you consider including it in a future issue? I'm glad to set one up for any neighborhood,
venue or campus your readers care about.

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

- **Follow-up** (one ever, 7 or more days later, in the same thread, only if nothing in it came from them):

```
Hi <same greeting>,

I wanted to make sure my earlier note reached you. Here is the link for your readers again: <the same link>

And if it's not a fit, no problem at all.

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

- **Logging:** after the Gmail check comes back clean, `outreach.py log - <address> "<subject>"` (hash only) and
  `outreach.py news-log <newsletter-url> "<name>" sent --city "<City>" --kind <weekend|food|realestate|parents|
  datenight|social|alumni> --link <link> --post <post-url> "<angle>"`; skipped ones with `skipped "<reason>"`;
  follow-ups with `news-log <newsletter-url> "<name>" followup "<first-email date>"`; replies `replied`, `linked`
  (after seeing the link in an issue) or `declined` (never write again). `news-list` shows them all.
  `newsletters.jsonl` never holds an address (news-log refuses one).

## Restaurant kits: a badge for the closest places to campus (the owner's direction, Dec 25)

The owner, Dec 25: "pick like 3 or so restaurants from every page, and send them emails with a badge and a social
media brag sheet, and we could play to their pride." Then, the same day: "Stick with only the badge and the social
media sharable thing, and say, here's something you can share on your website (the badge), and here's something you
can share on social media." And on Dec 26: mark the restaurant on the page with a side label, "not taking up entire
sections of the web page", and send the badge and the social image "on something that's not on the website itself,
but still extremely easy for them to access and paste through gmail." So a restaurant that a Savor Scout page shows
as the closest of its kind to a campus (or near the top of its list) is marked on that page, and its email carries
just those two things as attachments:

- something to share on its website: a badge image (PNG), to add to its site and link to the page that marks it;
- something to share on social media: one image, in post (1080x1350) and story (1080x1920) sizes (JPEG), with the
  campus dot map and the restaurant lit up on it.
(There are no kit pages on the site any more, and no window sign, QR code or print version.)

**The page label** (`scripts/make-kits.js`, at build time): a small pill beside the restaurant's name in the page's
list, in the brand gradient, saying the fact the email states, short enough to sit beside a name on a phone (the
page already says which campus and which food): "Closest to campus", "Closest independent", "2nd-closest to campus",
"One of the 10 closest". At most 3 on a page
(1,789 restaurants on 1,320 pages on Dec 26). Nothing else on the page changes. A kit that only states a distance gets
no label, and its email says "Here's the page that shows it" instead of "We've marked it on our page". A label that
can't be placed (a page format whose list the marking doesn't read) is reported by the build and stops that kit at
the audit.

**The badge is a link, so it is made the way a link should be** (the owner: "we could make the badge act as a backlink
if done right"):
- one plain `<a href>` to the page that shows the claim, at that page's canonical address: no tracking tags, no
  redirect, no JavaScript, no iframe. Visits it sends show in GA4 as referrals from the restaurant's site.
- it says what it is: "Savor Scout", the fact and the distance, in words. Never a phrase written for search, never
  hidden, one link only.
- it opens in a new tab (`target="_blank" rel="noopener"`; not `noreferrer`, which would hide the referral).
- free and unconditional: never ask a restaurant to add a link, never offer anything for one, never ask it to move the
  badge or change how the link is marked. Using the badge, the image, both or neither is the restaurant's choice.
- the email asks them to add the badge image and link it to the page above, which works on any site builder (pasted
  code lands in a frame on Wix, Square and GoDaddy, and a link in a frame is not a link from their page).
- a page that a sent kit links to stays up: before parking or redirecting any page, check `kits-sent.jsonl` and keep
  (or 301 to its replacement) every page a sent kit points at.
- and it keeps showing what the email said: no change to page formats ships until `node outreach/kits-audit.js`
  passes on the new build (the page prints the count next to "within", lists the restaurant by name with its
  distance, and keeps places that print the same distance in their true order). On Dec 25 the converted
  campus x cuisine formats staged on the dev branch failed it: 213 pages don't print the count that way, 4 list a
  kit's restaurant below places printed at the same distance, and 90 list places in markup the audit can't read
  yet. Those formats wait for that fix; the live pages pass.

Every sentence in the email and on the images is made from the page it links to, by `outreach/kits.js` (`kitText`);
`scripts/make-kits.js` marks the restaurants on their pages and stops the build if more than 25 kits link to a page
that is missing or no longer lists them; `outreach/kit-files.js` draws the attachments locally, with the code that
drew the old kit pages (`scripts/kit/kit.js`).

**Who gets one** (`node outreach/kits.js pick`, re-run whenever the page data changes):
- independents only, never a chain or a place with other locations; never campus dining (dining halls, food courts,
  cafes named after the school, food trucks, or a place whose website or address is a college's .edu or a campus
  dining contractor's: Aramark, Sodexo, Chartwells, AVI, Parkhurst ...);
- "closest" only when nothing closer on that page is campus dining; up to 3 restaurants per page, then the
  independents within a 5-minute walk ("near");
- one kit per restaurant: its strongest fact, the biggest campus on a tie. Order: closest of a food (pizza, coffee ...),
  closest place to eat, closest independent of a food, closest independent place to eat, then "near".
- only places with a published email address in the Overture Maps record (`python3 outreach/kit_contacts.py` builds
  `outreach/kit-contacts.local.jsonl`, gitignored, never committed). Never guess or construct an address.
- and only an address that is plainly the restaurant's own. Overture's published emails are not all theirs: the
  Dec 25 check of the first 2,257 kits found a Roanoke TV station's address on two restaurants 1,700 miles apart, a
  Maine namesake's on a Dallas restaurant, the European Commission's, a newspaper's, TCBY's and an Aramark manager's.
  So an address is dropped when another place far away (or a nearby one with another name) publishes it too, or when
  its domain is not the restaurant's own website's and does not plainly carry its name; a personal mailbox (Gmail and
  the like) is kept only when no other place publishes it. The rules and their test cases are in kit_contacts.py.
  That left 1,912 of the 2,257; the tie and online-school rules below (Dec 25) leave 1,903.

**What a kit claims** (the owner, Dec 25: "3 of the best restaurants in every page are going to be marked for having
the best ratings, reviews, etc ... play to their emotions of pride and honor"). Savor Scout has no ratings or reviews,
so a kit never says "best" and never reads like an award. The pride is in the size of a true fact, in the page's own
numbers:
- the closest: "There are 62 coffee shops within a mile of DePaul University, and Broadway Cafe is the closest one to
  campus" (or "the closest independent one");
- for the others on a page, the exact rank: "the 2nd-closest", "the 3rd-closest", else "one of the 5 (10, 25, 50)
  closest". Ranks are counted on the campus rows (every place within the page's radius, chains and every location
  included, one row per business), not on a campus x cuisine page's own list, which puts local places first and one
  location per name and so can leave out a closer chain. On a tie (two places at one map pin, or a difference of a few
  feet) the worse place is the one said; a rank is said only in the closer half of the page's count; and where the
  rows can't give it exactly (Asian food, which is matched by type, or a place beyond the rows' 50 closest) the kit
  gives the count and the distance and no rank;
- no "closest" claim when another place it would beat is at the same map pin;
- no kits near an online school whose address in the campus data is an office (University of the People, Western
  Governors University, UMass Global): "a 2-minute walk from campus" would mislead.

**The kit email** (`emailFor` in `outreach/kits.js`; the owner: "the email is everything ... designed to be smart and
not read like scam"). Restaurants get "Congratulations, you've been selected" award emails all the time, and they end
with something to buy. This one is built to be the opposite:
- a named person says who he is and what Savor Scout is, in one line;
- one specific fact they can check, its size in the page's own count, and the public page that shows it, linked
  right after it;
- "We've marked it on our page:" and the page, linked right after the fact;
- "That's worth celebrating, so we made you two things to show it off, free. They're attached to this email:" the
  two things, named the owner's way (a badge for the website, to add and link to the page above; an image for social
  media, sized for a post and a story);
- "No one pays to be on Savor Scout, and there's nothing to sign up for or buy. If anything is wrong, just reply and
  I'll fix it.";
- the signature, the mailing address and the "reply stop" line. No deadline, inline image or tracking; one link, the
  page, with its own address as the link text; three attachments, about 370 KB in all (the badge PNG about 35 KB, the
  post and story JPEGs about 170 KB each), plain image files named after the restaurant
  (`broadway-cafe-savor-scout-badge.png`, `-post.jpg`, `-story.jpg`).
- never "congratulations", "award", "winner", "selected", "honored", "exclusive", "limited", "best", ratings or prices.
- after a build and before a day's sends, `node outreach/kits-audit.js` must end "no problems found": it checks every
  email against the page it links to (the count is on it, no place is printed closer than the claim allows, the
  distance, the label beside the restaurant's name, the one link, the attachments named, the words).

**Files**
- `scripts/data/kits.json`: the kits in send order (business names and street addresses only, no email addresses).
- `outreach/kit-contacts.local.jsonl`: the published address per place (local only).
- `outreach/kits.local.json`: `{"postal": "..."}`, the mailing address every kit email carries (local only).
- `outreach/kits-sent.jsonl`: what went out (kit id, date, sha256 of the address), committed.
- `outreach/kit-files/<campus>/<place>/`: a kit's three attachments, rendered for the send (local only, gitignored).

**Sending** (only once the owner approves; the gate, pacing and Gmail rules above all apply):
0. After the day's build, `node outreach/kits-audit.js` ends "no problems found"; if not, fix it before any send.
1. `node outreach/kits.js next 20` lists the next kits not yet sent, one per address. Read each address next to the
   restaurant's name before sending: skip (and note in kits-sent.jsonl as skipped) any that does not plainly belong
   to it.
2. `node outreach/kit-files.js <id> [<id> ...]` renders the attachments for the day's kits (after a local build) and
   prints each file's size and its reference, `sha256:<hash>:<absolute path>`. It exits 1 on any problem (wrong size,
   blank image, over 3 MB): send none of the kits it names until it ends clean.
3. `node outreach/kits.js email <id>` gives the subject, text and HTML; send it with `htmlBody` (see Rules) and the
   three files as `attachments`, each with its reference as `content`, its file name as `filename`, and `image/png`
   or `image/jpeg` as `mimeType` (never inline).
4. `node outreach/kits.js sent <id>` records it. Then pace before the next one.
- One email per restaurant, no follow-up. A "stop" reply, or any complaint: record it and never write to that address
  again; tell the owner.
- Unlike the editorial emails, every kit email carries the mailing address and a "reply stop" line (US CAN-SPAM),
  because this list runs to thousands: see "Rules" ("If volume ever grows past this hand-sized list, add both").
- Preview without sending: `node outreach/kits.js email <id> --sample` (placeholder mailing address).

**Measuring it** (GA4 and Search Console):
- badge clicks: GA4 referrals whose source is the restaurant's website (the badge link carries no tags, on purpose);
- the page label: visits to marked pages from the restaurant's own site or socials (GA4 referrals);
- badges placed: Search Console's Links report (top linking sites), some weeks after they go up.

## Volume, follow-ups and the safety gate (the owner's direction, Nov 24: "add the follow-up and go to 60 a day")

| Dates | Newsletters (8:47 am) | Journalists (10:43 am) | College pages (12:11 pm) | College pages (3:37 pm) | Emails a day |
|---|---|---|---|---|---|
| Nov 25-30 | none | 20 | 20 | none | 40 |
| Dec 1-8 | none | 20 | 20 | 20 (only if the gate passes) | 60 |
| Dec 9-13 | paused | paused | paused | paused | 0 |
| Dec 14-18 | up to 15 (10 new + newsletter follow-ups) | up to 6 (open requests only) | 20 | 20 (only if the gate passes) | up to 61 |
| Dec 19-31 | up to 15 | up to 6 | 10 | none | up to 31 (university offices close for winter break) |

**Since Dec 7 each run's number covers everything it sends:** the follow-ups still due first (any kind, oldest
first), then new emails with what is left. Follow-ups used to go out on top of the 60, and on Dec 7 that took the
day past what Gmail would accept (see "Gmail sending limits" below). Replies to people who wrote back don't count
toward the number.

- **The gate**, checked at the start of every run: `python outreach/outreach.py gate-window` gives a date;
  count the bounce notices since then, then `python outreach/outreach.py gate <count>`. Count only notices about a
  bad address: Gmail `from:(mailer-daemon OR postmaster) after:<that date> -"reached a limit for sending mail"
  -"Message blocked"`. Gmail's own limit and "Message blocked" notices are not bounces (see "Gmail sending limits"
  below). The gate fails at 3 or more bounces that are also 3% or more of the emails sent in that window (the last
  7 days, never before Nov 24, when sending switched to verified addresses). If it fails, or Google warns about
  the account (unusual activity), or anyone replies that it's spam or asks to stop: skip the 3:37 pm batch, cut
  every task to 10 a day, and tell the owner.
- **Follow-ups (one ever per person).** The owner's direction, Dec 7: "make sure to send more follow ups and not just
  send new ones every time." `python outreach/outreach.py followups-due` lists everyone owed one, oldest first: first
  email 7 or more days old, latest status still `sent`, no follow-up or bounce logged. Since Dec 13 each run takes
  its own kind: the college runs `followups-due --kind college`, the newsletter run `--kind newsletter`; journalists
  get none (cold journalist outreach stopped). Every run sends them before any new email, from the top of its list,
  up to its number. Open
  each original thread with `get_thread` and follow up only if nothing in it came from the person. An auto-reply
  (out of office, "we'll respond in X days", a holiday closure) is not a reply, so follow up anyway, unless it says
  they have left the role or are on long leave: then log `skipped` with that reason. Our own follow-up that Gmail
  refused, and Gmail's notice about it, don't count either. Reply in the same thread (Gmail `replyThreadId`,
  subject "Re: <original subject>", the address read from the thread, so no address is stored), with `htmlBody`
  as well as the plain body. College page:

```
Hi <same greeting>,

I wanted to make sure my earlier note reached you. If a link to the map of places to eat near <School> would help
readers of your "<page title>" page, here it is again: <campus URL>

And if it's not a fit, no problem at all.

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

  Journalist (the same link and offer as the first email; "piece" or "post" where that fits the outlet better):

```
Hi <same greeting>,

I wanted to make sure my earlier note reached you. If numbers on places to eat near <School> would help a future
story, every place near campus, closest first, is here: <the same link as the first email>

I'm happy to pull numbers for <the same offer as the first email> too. And if it's not a fit, no problem at all.

Best,
Charan Nukathoti (Savor Scout founder)
savorscout.net
```

  Then log it: `outreach.py page-log <slug> <page-url> followup "<date of the first email>"` for a college page,
  `outreach.py jour-log "<name>" "<outlet>" - followup "<date of the first email>"` for a journalist (name and
  outlet exactly as `followups-due` prints them). Nobody gets a third email unless they reply.

### Gmail sending limits (Dec 7)

On Dec 7, 81 emails went out (58 new, 23 follow-ups). Then about 45 more follow-ups were sent in parallel bursts of
7 to 12 within four minutes. Gmail blocked 11 of them as possible spam ("Message blocked", status 5.7.1, support
answer 69585) and refused 15 more ("You have reached a limit for sending mail. Your message was not sent."). The
owner: "You can stop for today and send tomorrow." Those 26 were taken back out of the logs, so `followups-due`
lists them again. Their threads now hold our refused copy and Gmail's notice; neither is a reply. Dec 6 had sent 66
with no trouble. Since then:

- **One at a time.** Each email goes in its own send call, and each call waits for the result of the one before.
- **A run never sends more than its number** in the table above, follow-ups included.
- **Before a run's first send**, search Gmail `from:mailer-daemon newer_than:12h ("reached a limit for sending
  mail" OR "Message blocked")`. If anything comes back, send nothing in this run and say so in the report.
- **After the run's first send, after every 5 sends and after the last**, run the same search with `newer_than:1h`.
  Log each email only once the check after it is clean, so an email Gmail refused is never logged. If a notice
  comes back: stop sending at once, for the rest of the day; leave the refused emails unlogged (a refused follow-up
  stays due, and a refused new email can be retried another day even though Gmail keeps a copy in Sent); tell the
  owner.
- **Gmail's notices are not bounces:** leave them out of the gate count.

#### Pacing: 3 to 5 minutes between any two emails (the owner, Dec 13)

"Space out email sends so Gmail's limits don't trip. Sends going out seconds apart are the likely cause. Add a real
wait between each send in every email routine, a few minutes rather than seconds." One at a time still meant
seconds apart, because each email went out as soon as the one before returned. Since Dec 14, every email from every
run (new emails, follow-ups and replies alike) goes out at least 3 minutes after the one before, with a random gap
of 3 to 5 minutes:

```
until python outreach/outreach.py pace --ok; do sleep 15; done     right before each send (returns within 5 minutes)
python outreach/outreach.py pace --sent                            right after each send returns
python outreach/outreach.py pace                                   when the last email went out, when the next may
```

- **The gap is shared by every run** (the state is `outreach/.pace.json`, local and gitignored), so the first
  email of the 12:11 pm run still waits if the journalist run sent one two minutes earlier.
- **Research and write the next email first, then wait, then send.** The wait runs in the foreground, so the run
  keeps going and another scheduled task can't start in the middle of it. Never skip the wait to save time.
- **Runs take longer, by design:** about 4 minutes an email, so 6 journalist answers take about 25 minutes, 15
  newsletter emails about an hour, and a 20-email college run 80 to 100 minutes. The 12:11 pm college run usually
  ends after 1:23 pm, so the daily social run starts when it finishes; that's fine, since it schedules posts for
  later days.
- The Gmail checks above stay exactly as they were (before the first send, after the first, after every 5 and
  after the last).

## The backlink playbook (owner's goal, Nov 21: average position ~5-6 by Feb-Mar; 40 emails a day)

Ranked by how likely someone is to say yes. Always: one personal email, the school's real number, no money, no link swaps.

1. **Resource and info pages that already list "places to eat near campus"** (the owner asked to keep doing this).
   University pages run by admissions/visitor centers, orientation, parent and family programs, student government,
   housing ("off-campus living"), and city/chamber/visitor-bureau "dining near the university" pages. Pitch: "your page
   lists places to eat near campus; ours is a free, always-current map of every one within a 10-minute walk", link the
   campus page. Highest yes-rate: it helps their readers and costs them one line. .edu links are the most valuable.
2. **Writers who already wrote about food near that campus** (journalist matches, student papers, local news,
   college-town food bloggers). Pitch a fresh number for a follow-up or an update to the old piece. *Cold pitches to
   journalists stopped on Dec 13 (the owner); local newsletter writers are pitched instead (see "Local newsletters").*
3. **Broken or outdated links**: on those resource pages, find dead links to closed restaurants or old guides and offer
   the campus page as the replacement. People fix broken things quickly.
4. **Unlinked mentions**: anyone who quotes our numbers or names Savor Scout without a link gets a short thank-you
   asking for the link. Near-certain yes. (Check monthly.)
5. **Data for list-makers**: sites that publish "best college towns", "best colleges for food" lists get our counts
   as a source (University Magazine is the model).
6. **Journalist requests** (HARO/Featured/Qwoted/Substack): only real fits, text answers only (see the rules above).
7. **Campus clubs and student guides**: food clubs, culinary clubs, international student orgs, freshman guides
   on club sites. Smaller links, friendly audience.

Never: paying, link exchanges, guest posts written for links, posing as anything but a student founder of a free site,
anything that needs photos or personal details.
