/* A school's name as people write it.
 *
 * The federal survey (IPEDS) files campuses as "Ohio State University-Main Campus", "University of Pittsburgh-Pittsburgh
 * Campus", "Texas A & M University-College Station" and "CUNY Bernard M Baruch College". None of those is on the sign, and
 * a page headed with one reads as a printout of the survey. NAMES gives the school's own form where a rule cannot; the
 * rules at the end cover the rest. lib/campuses.js keeps the survey's name as `ipeds`, for grouping a system's campuses.
 *
 * RENAMED is different: schools that have changed their name since the survey was taken. Each was confirmed on the
 * school's own site or in local reporting on Dec 28, 2026. The page says the old name too, because people still look for
 * it. `a` is the short name for running text, left out where the new name is short enough or has no settled one.
 * Announced but not final then, so not here: Queens (Charlotte) to Queens College, North Central College (2027), Russell
 * Sage University (2027), Willamette with Pacific, Mount Mercy with St. Ambrose.
 */
const RENAMED = {
  "East Georgia State College": { n: "Georgia Southern University, East Georgia Campus", a: "East Georgia Campus" },   // Jan 1, 2026
  "Edgewood College": { n: "Edgewood University" },                                              // July 1, 2025
  "Hillsborough Community College": { n: "Hillsborough College" },                               // July 2025
  "Houston Community College": { n: "Houston City College", a: "HCC" },                          // 2025
  "Indiana University-Purdue University-Indianapolis": { n: "Indiana University Indianapolis", a: "IU Indianapolis" },   // July 2024
  "Lindsey Wilson College": { n: "Lindsey Wilson University", a: "Lindsey Wilson" },             // July 1, 2025
  "Marist College": { n: "Marist University", a: "Marist" },                                     // January 2025
  "Marymount Manhattan College": { n: "Northeastern University, New York City", a: "Northeastern NYC" },   // July 9, 2026
  "Mississippi College": { n: "Mississippi Christian University", a: "Mississippi Christian" },  // June 1, 2026
  "Missouri Valley College": { n: "Missouri Valley University", a: "Missouri Valley" },          // 2026
  "Nevada State College": { n: "Nevada State University", a: "Nevada State", not: ["NS"] },                   // 2023
  "New Jersey City University": { n: "Kean Jersey City", as: ["NJCU"] },                         // 2026, merged into Kean University
  "Rochester University": { n: "Rochester Christian University" },                               // 2024
  "Siena College": { n: "Siena University", a: "Siena" },                                        // September 2025
  "Tallahassee Community College": { n: "Tallahassee State College", a: "Tallahassee State" },   // 2024
  "Texas A & M University-Commerce": { n: "East Texas A&M University", a: "East Texas A&M", was: "Texas A&M University-Commerce" },   // November 2024
  "Toccoa Falls College": { n: "University of Toccoa Falls" },                                   // July 1, 2026
  "University of New Orleans": { n: "LSU New Orleans", as: ["UNO"] },                            // July 1, 2026
  "University of Wisconsin-Stout": { n: "University of Wisconsin-Stout Polytechnic", a: "UW-Stout Polytechnic", as: ["UW-Stout"] },   // June 2026
  "Virginia Wesleyan University": { n: "Batten University" },                                    // July 1, 2026
  "William Jessup University": { n: "Jessup University" },                                       // January 2023
};
const NAMES = {
  "Arizona State University Campus Immersion": "Arizona State University",
  "Albizu University-San Juan": "Albizu University, San Juan",
  "Bowling Green State University-Firelands": "BGSU Firelands",
  "Bryan College-Dayton": "Bryan College",
  "Cairn University-Langhorne": "Cairn University",
  "California State University-Channel Islands": "California State University Channel Islands",
  "California State University-San Marcos": "California State University San Marcos",
  "Colorado State University-Fort Collins": "Colorado State University",
  "Columbia University in the City of New York": "Columbia University",
  "Concordia University-Nebraska": "Concordia University, Nebraska",
  "Concordia University-Saint Paul": "Concordia University, St. Paul",
  "CUNY Bernard M Baruch College": "Baruch College",
  "CUNY City College": "City College of New York",
  "CUNY Graduate School and University Center": "CUNY Graduate Center",
  "Delaware Technical Community College-Terry": "Delaware Technical Community College, Terry Campus",
  "Embry-Riddle Aeronautical University-Worldwide": "Embry-Riddle Aeronautical University Worldwide",
  "George C Wallace State Community College-Hanceville": "Wallace State Community College",
  "Indiana Wesleyan University-Marion": "Indiana Wesleyan University",
  "Indiana Wesleyan University-National & Global": "Indiana Wesleyan University, National & Global",
  "Keiser University-Ft Lauderdale": "Keiser University, Fort Lauderdale",
  "Kent State University at Kent": "Kent State University",
  "Lone Star College System": "Lone Star College",
  "Louisiana State University and Agricultural & Mechanical College": "Louisiana State University",
  "Louisiana State University-Alexandria": "Louisiana State University of Alexandria",
  "Louisiana State University-Shreveport": "Louisiana State University Shreveport",
  "Canada College": "Cañada College",
  "Hobart William Smith Colleges": "Hobart and William Smith Colleges",
  "Metropolitan Community College Area": "Metropolitan Community College",
  "Metropolitan Community College-Kansas City": "Metropolitan Community College, Kansas City",
  "Northampton County Area Community College": "Northampton Community College",
  "Southeast Community College Area": "Southeast Community College",
  "Miami University-Oxford": "Miami University",
  "Minnesota State University-Mankato": "Minnesota State University, Mankato",
  "Miami University-Hamilton": "Miami University Hamilton",
  "Miami University-Middletown": "Miami University Middletown",
  "Missouri State University-Springfield": "Missouri State University",
  "New Mexico State University-Dona Ana": "Doña Ana Community College",
  "North Carolina State University at Raleigh": "North Carolina State University",
  "Ohio State University-Newark Campus": "Ohio State University at Newark",
  "Pontifical Catholic University of Puerto Rico-Ponce": "Pontifical Catholic University of Puerto Rico, Ponce",
  "Pratt Institute-Main": "Pratt Institute",
  "St. John's University-New York": "St. John's University",
  "State College of Florida-Manatee-Sarasota": "State College of Florida, Manatee-Sarasota",
  "State University of New York at New Paltz": "SUNY New Paltz",
  "State University of New York at Oswego": "SUNY Oswego",
  "State University of New York at Plattsburgh": "SUNY Plattsburgh",
  "SUNY at Albany": "University at Albany",
  "SUNY at Fredonia": "SUNY Fredonia",
  "SUNY at Purchase College": "Purchase College",
  "SUNY Buffalo State University": "Buffalo State University",
  "SUNY College at Geneseo": "SUNY Geneseo",
  "SUNY College at Potsdam": "SUNY Potsdam",
  "SUNY College of Agriculture and Technology at Cobleskill": "SUNY Cobleskill",
  "SUNY College of Technology at Alfred": "Alfred State College",
  "SUNY College of Technology at Canton": "SUNY Canton",
  "SUNY College of Technology at Delhi": "SUNY Delhi",
  "Texas A & M University-College Station": "Texas A&M University",
  "The University of Tennessee-Chattanooga": "University of Tennessee at Chattanooga",
  "The University of Tennessee-Knoxville": "University of Tennessee, Knoxville",
  "The University of Tennessee-Martin": "University of Tennessee at Martin",
  "The University of Montana-Western": "University of Montana Western",
  "Tulane University of Louisiana": "Tulane University",
  "University of Connecticut-Stamford": "UConn Stamford",
  "University of Michigan-Ann Arbor": "University of Michigan",
  "University of Missouri-Columbia": "University of Missouri",
  "University of Oklahoma-Norman Campus": "University of Oklahoma",
  "University of Pittsburgh-Pittsburgh Campus": "University of Pittsburgh",
  "University of Saint Francis-Fort Wayne": "University of Saint Francis, Fort Wayne",
  "University of South Carolina-Columbia": "University of South Carolina",
  "University of South Carolina-Upstate": "University of South Carolina Upstate",
  "University of Washington-Seattle Campus": "University of Washington",
  "Wichita State University-Campus of Applied Sciences and Technology": "WSU Tech",
};
/* These write their campus after a comma, and these with nothing between. The rest keep the hyphen, as Wisconsin,
   Nebraska, Rutgers, Missouri, Houston, Michigan and the Texas A&M branches do themselves. */
