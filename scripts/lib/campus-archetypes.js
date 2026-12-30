/* What each kind of campus page is for.
 *
 * Until December 2026 all 1,700 campus pages were one page: the closest places
 * by straight line, the same six headings, the same four questions. But a
 * student with fifty minutes and a parking space, a student leaving a library
 * at midnight in Manhattan and a family on a campus tour are not asking the
 * same thing. Each kind of campus here has its own opening question, its own
 * order for the list and its own questions; lib/modules.js builds the sections
 * and lib/compose.js puts the page together, as for venues (lib/archetypes.js).
 *
 * What the pages do not claim: outlets, quiet, prices in dollars, term
 * calendars. None of the listings carry them.
 */
const M = require("./modules");
const { W, T, find, fmt, vary, cap } = M;
const { there, Cnt, closest, lateOne, only, at, dist } = require("./archetypes");

const There = (x) => cap(there(x));
/* The longest heading that is still one or two lines on a phone. */
const h1 = (x, ...tails) => {
  const tries = tails.map((t) => t.replace("{}", x.full));
  return tries.find((t) => t.length <= 78) || tries[tries.length - 1];
};
const sunNight = (p) => !!(p.till && p.till[6] !== null && p.till[6] >= 80);
const pctInd = (x) => Math.round((100 * x.A.ind) / Math.max(1, x.A.n));
const byCar = (x) => (x.car ? "by car, without traffic" : "on foot, along real paths and streets");
const edge = (x) => (x.A.edge ? "Walks are timed from the edge of campus, not its middle." : "");
/* The kitchens the homecoming page names first; wing and chicken counters join them only in its list. */
const KITCHEN = (p) => /^(Soul food|Southern|Barbecue|Cajun & Creole|Caribbean)$/.test(p.c) || /\b(soul food|southern|creole|jamaican)\b/i.test(p.n);
const SOUTHERN = (p) => /^(Soul food|Southern|Barbecue|Cajun & Creole|Caribbean|Wings|Chicken)$/.test(p.c) || /\b(soul food|southern|creole|jamaican)\b/i.test(p.n);
const LIGHT = (p) => /^(Salad|Health food|Poke|Açaí bowls|Soup|Mediterranean|Vietnamese|Japanese|Falafel|Wraps|Deli|Sandwiches)$/.test(p.c);

/* Sections several kinds share. Each takes its own heading, so two kinds never print the same one. */
const cafes = (h, intro) => ["short", { k: "cafe", h, w: (p) => p.coffee && (p.wifi || M.T.most(84)(p)), need: 2, n: 7, late: true, intro: intro || "Each of these lists Wi-Fi or stays open to 9 PM or later most nights. Nobody publishes how many outlets there are, so go early to find out." }];
const cheap = (h, intro) => ["short", { h, w: W.cheap, n: 8, intro: intro || "Counter service, or a place that marks itself $. We cannot read most menus, so treat this as where to look, not a price promise." }];
const family = (h, intro) => ["short", { k: "nice", h, w: (p) => p.nice || (p.sit && p.books), local: true, n: 6, intro }];
const late = (h, q = 92, intro) => ["short", { h, w: W.any, t: T.late(q), late: true, n: 8, intro }];

