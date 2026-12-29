/* The words and the order of sections for each kind of city page (lib/city.js
 * says which kind a city gets, and builds the sections). Same rules as for
 * venues and campuses: start with the reader's problem, not with a count, and
 * claim nothing the listings do not hold.
 */
const M = require("./modules");
const { W, T, fmt, num, and, cap, low, vary } = M;
const { Q, line1, foodName, specialties, off, pct, share, fair, inTown, streetsOf, mi, miles } = require("./city");
const { rank } = require("./city-ranks");
const { at, only } = require("./archetypes");

const pk = (x) => x.C.pk || [];
const own = (x) => x.camps.filter((o) => inTown(x.city, o) && o.c.sz >= 2);
const campName = (o) => { const n = o.c.n.replace(/-Main Campus$/, ""); return n.length > 38 && o.c.a ? o.c.a : n.replace(/^(?=(University|College|Community College|School|Institute) of )/, "the "); };
const byCar = (x) => (x.car ? "by car, without traffic" : "on foot");
const an = (m) => (m === 8 || m === 11 || m === 18 ? "an" : "a");
const ofCenter = (x) => (x.car ? `within a 10-minute drive of the center` : `within a 10-minute walk of the center`);
const close = (x) => (x.car ? x.A.d[1] : x.A.w[1]);
const two = (at24) => (p) => p.h24 || T.late(at24)(p);
const medianLate = (x) => { const r = rank("lateShare", x.city.s); return r ? `, against ${Math.round(r.median * 100)}% in the typical city` : ""; };
const chipsOf = (x, more) => [...x.C.cu.filter((k) => !/^(Coffee|American|Fast food|Bar & grill|Bakery)$/.test(k[0])).slice(0, 2).map((k) => [k[0], low(k[0])]), ...more];

