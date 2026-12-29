/* The order of the sections, and what each is called, for every layout of a situation guide (what the parts are is in
   lib/sit.js). `x` is the guide with its card; `e` holds the older hand-written parts make-guide-pages.js writes:
   e.look(heading), e.why(heading), e.avoid(heading), e.group(heading). A heading left out keeps the guide's own.

     zero      no energy to choose: the choice first, the reasons last
     weather   what the sky decides
     two       a table for two, or one
     table     several people, so the room comes before the food
     work      somebody is watching the time, or you
     event     a day that has to go right
     holiday   which day it falls on, and what kitchens do then
     limits    something you cannot spend, eat or climb
     clock     who is open, before anything else
     road      how long you can stop */
const S = require("./sit");
const { choice, compare, note, dateHtml, moment, price, seats, book, goTo } = S;

const LAYOUTS = {
  zero: (x, e) => [choice(x), compare(x), note(x), moment(x), e.look(), e.avoid("What makes it worse"), goTo(x), e.group("If there are others involved"), e.why("Why this works")],
  weather: (x, e) => [choice(x), moment(x), compare(x), note(x), e.look(), goTo(x), e.avoid("What to skip in this weather"), e.why("The longer version")],
  two: (x, e) => [compare(x), note(x), choice(x), e.look(), moment(x), book(x), price(x), seats(x), e.avoid("What can sink it"), e.group("If more people are coming"), goTo(x), e.why("The thinking behind it")],
  table: (x, e) => [choice(x), seats(x), compare(x), note(x), book(x), e.group("Getting everyone to agree"), e.look(), moment(x), e.avoid("Where these dinners go wrong"), goTo(x), e.why("Why the room matters more than the menu")],
  work: (x, e) => [choice(x), compare(x), note(x), moment(x), e.avoid("Mistakes that get noticed"), e.look(), e.group("Deciding as a team"), goTo(x), e.why("The reasoning")],
  event: (x, e) => [choice(x), compare(x), note(x), seats(x), moment(x), e.why("What the day needs"), e.look(), e.group("If you are the one organizing"), e.avoid("What people regret"), goTo(x)],
  holiday: (x, e) => [dateHtml(x), choice(x), compare(x), note(x), moment(x), e.look(), e.avoid("What catches people out"), e.group("For a family table"), goTo(x), e.why("What is different about the day")],
  limits: (x, e) => [compare(x), note(x), price(x), choice(x), moment(x), e.look(), e.why("How to think about it"), e.avoid("What to leave alone"), goTo(x)],
  clock: (x, e) => [moment(x), choice(x), compare(x), note(x), e.look(), goTo(x), e.avoid("What wastes the trip"), e.why("Why the clock matters")],
  road: (x, e) => [choice(x), goTo(x), compare(x), note(x), moment(x), e.look(), e.avoid("What to drive past"), e.why("Why it is worth the detour")],
};
module.exports = { LAYOUTS };