const CAMPUS = {
  /* ---- two-year colleges people drive to ---- */
  commuter: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Quick Lunch Between Classes", "Drive-Thrus and Quick Lunches", "Quick Lunches", "Between Classes"],
    h1: (x) => h1(x, "Restaurants near {}, between class and work", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`You parked once, you have fifty minutes, and there is a shift after this. ${There(x)}, ${byCar(x)}.`,
      `Lunch here is a race between the end of one class and the start of the next, or of work. ${There(x)}, ${byCar(x)}.`,
      `Most people drive to ${x.who}, so the useful question is what you can reach and eat without losing your parking space for an hour. ${There(x)}.`]), closest(x, W.quick, "counter")),
    pick: (x) => ({ ask: vary(x, "a", ["Class again at one. What's fast?", "Fifty minutes and no lunch?", "Eating between class and a shift?"]), w: W.quick, t: T.lunch, alt: { w: W.quick }, craving: "quick cheap lunch", btn: (m) => `Pick one quick lunch within ${m} min of ${x.ref}`,
      chips: [["Drive-thru", "drive-thru"], ["Coffee", "coffee"], ["Something lighter", "salad or grain bowl"], ["Dinner after a night class", "dinner open late"]] }),
    strip: { h: "Before the first class, between two, after the last", items: [at.early("Before an 8 AM", "Coffee or breakfast, open by 7:30"), at.quick("Between classes", "Order at a counter, back in the lot"), at.late("After a night class", "Open to 10 PM or later", { to: 88 })] },
    body: [["need", { h: "What fits in the gap you have", names: { quick: "Under half an hour", sit: "No class until later", coffee: "Coffee and something in a bag", sweet: "Because the exam is over", rest: "Also open" }, intro: "Each one shows the trip one way. Double it before you decide." }],
      ["short", { h: "Without getting out of the car", w: W.dt, intro: "Confirmed drive-thrus, nearest first." }], cheap("When the budget is what's left after gas"), late("After work, before homework", 88), ["map", { h: "Where the food is from the parking lots" }], ["cravings", { h: "Tired of the same three places? Everything else nearby" }]],
    faqH: "Questions between classes",
    faq: [["What is the quickest lunch near campus?", "quick"], ["Is there a drive-thru close by?", "dt"], ["Where is the nearest coffee?", "coffee"], ["What is open after a night class?", "late"], ["Where is a cheap meal nearby?", "cheap"], ["Can I walk to food, or do I need the car?", "walk"]],
    d: "Quick lunches between classes, drive-thrus, and food after a night class.",
    guides: ["quick-lunch", "on-a-budget", "after-a-shift"],
  },
  /* ---- two-year colleges you can walk out of ---- */
  citycollege: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Lunch You Can Walk To", "Lunch on Foot"],
    h1: (x) => h1(x, "Restaurants near {}, for lunch on foot", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`A break at ${x.who} is long enough to leave the building if you know where you are going. ${There(x)}.`, `No car, no meal plan, forty minutes. That is lunch at ${x.who}, and ${there(x)}.`]), edge(x)),
    pick: (x) => ({ ask: vary(x, "a", ["Break before the next class?", "Lunch, on foot, now?"]), w: W.quick, t: T.lunch, alt: { w: W.any }, craving: "cheap lunch near me", btn: (m) => `Pick one lunch within ${m} min of ${x.ref}`,
      chips: [["Coffee", "coffee"], ["Halal", "halal"], ["Something hot", "soup or noodles"], ["Dinner after class", "dinner open late"]] }),
    strip: { h: "On the way in, on a break, on the way home", items: [at.early("On the way in", "Open before a morning class", { by: 32 }), at.quick("On a break", "Counter service, closest first", { t: T.lunch }), at.late("On the way home", "After an evening class", { to: 88 })] },
    body: [["min", { h: "How far you can get and still be back", intro: "Minutes on foot, one way. Ten minutes each way leaves half an hour to eat out of a fifty-minute gap." }], cheap("Counters and other cheap ways to eat"), ["streets", { h: "The blocks students end up on" }], cafes("A table and a laptop"), ["cravings", { h: "What the neighborhood cooks" }], late("Evening classes let out hungry", 88)],
    faqH: "Asked on a break",
    faq: [["How many places can I walk to?", "walk"], ["Where is a cheap lunch?", "cheap"], ["Where can I get breakfast before class?", "breakfast"], ["What is open after evening classes?", "late"], ["Are there local places, not chains?", "local"]],
    d: "Lunch you can walk to and back from in one break, and dinner after class.",
    guides: ["quick-lunch", "on-a-budget", "eating-alone"],
  },
  /* ---- four-year campuses in the thick of a city ---- */
  urban: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Late Night, Cafés, Cheap Eats", "Late Night and Cheap Eats", "Who's Open Late", "Open Late"],
    h1: (x) => h1(x, "Restaurants near {}, by who is open latest", "Restaurants near {}, latest first", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`Finding food near ${x.who} is easy. Finding food at 11:40 on a Tuesday is the hard part. ${There(x)}, and this page sorts them by who is still serving.`,
      `With this many doors around ${x.who} the list is not the problem; the hour is. ${There(x)}.`, `${There(x)} of ${x.who}, which is too many to scroll. Start with what time it is.`]), lateOne(x)),
    pick: (x) => ({ ask: vary(x, "a", ["Library just closed and you haven't eaten?", "It's late. What's still open?", "Nothing since noon, and it's late?"]), w: W.any, t: T.late(96), local: true, alt: { w: W.any, t: T.late(92) }, when: "late", craving: "food open late", btn: (m) => `Pick one open late within ${m} min of ${x.ref}`,
      chips: [["Coffee and a table", "coffee shop"], ["Under-the-radar local", "independent local restaurant"], ["Ramen", "ramen"], ["Dinner with family", "nice sit-down dinner"]] }),
    strip: { h: "Nine in the morning, one in the afternoon, midnight", items: [at.early("Before a 9 AM", "Coffee and something to hold", { by: 30 }), at.quick("Between lectures", "Order, eat, be back in 40 minutes", { t: T.lunch }), at.late("After midnight", "Posted open to midnight or later", { to: 96 })] },
    body: [["clock", { h: "The list, latest closing first", intro: "Closing times are the ones each place posts for its latest night. Kitchens can stop half an hour before." }], cafes("Cafés for the long haul"), cheap("Cheap, close and quick"), ["streets", { h: "Three streets that do most of the work" }], family("When someone else is paying"), ["cravings", { h: "Counted by craving" }]],
    faqH: "What people ask around here",
    faq: [["What is open late near campus?", "late"], ["Is anything open 24 hours?", "h24"], ["Where can I eat cheaply?", "cheap"], ["Which cafés open early?", "coffeeEarly"], ["Where should I take visiting parents?", "nice"], ["How many places are a short walk away?", "walk"]],
    d: "Sorted by who is still open, plus cafés and cheap counters.",
    guides: ["late-night", "finals-week", "on-a-budget"],
  },
  /* ---- schools whose Saturdays belong to football ---- */
  football: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Game Days, Late Nights, Sundays", "Game Day to Sunday Brunch", "Game Day and After", "Game Days"],
    h1: (x) => h1(x, "Restaurants near {}: game days and all the others", "Restaurants near {}, game day or not", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`A home Saturday turns lunch near ${x.who} into a contact sport. The rest of the year, what matters is what is close and open late. ${There(x)}.`, `Two towns share this spot: the one with a home game, where every table is gone by ten, and the one the rest of the year. ${There(x)}.`]), edge(x)),
    pick: (x) => ({ ask: vary(x, "a", ["Everyone's in town. Where do you eat?", "Kickoff is hours away. Now what?"]), w: W.sit, t: T.by(46), alt: { w: W.sit }, craving: "casual sit-down meal for a group", btn: (m) => `Pick one table within ${m} min of ${x.ref}`,
      chips: [["Wings", "wings"], ["Breakfast before a noon kickoff", "breakfast"], ["Late night", "food open late"], ["Just coffee", "coffee"]] }),
    strip: { h: "Saturday morning, Saturday night, Sunday", items: [at.early("Before a noon kickoff", "Open by 8, before the streets close", { by: 32 }), at.late("After a night game", "Still open at 11 or later"), { at: "Sunday, recovering", say: "Posted open on Sundays", w: W.sit, t: T.sun }] },
    body: [["street", { h: "Street by street around campus", intro: "Pick a street rather than a restaurant: if the first door has an hour's wait, try the next one." }], ["short", { h: "Room for the whole tailgate", w: W.big, local: true, intro: "These book tables or seat a hundred or more. For a home weekend, book as soon as the kickoff time is announced." }], late("A Tuesday at 11 PM"), cafes("Where to study when the library is full"), cheap("On a student budget"), ["map", { h: "Campus and the food around it" }]],
    faqH: "Home weekends and ordinary weeks",
    faq: [["Where can a big group eat on a game weekend?", "group"], ["What is open late near campus?", "late"], ["Can I walk to food from campus?", "walk"], ["Where is breakfast before an early kickoff?", "breakfast"], ["Is everything open on Sunday?", "sunday"], ["Where do students eat cheaply?", "cheap"]],
    d: "Tables for a home weekend, who is open late, and Sunday the morning after.",
    guides: ["watching-the-game", "big-group", "late-night"],
  },
  /* ---- historically Black colleges and universities ---- */
  hbcu: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Homecoming, Late Night, Sunday Dinner", "Homecoming to Sunday Dinner", "Homecoming and After", "Homecoming"],
    h1: (x) => h1(x, "Restaurants near {}, from homecoming to a Tuesday", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`Homecoming at ${x.who} means twenty people, three generations and one table. A Tuesday means something open after class. This page is for both. ${There(x)}.`, `Alumni in town for homecoming and students who live here every week want different things from the same few streets. Around ${x.who}, ${there(x)}.`]), closest(x, KITCHEN, "Southern, barbecue or Caribbean kitchen", { food: false })),
    pick: (x) => ({ ask: vary(x, "a", ["Everybody's back in town. Where to?", "Family visiting this weekend?"]), w: KITCHEN, alt: { w: W.sit }, craving: "soul food or barbecue", btn: (m) => `Pick one good plate within ${m} min of ${x.ref}`,
      chips: [["Wings", "wings"], ["Late night", "food open late"], ["Sunday brunch", "brunch"], ["Coffee", "coffee"]] }),
    strip: { h: "Homecoming, a weeknight, Sunday after church", items: [{ at: "Homecoming crowd", say: "Books tables, or has the room", w: W.big, or: { w: W.share } }, at.late("A weeknight after class", "Open to 10 PM or later", { to: 88 }), { at: "Sunday dinner", say: "Posted open on Sundays", w: W.sit, t: T.sun }] },
    body: [["short", { k: "soul", h: "Southern, barbecue, Caribbean and chicken", w: SOUTHERN, n: 10, need: 2, intro: "By what each place calls itself, nearest first." }], ["min", { h: "Everything else open nearby", intro: "Nearest first." }], ["short", { h: "A long table for the family", w: W.big, local: true }], late("Late, after a step show or a study group"), ["short", { h: "Independent, and close", w: W.local, n: 8, intro: (x) => `${pctInd(x)}% of the open places within ${x.base} are not chains.` }], ["map", { h: "The neighborhood around campus" }]],
    faqH: "Visiting, or here every week",
    faq: [["Where can a large family sit down together?", "group"], ["What is open late near campus?", "late"], ["Is everything open on Sunday?", "sunday"], ["Which local places are closest?", "local"], ["Can I walk to food from campus?", "walk"]],
    d: "Tables for homecoming, Southern and barbecue kitchens, and weeknights.",
    guides: ["big-group", "celebrating", "late-night"],
  },
  /* ---- art, music, design and culinary schools ---- */
  arts: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Open After Studio and Rehearsal", "Open After Rehearsal", "Open Late"],
    h1: (x) => h1(x, "Restaurants near {}, after studio lets out", "Restaurants near {}"),
    lede: (x) => only(`Studio, rehearsal and service all end when they end, and never at dinnertime. ${There(x)}.`, lateOne(x)),
    pick: (x) => ({ ask: "Just got out, and it's past ten?", w: W.any, t: T.late(92), local: true, when: "late", craving: "food open late", btn: (m) => `Pick one still open within ${m} min of ${x.ref}`, chips: [["Coffee and a big table", "coffee shop"], ["Cheap noodles", "noodles"], ["Somewhere independent", "independent local restaurant"], ["After the show", "dessert open late"]] }),
    strip: { h: "Before critique, mid-project, after the show", items: [at.early("Before a morning critique", "Coffee, open by 8", { by: 32 }), at.quick("Mid-project", "Twenty minutes, hands still dirty"), at.late("After the show", "Open to 11 PM or later")] },
    body: [["clock", { h: "Who is still open when you finally stop", intro: "Latest posted closing time first." }], ["short", { h: "Not a chain", w: W.local, n: 10, intro: (x) => `${M.indep(x)} Sit-down ones, nearest first:` }], cafes("Cafés to draw, read or score in"), cheap("Money went on materials"), family("After the recital, with family"), ["cravings", { h: "By what you want to eat" }]],
    faqH: "Asked after rehearsal",
    faq: [["What is open after 11 PM?", "late"], ["Which cafés are close?", "coffee"], ["Where are the independent places?", "local"], ["Where can I eat cheaply?", "cheap"], ["Where should I take family after a show?", "nice"]],
    d: "Who is open after studio or rehearsal, independents, and cafés to work in.",
    guides: ["late-night", "on-a-budget", "eating-alone"],
  },
  /* ---- medical and health schools ---- */
  grad: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["For Long Shifts and Short Breaks", "Long Shifts, Short Breaks", "Short Breaks"],
    h1: (x) => h1(x, "Restaurants near {}, for long shifts and short breaks", "Restaurants near {}"),
    lede: (x) => only(`The schedule at ${x.who} was not designed around meals: an early clinical, a twenty-minute break, a class that ends at nine. ${There(x)}.`, closest(x, W.quick, "counter")),
    pick: (x) => ({ ask: "Twenty minutes until you're needed again?", w: W.quick, alt: { w: W.any }, craving: "quick healthy lunch", btn: (m) => `Pick one quick meal within ${m} min of ${x.ref}`, chips: [["Coffee", "coffee"], ["Something light", "salad or soup"], ["Open now, very late", "food open 24 hours"], ["A real dinner", "sit-down dinner"]] }),
    strip: { h: "Before clinicals, on a break, after a late one", items: [at.early("Before clinicals", "Open by 6:30", { by: 26 }), at.quick("On a break", "Counter service, closest first"), at.late("After a late one", "Open to 11 PM or later")] },
    body: [["table", { h: "Can you get there, eat and be back?", cols: ["what", "back", "opens", "shuts"], max: 30, intro: "The time column is the trip both ways plus 25 minutes to eat." }], ["short", { k: "light", h: "Lighter than another burger", w: LIGHT, n: 8 }], ["short", { h: "Around the clock", w: W.any, t: T.h24, need: 1 }], cafes("Coffee with somewhere to read"), family("When the exam is finally over"), ["map", { h: "What is around the buildings" }]],
    faqH: "Between commitments",
    faq: [["What is the fastest meal near campus?", "quick"], ["Is anything open 24 hours?", "h24"], ["What opens before 7 AM?", "early"], ["What is still open at 11 PM?", "late"], ["Where is coffee close by?", "coffee"]],
    d: "Meals that fit a short break, what opens before an early clinical and who stays open late.",
    guides: ["quick-lunch", "after-a-shift", "eating-healthy"],
  },
  /* ---- engineering and technical schools ---- */
  tech: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Problem-Set Hours", "Open Late for Problem Sets", "Open Late"],
    h1: (x) => h1(x, "Restaurants near {}, for problem-set hours", "Restaurants near {}"),
    lede: (x) => only(`The set is due at eight, it is ten past eleven, and the dining hall closed hours ago. ${There(x)}.`, lateOne(x)),
    pick: (x) => ({ ask: "Due tomorrow, and nobody has eaten?", w: W.any, t: T.late(92), local: true, when: "late", craving: "food open late", btn: (m) => `Pick one open late within ${m} min of ${x.ref}`, chips: [["Pizza for the group", "pizza"], ["Coffee", "coffee"], ["Noodles", "noodles"], ["A real lunch", "sit-down lunch"]] }),
    strip: { h: "Three times you will need this", items: [at.early("Morning lab", "Open by 7:30"), at.quick("Forty minutes between lectures", "Counter service, closest first"), at.late("The night before it's due", "Open to midnight or later", { to: 96 })] },
    body: [["table", { h: "Compared: trip, food, closing time", cols: ["what", "go", "opens", "shuts"], max: 32, intro: "Nearest first. Closing times are posted ones; kitchens can stop earlier." }], late("Open past eleven", 92), cafes("Coffee and somewhere to sit"), ["short", { h: "Feeds a project team", w: W.share, n: 8, intro: "Pizza, barbecue, dumplings: food that splits." }], cheap("Least money, least time"), ["map", { h: "Which way out of campus" }]],
    faqH: "Practical questions",
    faq: [["What is open past 11 PM?", "late"], ["Is anything open around the clock?", "h24"], ["How far do I have to walk?", "walk"], ["Where is a cheap meal?", "cheap"], ["Which coffee is closest?", "coffee"]],
    d: "Who is open late, what a project team can split, and the trip in minutes.",
    guides: ["finals-week", "late-night", "quick-lunch"],
  },
  /* ---- college towns ---- */
  town: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Downtown, Late Night, Parents Weekend", "Downtown and Parents Weekend", "Late Night to Sunday", "Late and Sunday", "Open Late"],
    h1: (x) => h1(x, `Restaurants near {}, the ${x.town} edition`, "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`${x.town} is small enough that you will learn its food in a month. This is the shortcut. ${There(x)}.`, `In a town like ${x.town} two things catch people out: what closes early, and what fills up on parents weekend. ${There(x)}.`,
      `Everybody at ${x.who} eats on the same few streets. ${There(x)}, and they do not all keep the hours you would guess.`]), edge(x)),
    pick: (x) => ({ ask: vary(x, "a", ["Sick of the dining hall?", "Same place again tonight?", "Family in town?"]), w: W.sit, local: true, craving: "local sit-down dinner", btn: (m) => `Pick one in ${x.town.length <= 14 ? x.town : "town"} within ${m} min of ${x.ref}`,
      chips: [["Late night", "food open late"], ["Breakfast", "breakfast"], ["Pizza", "pizza"], ["Parents are paying", "nice sit-down dinner"]] }),
    strip: { h: "Friday night, Sunday night, and the morning in between", items: [at.late("Friday, late", "Open to 11 PM or later"), at.early("Saturday morning", "Breakfast, open by 8:30", { by: 34 }), { at: "Sunday night", say: "When half of a small town is closed", w: W.any, t: sunNight, when: "late", none: "Nothing here posts hours past 8 on a Sunday. Shop on Saturday, or call around before you go out." }] },
    body: [["street", { h: "Street by street", intro: "Park or walk once and choose on the sidewalk." }], late("When the dining hall is dark"), family("Parents weekend: book now", "Tables you can reserve, or a step up from the usual. In a small town these go first."), ["short", { h: "Not another chain", w: W.local, n: 8 }], cheap("Down to the last twenty"), ["map", { h: "Campus, and which way the food is" }]],
    faqH: "Small-town questions",
    faq: [["Is anything open late?", "late"], ["What is open on Sunday?", "sunday"], ["Where should visiting parents book?", "nice"], ["Can I walk downtown from campus?", "walk"], ["Where do I get breakfast?", "breakfast"], ["Which places are local?", "local"]],
    d: "Street by street: who is open late, who shuts Sunday, where to book.",
    guides: ["friends-visiting", "late-night", "sunday-night"],
  },
  /* ---- campuses with little around them ---- */
  rural: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["What's Open, and When", "What's Open"],
    h1: (x) => h1(x, "Restaurants near {}: the short list, with hours", "Restaurants near {}, the short list", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`There is no strip of restaurants outside ${x.who}, so the thing worth knowing is what is actually open. ${There(x)}, ${byCar(x)}.`, `Out here you do not browse, you check the hours and go. Around ${x.who}, ${there(x)}, ${byCar(x)}.`]), closest(x, W.sit, "table")),
    pick: (x) => ({ ask: vary(x, "a", ["Not the dining hall. What else is there?", "Hungry, with a car and not many choices?"]), w: W.any, t: T.known, craving: "good casual food", btn: (m) => `Pick one within ${m} min of ${x.ref}`, chips: [["Pizza", "pizza"], ["Breakfast", "breakfast"], ["Coffee", "coffee"], ["Worth a longer drive", "best dinner worth a drive"]] }),
    strip: { h: "Three times it is easy to get stuck", items: [at.early("Early, before a drive", "Open by 8", { by: 32 }), at.late("After nine on a weekend", "Open to 10 PM or later on Friday or Saturday", { to: 88 }), { at: "Sunday night", say: "Posted open to 8 PM or later", w: W.any, t: sunNight, when: "late", none: "Nothing here posts hours past 8 on a Sunday, so eat early or plan on the dining hall." }] },
    body: [["min", { h: "All of it, nearest first", intro: "With so few, one closed kitchen changes the plan. Check the hours on the line, then call if it is a drive." }], family("Move-in day or graduation", "When family is here and the dining hall will not do."), ["short", { h: "Food without leaving the car", w: W.dt }], ["cravings", { h: "What kinds of food there are" }], ["map", { h: "Where it is from campus" }]],
    faqH: "Living out here",
    faq: [["Is anything within walking distance?", "walk"], ["What is open on Sundays?", "sunday"], ["Is there anything late at night?", "late"], ["Where can family sit down together?", "sit"], ["Where is the nearest coffee?", "coffee"], ["Is there a drive-thru?", "dt"]],
    d: "The short list with posted hours, Sundays, and where family can sit down.",
    guides: ["road-trip", "sunday-night", "friends-visiting"],
  },
  /* ---- 10,000 students and up, in a city or suburb ---- */
  big: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Which Side of Campus to Leave By", "By Side of Campus", "Every Side"],
    h1: (x) => h1(x, "Restaurants near {}, by side of campus", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`On a campus this size, the best place to eat is the one on your side of it. ${There(x)}.`, `Walking across ${x.who} can take longer than eating. So start with where you are standing: ${there(x)}.`, `Ask three people where to eat near ${x.who} and you will get three different edges of campus. ${There(x)}.`]), edge(x)),
    pick: (x) => ({ ask: vary(x, "a", ["Which way are you walking out?", "An hour free and off campus?", "Done with the food court?"]), w: W.quick, t: T.lunch, local: true, alt: { w: W.any }, craving: "good lunch near campus", btn: (m) => `Pick one within ${m} min of ${x.ref}`,
      chips: [["Coffee", "coffee"], ["Bowls", "poke or grain bowl"], ["Tacos", "tacos"], ["Dinner, open late", "dinner open late"]] }),
    strip: { h: "Early lecture, long lunch, late lab", items: [at.early("Early lecture", "Open by 7:30"), at.quick("A gap at lunch", "Counter service, closest first", { t: T.lunch, local: true }), at.late("Late lab", "Open to 11 PM or later")] },
    body: [["side", { h: "North, south, east or west?", intro: "Sorted by the side you walk or drive out of, the fullest side first." }], cafes("Off-campus tables to work at"), cheap("Quick and cheap"), late("After the last class"), family("Graduation, or parents in town"), ["cravings", { h: "The spread, counted" }]],
    faqH: "Off-campus questions",
    faq: [["How far is the nearest food off campus?", "walk"], ["What is quick between classes?", "quick"], ["What stays open late?", "late"], ["Where are the cafés?", "coffee"], ["Where can I take my parents?", "nice"], ["Is it all chains?", "local"]],
    d: "Sorted by side of campus, with quick lunches and who is open late.",
    guides: ["quick-lunch", "finals-week", "on-a-budget"],
  },
  /* ---- smaller private colleges, where the search is often a visitor's ---- */
  visit: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["For a Tour or Family Weekend", "Tours and Family Weekend", "For a Campus Visit", "For a Visit"],
    h1: (x) => h1(x, "Restaurants near {} for a campus visit", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`In town for a tour, a move-in or a family weekend at ${x.who}? You want one good table, close, that will still be serving. ${There(x)}.`, `Visiting ${x.who} usually leaves one meal to get right. ${There(x)}.`,
      `The tour ends at noon and everyone is hungry. Near ${x.who}, ${there(x)}.`, `Whether you are visiting for a day or here for four years, the first question is the same: what is close and any good? ${There(x)}.`]), closest(x, W.local, "independent sit-down place"), edge(x)),
    pick: (x) => ({ ask: vary(x, "a", ["Tour's over. Where's lunch?", "One meal with your student. Where?", "Visiting for the day?"]), w: W.sit, local: true, t: T.known, alt: { w: W.sit }, craving: "nice sit-down lunch", btn: (m) => `Pick one good table within ${m} min of ${x.ref}`,
      chips: [["Coffee first", "coffee"], ["With younger kids", "family-friendly restaurant"], ["Dinner tonight", "nice dinner"], ["Quick before the drive", "quick lunch"]] }),
    strip: { h: "Before the tour, after the tour, before the drive home", items: [at.early("Before a 9 AM session", "Coffee or breakfast nearby", { by: 33 }), at.sit("After the tour", "Lunch with time to talk it over", { t: T.lunch }), at.quick("Before the drive home", "Something quick, or a drive-thru")] },
    body: [["short", { k: "sit", h: "Tables worth sitting down for", w: (p) => p.nice || (p.sit && !p.chain), n: 10, need: 3, intro: "Sit-down places, independents first, nearest to campus." }], ["min", { h: "Everything open around campus" }], cafes("A café for the student in the family"), ["short", { h: "Younger brother or sister along?", w: W.kids, n: 6 }], late("After you have gone home, and they are still up", 92), ["map", { h: "Getting your bearings" }]],
    faqH: "Visiting questions",
    faq: [["Where should we eat after a campus tour?", "sit"], ["Is there anywhere nice for family weekend?", "nice"], ["Can we walk from campus?", "walk"], ["Where is breakfast before a morning session?", "breakfast"], ["Is anything open late for students?", "late"], ["What is open on Sunday?", "sunday"]],
    d: "One good table for a tour or family weekend, and coffee before a session.",
    guides: ["friends-visiting", "with-teenagers", "graduation"],
  },
  /* ---- the public and mid-size rest ---- */
  regional: {
    noun: "campus", label: "Campus", grounds: "campus",
    hook: ["Lunch, Night Class, Weekend", "Between Class, Work and Home", "Lunch to Late", "Hours and Trips"],
    h1: (x) => h1(x, "Restaurants near {}, for the week you actually have", "Restaurants near {}"),
    lede: (x) => only(vary(x, "l", [`Some people at ${x.who} live here and some drive in twice a week. Both need lunch. ${There(x)}.`, `Class, work, home, repeat: food near ${x.who} has to fit in between. ${There(x)}.`, `A normal week at ${x.who} has a rushed lunch, a late class and one evening when you can sit down. ${There(x)}.`]), closest(x, W.sit, "sit-down place")),
    pick: (x) => ({ ask: vary(x, "a", ["What's good that's near campus?", "Rushed lunch, or a proper one?", "Nobody packed lunch?"]), w: W.any, t: T.lunch, local: true, alt: { w: W.any }, craving: "casual lunch", btn: (m) => `Pick one within ${m} min of ${x.ref}`, chips: [["Drive-thru", "drive-thru"], ["Coffee", "coffee"], ["Sit-down dinner", "sit-down dinner"], ["Late", "food open late"]] }),
    strip: { h: "A rushed lunch, a night class, a free evening", items: [at.quick("Rushed lunch", "Counter service, closest first", { t: T.lunch }), at.late("After a night class", "Open to 10 PM or later", { to: 88 }), at.sit("A free evening", "A table, somewhere local")] },
    body: [["need", { h: "Choose by the time you have", names: { quick: "In a hurry", sit: "An evening off", coffee: "Coffee, breakfast, homework", sweet: "Dessert", rest: "The rest" } }], ["short", { h: "Local places first", w: W.local, n: 8, intro: (x) => `${M.indep(x)}` }], late("Open past ten", 88), cheap("Easy on the wallet"), ["short", { h: "Through the window and gone", w: W.dt }], ["map", { h: "What is where" }]],
    faqH: "Day-to-day questions",
    faq: [["What is the nearest quick lunch?", "quick"], ["What is open after an evening class?", "late"], ["Is there anywhere to sit down with friends?", "sit"], ["Where is the closest coffee?", "coffee"], ["Can I walk, or is it a drive?", "walk"], ["Is there a drive-thru?", "dt"]],
    d: "Rushed lunches, food after a night class and one good table.",
    guides: ["quick-lunch", "after-a-shift", "catching-up"],
  },
};