const CITIES = {
  /* ---- most of the city is still open at eleven ---- */
  late: {
    h1: (x) => `Where to eat in ${x.place} when it's already late`,
    hook: (x) => [`${fmt(x.C.late)} Open Past 11 PM`, "Open Past 11 PM", "Open Late"],
    lede: (x) => vary(x, "l", [`${x.name} eats late. ${pct(x.C.late, x.C.hrs)}% of the places here that post their hours stay open to 11 PM or later most nights${medianLate(x)}. So this page goes by the clock.`,
      `Ten at night is not too late for dinner in ${x.name}: ${pct(x.C.late, x.C.hrs)}% of the places that post their hours run to 11 PM or later most nights${medianLate(x)}. The trick is knowing which ones.`]),
    pick: (x) => ({ ask: vary(x, "a", ["Past ten, and nobody has eaten?", "It's late. Who is still serving?"]), w: W.any, t: T.late(96), local: true, alt: { w: W.any, t: T.late(92) }, when: "late", craving: "food open late", btn: (m) => `Pick one open late within ${m} min of the center`,
      chips: [["Tacos", "tacos open late"], ["Diner food", "diner"], ["Dessert", "dessert open late"], ["Open 24 hours", "food open 24 hours"]] }),
    strip: { h: "Eight, eleven, two in the morning", items: [at.sit("A proper dinner", "Sit down, near the center"), at.late("Eleven o'clock", "Posted open to 11 PM or later"), { at: "Two in the morning", say: "Open to 2 AM, or around the clock", w: W.any, t: two(104), when: "late", none: "Nothing near the center posts hours that late. The city-wide list below has the latest." }] },
    body: (x) => [["cityList", { h: `Open latest across ${x.name}`, from: "lt", when: "late", n: 10, intro: "The last to close first, by posted hours. Where a local place and a chain shut at about the same time, the local one is listed." }], ["pockets", { h: "Where to go before you have decided", by: "late", intro: "The busiest spots in town, those with the most late places first. If one door is shut, there is another." }],
      ["clock", { h: "Around the center, latest closing first", intro: "Posted hours on each place's latest night." }], ["cityList", { h: "Stayed up? Open by 7 AM", from: "el", when: "early", n: 6 }]],
    faqH: "After-dark questions",
    faq: (x) => [["What is open after 11 PM?", Q.late], ["Is anything open 24 hours?", Q.h24], [`Which part of ${x.name} has the most places?`, Q.part], ["Can I walk to food from the center?", Q.walk], ["What opens earliest in the morning?", Q.early], ["Is it mostly chains?", Q.chains]],
    desc: (x) => [`${pct(x.C.late, x.C.hrs)}% of places in ${x.name} that post their hours run to 11 PM or later. The latest ones by closing time, where they cluster, and who never closes.`, `Open late in ${x.name}: the latest closing times, the streets where they cluster, and who never closes.`],
    numbersH: (x) => `${x.name} after dark, in numbers`,
  },
  /* ---- one food the city has far more of ---- */
  special: {
    h1: (x) => `Where to eat in ${x.place}: start with ${foodName(x.lead[0])}`,
    hook: (x) => [`${cap(foodName(x.lead[0])).replace(/ food$/, " Food")} First`, `Start With ${cap(low(x.lead[0]))}`],
    lede: (x) => vary(x, "l", [`If you only eat once in ${x.name}, make it ${foodName(x.lead[0])}. ${cap(num(x.lead[1]))} of the ${fmt(x.C.n)} open places we can confirm cook it, about ${Math.round(x.lead[2])} times the national share.`,
      `Every city has pizza. What ${x.name} has more of than almost anywhere is ${foodName(x.lead[0])}: ${num(x.lead[1])} of its ${fmt(x.C.n)} confirmed places, about ${Math.round(x.lead[2])} times the national share.`]),
    pick: (x) => ({ ask: vary(x, "a", [`Only one meal in ${x.name}?`, `First time eating in ${x.name}?`]), w: (p) => p.c === x.lead[0], alt: { w: W.sit, local: true }, craving: low(x.lead[0]), btn: (m) => `Pick one ${/^(Bakery|Steakhouse)$/.test(x.lead[0]) ? low(x.lead[0]) : `${low(x.lead[0]).replace(/s$/, "")} place`} near the center`,
      chips: [...specialties(x.C).slice(1, 3).map((k) => [k[0], foodName(k[0])]), ["Open late", "food open late"], ["Coffee", "coffee"]] }),
    strip: (x) => ({ h: "The first meal, the second, and something late", items: [{ at: "First", say: `${cap(foodName(x.lead[0]))}, nearest the center`, w: (p) => p.c === x.lead[0], or: { w: W.local } }, { at: "Second", say: "Something else, and not a chain", w: (p) => W.local(p) && p.c !== x.lead[0] }, at.late("Late", "Posted open to 11 PM or later")] }),
    body: (x) => [["special", { h: `What ${x.name} does more of than other cities`, intro: "Kinds of food far more common here than nationally. The nearest to the center that post their hours come first." }], ["pockets", { h: "The blocks to start with", intro: "Where the most open places sit within a third of a mile of each other." }],
      ["kind", { h: "Near the center, by kitchen", intro: x.car ? "Drive times from the center, without traffic." : "Minutes on foot from the center." }], ["cityList", { h: "Something else, not a chain", from: "lo", w: (p) => p.c !== x.lead[0], n: 7 }], ["cityList", { h: `Late in ${x.name}`, from: "lt", when: "late", n: 6 }]],
    faqH: "Before you choose",
    faq: (x) => [[`What does ${x.name} have more of than other cities?`, Q.known], [`Which part of ${x.name} has the most places?`, Q.part], ["Is it mostly chains?", Q.chains], ["What is open late?", Q.late], ["Can I walk to food from the center?", Q.walk], ["How varied is the food?", Q.diverse]],
    desc: (x) => [`We can confirm ${fmt(x.lead[1])} open places for ${foodName(x.lead[0])} in ${x.name}, about ${Math.round(x.lead[2])} times the national share. Where they are, and what else to eat.`, `Start with ${foodName(x.lead[0])}: where to find it in ${x.name}, with hours, and what else the city does well.`],
    numbersH: (x) => `How ${x.name} compares`,
  },
  /* ---- beside a hub airport ---- */
  airport: {
    h1: (x) => `Where to eat in ${x.place}, before a flight or after one`,
    hook: (x) => [`Before or After ${x.air.code}`, "Before or After a Flight"],
    lede: (x) => vary(x, "l", [`${x.airName} is ${mi(miles(x.city, x.air))} from the center of ${x.name}, close enough that a meal here often has a boarding time attached. ${Q.air(x)}`, `If you are eating in ${x.name} with one eye on a departure board, start here. ${Q.air(x)} The rest of the city is below, with who opens early and who stays late.`]),
    pick: (x) => ({ ask: vary(x, "a", ["Flight in three hours?", "Just landed, or about to leave?"]), w: W.sit, t: T.known, local: true, alt: { w: W.any }, craving: "good quick meal", btn: (m) => `Pick one within ${m} min of the center`, chips: [["Early breakfast", "breakfast open early"], ["Drive-thru", "drive-thru"], ["Open late", "food open late"], ["Coffee", "coffee"]] }),
    strip: { h: "Five in the morning, noon, off the last flight", items: [at.early("Before an early flight", "Open by 6 AM", { by: 24 }), at.sit("With time to spare", "Sit down and be served"), at.late("Off the last flight", "Posted open to 11 PM or later")] },
    body: (x) => [["airport", { h: "Timed from the terminals" }], ["cityList", { h: "Open before a morning flight", from: "el", when: "early", n: 6, intro: "By posted weekday opening time. Where a local place and a chain open at about the same hour, the local one is listed." }], ["cityList", { h: "Open after a late landing", from: "lt", when: "late", n: 7 }],
      ["pockets", { h: "Worth leaving the airport road for", by: "ind", n: 4, intro: "Where the city's own restaurants are, the most independent spots first." }], ["min", { h: `From the center of ${x.name}`, intro: `One-way minutes ${byCar(x)}.` }]],
    faqH: "Questions with a boarding time",
    faq: () => [["How close is food to the terminals?", Q.air], ["What opens before an early flight?", Q.early], ["What is open after a late landing?", Q.late], ["Where is a proper sit-down meal?", Q.table], ["Which part of the city has the most?", Q.part], ["Is it only chains around here?", Q.chains]],
    desc: (x) => [`Food in ${x.name} around ${x.air.code}: ${fmt(x.airA.d[1])} open places within a 10-minute drive of the terminals, who opens early, who stays late, and the local spots.`],
    numbersH: (x) => `${x.name} against the typical city`,
  },
  /* ---- campuses fill it ---- */
  college: {
    h1: (x) => `Where to eat in ${x.place}, ${own(x).length > 1 ? "campus by campus" : "on and off campus"}`,
    hook: (x) => (own(x).length > 1 ? ["Campus by Campus", "By Campus"] : ["On and Off Campus", "Near Campus and Beyond"]),
    lede: (x) => (own(x).length < 2 ? vary(x, "l", [`Start from the campus. ${line1.campus(x)} After that comes the rest of ${x.name}, by how late it opens and where it clusters.`, `${x.name} has one crowd on campus and another in town, and they do not eat in the same places. ${line1.campus(x)}`]) : vary(x, "l", [`In ${x.name} it matters which campus you are standing on. ${line1.campus(x)} Each one is below, then the rest of the city.`, `Students, visiting parents and the people who work around them all eat in ${x.name}, but not in the same places. ${line1.campus(x)}`])),
    pick: (x) => ({ ask: vary(x, "a", ["Class let out and nobody can agree?", "Hungry now, and not fussy?"]), w: W.quick, t: T.lunch, local: true, alt: { w: W.any }, craving: "cheap and quick", btn: (m) => `Pick one quick meal within ${m} min of the center`, chips: [["Coffee and a table", "coffee shop"], ["Dinner with parents", "nice sit-down dinner"], ["Late night", "food open late"], ["Wings", "wings"]] }),
    strip: { h: "Before class, between classes, after everything", items: [at.early("Before class", "Coffee or breakfast by 7:30"), at.quick("Between classes", "Order at a counter", { t: T.lunch }), at.late("After everything", "Posted open to 11 PM or later")] },
    body: (x) => [["campuses", { h: x.camps.length === 1 ? "Around the campus" : x.camps.every((o) => inTown(x.city, o)) ? `The campuses of ${x.name}` : `Campuses in and around ${x.name}`, intro: x.camps.length === 1 ? "How much is a short walk from it, and one place to start." : "How much is a short walk from each, and one place to start." }], ["cityList", { h: "After the library", from: "lt", when: "late", n: 8, intro: "The latest posted closing times in the city." }], ["pockets", { h: "Where students and everyone else overlap", n: 4 }],
      ["need", { h: "Around the center", names: { quick: "Quick and cheap", sit: "When someone else is paying", coffee: "Coffee and a laptop", sweet: "Afterwards", rest: "Also open" } }], ["cityList", { h: "Not a chain", from: "lo", n: 7, intro: () => `${share(x)}% of the city's confirmed places are independent. The ones below are sit-down places that post their hours.` }]],
    faqH: "Asked by students, and by their parents",
    faq: (x) => [[own(x).length > 1 ? "Which campus has the most food around it?" : "How much can you walk to from campus?", Q.campus], ["What is open late?", Q.late], ["Where should visiting parents go?", Q.table], ["What opens before an early class?", Q.early], ["Which part of town has the most places?", Q.part], ["Is it mostly chains?", Q.chains]],
    desc: (x) => [`${x.name} by campus: how much food is a short walk from ${and(own(x).sort((a, b) => b.c.sz - a.c.sz).slice(0, 2).map(campName))}, who is open late, and the city's independent places.`, `${x.name} by campus: how much food is a short walk from each, who is open late, and the city's independent places.`],
    numbersH: (x) => `${x.name} in numbers`,
  },
  /* ---- the food is at the stops ---- */
  rail: {
    h1: (x) => `Where to eat in ${x.place}, stop by stop`,
    hook: () => ["Which Stop Has the Food", "Stop by Stop"],
    lede: (x) => vary(x, "l", [`You can eat well in ${x.name} without a car or a plan, as long as you get off at the right stop. ${line1.stop(x)}`, `In ${x.name}, "where should we eat" usually means "which stop". ${line1.stop(x)}`]),
    pick: (x) => ({ ask: vary(x, "a", ["Getting off soon, and hungry?", "Which stop, and then which door?"]), w: W.sit, t: T.known, local: true, alt: { w: W.any }, craving: "independent local restaurant", btn: (m) => `Pick one place within ${m} min of the center`, chips: chipsOf(x, [["Open late", "food open late"], ["Coffee", "coffee"]]) }),
    strip: { h: "On the way in, after work, last train", items: [at.early("On the way in", "Open by 7:30"), at.sit("After work", "A table, near the center"), at.late("Last train", "Posted open to 11 PM or later")] },
    body: () => [["stops", { h: "Get off here: the stops with the most food", intro: "Open places within a quarter mile of each station, about a five-minute walk. Stations from OpenStreetMap." }], ["written", {}], ["pockets", { h: "The busiest blocks, stop or no stop", map: true, n: 4 }], ["street", { h: "From the center, street by street" }], ["cityList", { h: "Still open when the trains thin out", from: "lt", when: "late", n: 8 }]],
    faqH: "Asked on the platform",
    faq: () => [["Which stop has the most places to eat?", Q.stop], ["What is open late?", Q.late], ["Is anything open 24 hours?", Q.h24], ["Is it mostly chains?", Q.chains], ["How varied is the food?", Q.diverse], ["What does the city have more of than others?", Q.known]],
    desc: (x) => [`Eating in ${x.name} by train stop: ${x.C.rl[0][0]} ${x.C.rl[1] && x.C.rl[1][2] === x.C.rl[0][2] ? "ties for the most" : "has the most"}, ${x.C.rl[0][2]} open places within a quarter mile. Every busy stop, what is open late, and what is local.`, `Eating in ${x.name} by train stop: which has the most open places within a quarter mile, what is open late, and what is local.`],
    numbersH: (x) => `${x.name} compared with other cities`,
  },
  /* ---- mostly independents ---- */
  local: {
    h1: (x) => `Where to eat in ${x.place}, where ${share(x)}% of places aren't chains`,
    hook: (x) => [`${share(x)}% Aren't Chains`, "Mostly Not Chains"],
    lede: (x) => { const r = rank("ind", x.city.s); return vary(x, "l", [`You did not come to ${x.name} for a chain, and you will not have to look hard: ${share(x)}% of its ${fmt(x.C.n)} confirmed places are independent${r && fair(x) === share(x) ? `. The typical city manages ${Math.round(r.median * 100)}%` : ""}.`,
      `The easy part of eating in ${x.name} is avoiding the places you have at home. ${share(x)}% of the ${fmt(x.C.n)} we can confirm are not part of a chain${r ? `, ${r.rank <= r.of / 4 ? "one of the highest shares in the country" : fair(x) === share(x) ? `against ${Math.round(r.median * 100)}% in the typical city` : "well above the typical city"}` : ""}.`]); },
    pick: (x) => ({ ask: vary(x, "a", ["Somewhere you can't eat back home?", "Tired of the same ten chains?"]), w: W.local, t: T.known, alt: { w: W.local }, craving: "independent local restaurant", btn: (m) => `Pick one independent place within ${m} min of the center`, chips: chipsOf(x, [["Coffee", "independent coffee shop"], ["Open late", "food open late"]]) }),
    strip: { h: "Lunch, dinner, and one more", items: [{ at: "Lunch", say: "Independent, open by noon", w: (p) => !p.chain && !p.sweet, t: T.lunch }, { at: "Dinner", say: "Independent, sit-down", w: W.local, local: true }, at.late("One more", "Posted open to 11 PM or later", { w: (p) => !p.chain && !p.sweet, or: { w: W.any, t: T.late(92) } })] },
    body: (x) => [["cityList", { h: `Independent, sit-down, all over ${x.name}`, from: "lo", n: 12, intro: "One of each kind of kitchen, nearest the center first, all with their hours posted." }], ["written", {}], ["pockets", { h: "Where the independents cluster", by: "ind" }], ["kind", { h: "Close to the center, by kitchen", intro: x.car ? "Drive times from the center, without traffic." : "Minutes on foot from the center." }], ["cityList", { h: "Late, and still not a chain", from: "lt", when: "late", w: (p) => !p.chain, n: 7 }]],
    faqH: "If you would rather eat local",
    faq: (x) => [[`Are there many chains in ${x.name}?`, Q.chains], ["Where should I start?", Q.part], ["Which independent places post their hours?", Q.table], ["What is open late?", Q.late], ["How varied is the food?", Q.diverse], ["Are places open on Sunday?", Q.sunday]],
    desc: (x) => [`${share(x)}% of the ${fmt(x.C.n)} open places we can confirm in ${x.name} are independent. Where they cluster, which post their hours, and which stay open late.`],
    numbersH: (x) => `${x.name} against the typical city`,
  },
  /* ---- a centre you can walk ---- */
  walk: {
    h1: (x) => `Where to eat in ${x.place} without moving the car`,
    hook: (x) => [`${fmt(x.A.w[1])} Within a 10-Minute Walk`, "On Foot From the Center"],
    lede: (x) => vary(x, "l", [`Park once. ${cap(num(x.A.w[1]))} open places are within a 10-minute walk of the center of ${x.name}, and ${fmt(x.A.w[3])} within 20, so the middle of town can feed you all day.`, `Standing in the middle of ${x.name} with no plan is not a problem: ${num(x.A.w[1])} open places are within a 10-minute walk, ${fmt(x.A.w[3])} within 20.`]),
    pick: (x) => ({ ask: vary(x, "a", ["Downtown, on foot, hungry?", "Already parked?"]), w: W.sit, t: T.known, local: true, alt: { w: W.sit }, craving: "good sit-down meal", btn: (m) => `Pick one within ${an(m)} ${m}-minute ${x.car ? "drive" : "walk"} of the center`, chips: chipsOf(x, [["Coffee", "coffee"], ["Open late", "food open late"]]) }),
    strip: { h: "Morning, noon and night, on foot", items: [at.early("Morning", "Coffee or breakfast by 7:30"), at.quick("Noon", "Quick, and open for lunch", { t: T.lunch }), at.sit("Night", "Sit down and be served")] },
    body: (x) => [["street", { h: "Street by street from the center" }], ["written", {}], ["short", { h: "On foot, and not a chain", w: W.local, n: 9, intro: "Sit-down independents, the shortest walk first." }], ["pockets", { h: `The rest of ${x.name}, if you do drive` }], ["cityList", { h: "Open late, anywhere in the city", from: "lt", when: "late", n: 7 }]],
    faqH: "Asked on the sidewalk",
    faq: (x) => [["How much can I walk to from the center?", Q.walk], [`Which part of ${x.name} has the most places?`, Q.part], ["What is open late?", Q.late], ["Is it mostly chains?", Q.chains], ["Where is a good independent sit-down place?", Q.table], ["Are places open on Sunday?", Q.sunday]],
    desc: (x) => [`${fmt(x.A.w[1])} open places within a 10-minute walk of the center of ${x.name}, street by street, plus the city's other busy blocks and what is open late.`],
    numbersH: (x) => `${x.name} in numbers`,
  },
  /* ---- the centre is not where the food is ---- */
  drive: {
    h1: (x) => `Where to eat in ${x.place}: which roads have the food`,
    hook: () => ["Which Roads Have the Food", "Where the Food Is"],
    lede: (x) => vary(x, "l", [`Do not start in the middle. ${x.A.w[1] ? `Only ${num(x.A.w[1])} open ${x.A.w[1] === 1 ? "place is" : "places are"}` : "Nothing we could confirm is"} within a 10-minute walk of the center of ${x.name}. ${pk(x).length ? `The food is around ${streetsOf(pk(x)[0])}, ${off(pk(x)[0][5], pk(x)[0][6])}.` : "You will want the car."}`,
      `${x.name} is a city you eat in by car. ${pk(x).length ? `${pk(x)[0][1]} places sit within a third of a mile of each other around ${streetsOf(pk(x)[0])}; the center itself has ${x.A.w[1] ? `${num(x.A.w[1])} within a 10-minute walk` : "next to nothing within a walk"}.` : ""}`]),
    pick: (x) => ({ ask: vary(x, "a", ["Already in the car?", "Hungry, with the keys in your hand?"]), w: W.sit, t: T.known, local: true, alt: { w: W.any }, craving: "good casual meal", btn: (m) => `Pick one within ${m} min of the center`, chips: chipsOf(x, [["Drive-thru", "drive-thru"], ["Open late", "food open late"]]) }),
    strip: { h: "On the way to work, on the way home, on a Friday", items: [at.early("On the way to work", "Coffee or breakfast by 7:30"), at.quick("On the way home", "In and out"), at.sit("On a Friday", "Sit down and be served")] },
    body: (x) => [["pockets", { h: "Where the food actually is", n: 6, intro: "Each of these is a cluster you can drive to and then choose on foot." }], ["written", {}], ["min", { h: "From the middle of town, by the minute", intro: `One-way minutes ${byCar(x)}.` }], ["cityList", { h: "Sit-down, and not a chain", from: "lo", n: 8 }], ["short", { h: "Without getting out of the car", w: W.dt, intro: "Confirmed drive-thrus, nearest the center first." }], ["cityList", { h: "Open late", from: "lt", when: "late", n: 6 }]],
    faqH: "Before you start the car",
    faq: (x) => [[`Which part of ${x.name} has the most places to eat?`, Q.part], ["Can I walk to food from the center?", Q.walk], ["Is it mostly chains?", Q.chains], ["What is open late?", Q.late], ["What opens early?", Q.early], ["Are places open on Sunday?", Q.sunday]],
    desc: (x) => [`The center of ${x.name} is not where the food is. ${pk(x).length ? `The most open places are around ${streetsOf(pk(x)[0])}. ` : ""}Which roads to drive to, who is open late, and what is local.`, `The center of ${x.name} is not where the food is. Which roads to drive to, who is open late, and what is local.`],
    numbersH: (x) => `${x.name} compared`,
  },
  /* ---- several busy spots ---- */
  town: {
    h1: (x) => `Where to eat in ${x.place}: pick a side of town first`,
    hook: () => ["Pick a Side of Town", "By Side of Town"],
    lede: (x) => vary(x, "l", [`${x.name} has no single restaurant row, so "downtown?" is the wrong first question. ${Q.part(x) || ""}`, `Eating in ${x.name} goes better if you choose the side of town before the restaurant. ${Q.part(x) || ""}`]),
    pick: (x) => ({ ask: vary(x, "a", ["Everyone's hungry and nobody will choose?", "Dinner tonight, and no plan?"]), w: W.sit, t: T.known, local: true, alt: { w: W.sit }, craving: "good casual dinner", btn: (m) => `Pick one within ${m} min of the center`, chips: chipsOf(x, [["Open late", "food open late"], ["Coffee", "coffee"]]) }),
    strip: { h: "A quick one, a proper one, a late one", items: [at.quick("A quick one", "Counter service near the center"), at.sit("A proper one", "Sit down and be served"), at.late("A late one", "Posted open to 11 PM or later")] },
    body: (x) => [["pockets", { h: `The spots with the most choice in ${x.name}`, n: 6, intro: "Clusters of open places within a third of a mile. Go to one, then decide." }], ["written", {}], ["cityList", { h: "Local tables across town", from: "lo", n: 9, intro: () => `${share(x)}% of the city's confirmed places are independent. One of each kind, with hours posted:` }], ["need", { h: "Near the center, by what you need" }], ["cityList", { h: "Who stays open latest", from: "lt", when: "late", n: 7 }]],
    faqH: `Settling it`,
    faq: (x) => [[`Which part of ${x.name} has the most restaurants?`, Q.part], ["Is it mostly chains?", Q.chains], ["What is open late?", Q.late], ["What does the city have more of than others?", Q.known], ["Can I walk to food from the center?", Q.walk], ["Are places open on Sunday?", Q.sunday]],
    desc: (x) => [`${pk(x).length ? `The most choice in ${x.name} is around ${streetsOf(pk(x)[0])}, ${pk(x)[0][1]} open places. ` : ""}Every busy spot on a map, local tables with hours, and who stays open latest.`, `Every busy spot in ${x.place}, on a map, local tables with their hours, and who stays open latest.`],
    numbersH: (x) => `How ${x.name} compares`,
  },
  /* ---- few enough to print ---- */
  small: {
    h1: (x) => `Where to eat in ${x.place}: every place we can confirm is open`,
    hook: (x) => [x.C.n >= 8 ? `${fmt(x.C.n)} Confirmed Open` : "Confirmed Open", "Confirmed Open"],
    lede: (x) => vary(x, "l", [`The list for ${x.name} is short on purpose. We only print a place when something beyond a map pin shows it is open, and ${x.C.n ? `${num(x.C.n)} in ${x.name} pass` : "few here pass"}.`, `Better a short list you can trust than a long one with shut doors on it. ${x.C.n ? `${cap(num(x.C.n))} places in ${x.name} pass our check.` : ""}`]),
    pick: (x) => ({ ask: vary(x, "a", [`Eating in ${x.name} tonight?`, "Nobody can agree?"]), w: W.sit, alt: { w: W.any }, craving: "good casual meal", btn: (m) => `Pick one within ${m} min of the center`, chips: chipsOf(x, [["Open late", "food open late"], ["Coffee", "coffee"]]) }),
    strip: { h: "Morning, midday, evening", items: [at.early("Morning", "Open by 7:30"), at.quick("Midday", "Order at a counter"), at.sit("Evening", "Sit down and be served")] },
    body: (x) => [["min", { h: `All of it, nearest the center first`, intro: `One-way minutes ${byCar(x)}.` }], ["pockets", { h: "Where they sit", n: 3 }], ["cityList", { h: "Open the latest", from: "lt", when: "late", need: 2, n: 5 }], ["cravings", { h: "What there is to choose from" }]],
    faqH: "Quick answers",
    faq: () => [["Can I walk to food from the center?", Q.walk], ["What is open late?", Q.late], ["Is it mostly chains?", Q.chains], ["What opens early?", Q.early], ["What kinds of food are there?", Q.common], ["Are places open on Sunday?", Q.sunday]],
    desc: (x) => [`${x.C.n >= 8 ? `${fmt(x.C.n)} places in ${x.name} are confirmed open` : `The places in ${x.name} we can confirm are open`}, each with its address, minutes from the center and, where posted, its hours.`],
    numbersH: (x) => `${x.name} in numbers`,
  },
};
/* Food and situation guides each kind of city points to. */
const GUIDES_FOR = { late: ["late-night", "hungover", "after-a-shift"], special: ["first-date", "celebrating", "big-group"], airport: ["before-a-flight", "traveling-for-work", "road-trip"], college: ["on-a-budget", "finals-week", "late-night"],
  rail: ["eating-alone", "first-date", "late-night"], local: ["celebrating", "first-date", "catching-up"], walk: ["first-date", "eating-alone", "big-group"], drive: ["road-trip", "too-tired-to-cook", "big-group"], town: ["cant-decide", "big-group", "too-tired-to-cook"], small: ["cant-decide", "too-tired-to-cook", "on-a-budget"] };

module.exports = { CITIES, GUIDES_FOR };