const COMMA = /^(California (?:State|Polytechnic State|State Polytechnic) University|University of (?:California|Nevada|Maryland)|Bryant & Stratton College|Embry-Riddle Aeronautical University|Fairleigh Dickinson University|(?:Inter American )?University of Puerto Rico|Johnson & Wales University|Rowan College of South Jersey|Universidad Ana G\. Mendez)-/;
const SPACE = /^(Concordia University|Indiana University|Southern Illinois University|Ohio University|Wright State University|University of (?:Cincinnati|Massachusetts|Minnesota|Washington))-/;
const ACCENT = [[/\bMendez\b/, "Méndez"], [/\bBayamon\b/, "Bayamón"], [/\bSan German\b/, "San Germán"], [/\bMayaguez\b/, "Mayagüez"], [/\bRio Piedras\b/, "Río Piedras"]];
function asWritten(n) {
  if (NAMES[n]) return NAMES[n];
  let s = n.replace(/[- ]Main Campus$/, "").replace(/^City Colleges of Chicago-/, "").replace(/^CUNY (?!Graduate)/, "").replace(/ CUNY$/, "");
  s = s.replace(COMMA, "$1, ").replace(SPACE, "$1 ").replace(/^(University of Washington \w+|Ohio University \w+) Campus$/, "$1").replace(/^University of Pittsburgh-(?=[A-Z]\w+$)/, "University of Pittsburgh at ").replace(/^(Universidad Ana G\. Mendez, \w+) Campus$/, "$1");
  s = s.replace(/\bA & ([MT])\b/g, "A&$1").replace(/\b(St|Mt) (?=[A-Z])/g, "$1. ").replace(/\bFt\.? (?=[A-Z])/g, "Fort ").replace(/(^| )([A-WYZ]) (?=[A-Z][a-z])/g, "$1$2. ");
  return ACCENT.reduce((t, [a, b]) => t.replace(a, b), s);
}
module.exports = { asWritten, RENAMED };