/* ---- which kind a campus is --------------------------------------------------- */
const plain = (n) => n.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
/* HBCUs as designated under the Higher Education Act, matched by name. */
const HBCU = new Set(`Alabama A & M University|Alabama State University|Albany State University|Alcorn State University|Allen University|Arkansas Baptist College|Benedict College|Bennett College|Bethune-Cookman University|Bishop State Community College|Bluefield State University|Bluefield State College|Bowie State University|Central State University|Claflin University|Clark Atlanta University|Coahoma Community College|Coppin State University|Delaware State University|Denmark Technical College|Dillard University|Edward Waters University|Elizabeth City State University|Fayetteville State University|Fisk University|Florida Agricultural and Mechanical University|Florida Memorial University|Fort Valley State University|Gadsden State Community College|Grambling State University|Hampton University|Harris-Stowe State University|Howard University|Huston-Tillotson University|J. F. Drake State Community and Technical College|Jackson State University|Jarvis Christian University|Johnson C Smith University|Kentucky State University|Lane College|Langston University|Lawson State Community College|Le Moyne-Owen College|LeMoyne-Owen College|Lincoln University|Livingstone College|Meharry Medical College|Miles College|Mississippi Valley State University|Morehouse College|Morehouse School of Medicine|Morgan State University|Morris College|Norfolk State University|North Carolina A & T State University|North Carolina Central University|Oakwood University|Paine College|Paul Quinn College|Philander Smith University|Prairie View A & M University|Rust College|Saint Augustine's University|Savannah State University|Shaw University|Shelton State Community College|South Carolina State University|Southern University and A & M College|Southern University at New Orleans|Southern University at Shreveport|Southwestern Christian College|Spelman College|St Philip's College|Stillman College|Talladega College|Tennessee State University|Texas College|Texas Southern University|Tougaloo College|Trenholm State Community College|Tuskegee University|University of Arkansas at Pine Bluff|University of Maryland Eastern Shore|University of the District of Columbia|University of the Virgin Islands|Virginia State University|Virginia Union University|Virginia University of Lynchburg|Voorhees University|West Virginia State University|Wilberforce University|Wiley University|Winston-Salem State University|Xavier University of Louisiana`.split("|").map((n) => plain(n)));
/* Two-year colleges with a general enrollment that hold the designation keep the commuter page. */
const TWO_YEAR = (c) => (c.lv || 4) === 2 || /community college|junior college|technical college|city colleges of/i.test(c.ipeds || c.n);
/* Conference schools whose own football stadium is a walk from campus. */
const FOOTBALL = /^(university-of-(illinois-urbana-champaign|iowa|maryland-college-park|michigan-ann-arbor|minnesota-twin-cities|nebraska-lincoln|oregon|southern-california|washington-seattle-campus|wisconsin-madison|alabama|arkansas|florida|georgia|kentucky|mississippi|missouri-columbia|oklahoma-norman-campus|south-carolina-columbia|arizona|cincinnati-main-campus|colorado-boulder|houston|kansas|utah|central-florida|california-berkeley|louisville|north-carolina-at-chapel-hill|notre-dame|virginia-main-campus)|the-university-of-(texas-at-austin|tennessee-knoxville|alabama)|indiana-university-bloomington|michigan-state-university|northwestern-university|ohio-state-university-main-campus|pennsylvania-state-university-main-campus|pennsylvania-state-university-university-park|purdue-university-main-campus|rutgers-university-new-brunswick|auburn-university|louisiana-state-university-and-agricultural-and-mechanical-college|mississippi-state-university|texas-a-and-m-university-college-station|vanderbilt-university|arizona-state-university-(campus-immersion|tempe)|baylor-university|brigham-young-university|iowa-state-university|kansas-state-university|oklahoma-state-university-main-campus|texas-christian-university|texas-tech-university|west-virginia-university|boston-college|clemson-university|duke-university|florida-state-university|north-carolina-state-university-at-raleigh|southern-methodist-university|stanford-university|syracuse-university|virginia-polytechnic-institute-and-state-university|wake-forest-university|georgia-institute-of-technology-main-campus)$/;
const ARTS = /\b(school of the arts|college of art|art and design|art center|college of the arts|institute of the arts|college of music|school of music|college of design|school of design|fashion institute|culinary institute|conservatory|institute college of art)\b/i;
const GRAD = /\b(medical campus|health science|health sciences|medical academy|college of nursing|school of medicine)\b/i;
const TECH = /\b(institute of technology|polytechnic|school of mines|caltech|politecnica)\b/i;
const ONLY_TECH = /^(california-polytechnic|california-state-polytechnic|florida-polytechnic|suny-polytechnic)/;

/* Community colleges the survey files under four-year schools because they grant a few bachelor's degrees. */
const COMMUTES = new RegExp(`^(${["bakersfield", "bellevue", "brazosport", "broward", "clark", "clark-state", "columbia-basin", "crafton-hills", "cypress", "dallas", "daytona-state", "del-mar",
  "eastern-florida-state", "edmonds", "florida-southwestern-state", "foothill", "fresno-city", "galveston", "georgia-gwinnett", "georgia-highlands", "grayson", "green-river", "gulf-coast-state", "henry-ford",
  "highline", "indian-river-state", "jackson", "lake-sumter-state", "laredo", "los-angeles-mission", "los-angeles-valley", "lower-columbia", "miami-dade", "midland", "miracosta", "moorpark", "navarro",
  "north-central-state", "north-seattle", "northwest-florida-state", "northwest-vista", "northwestern-michigan", "odessa", "olympic", "palm-beach-state", "palo-alto", "pasco-hernando-state", "pensacola-state",
  "phoenix", "pikes-peak-state", "polk-state", "quincy", "rio-hondo", "rose-state", "san-antonio", "san-diego-mesa", "santa-ana", "santa-fe", "santa-monica", "seattle-central", "shasta", "skagit-valley", "skyline",
  "south-florida-state", "south-seattle", "south-texas", "st-petersburg", "st-philip-s", "valencia", "weatherford", "wenatchee-valley", "west-los-angeles", "western-nevada", "yakima-valley", "yavapai"].join("|")})-college$|^(college-of-(southern-nevada|central-florida|the-mainland|southern-idaho)|florida-state-college-at-jacksonville|lone-star-college-system|state-college-of-florida-manatee-sarasota|seminole-state-college-of-florida)$`);
/* Large grounds with no outline on the map. */
const BIG = /^(cornell-university|university-of-california-santa-cruz|southern-illinois-university-carbondale)$/;
function kindOf(c, A) {
  if ((HBCU.has(plain(c.n)) || HBCU.has(plain(c.ipeds || c.n))) && !TWO_YEAR(c) && c.s !== "st-philip-s-college") return "hbcu";
  if (ARTS.test(c.n)) return "arts";
  if (GRAD.test(c.ipeds || c.n) && !/Health Sciences? (and|&) /.test(c.n)) return "grad";
  if (FOOTBALL.test(c.s)) return "football";
  const walkable = A && A.how === "w20";
  if (TWO_YEAR(c) || COMMUTES.test(c.s)) return walkable && A.w[1] >= 10 ? "citycollege" : "commuter";
  if (TECH.test(c.n) && !ONLY_TECH.test(c.s)) return "tech";
  const set = Math.floor(c.lc / 10), n = A ? A.n : 0;
  if (n < 15 || (set === 4 && n < 60)) return "rural";
  if (set <= 2 && walkable && A.w[2] >= 60) return "urban";
  if (set >= 3) return n < 25 ? "rural" : "town";
  if (c.sz >= 4 && ((A && A.acres >= 100) || BIG.test(c.s))) return "big";
  return c.pub ? "regional" : "visit";
}

module.exports = { CAMPUS, kindOf, TWO_YEAR, COMMUTES };
