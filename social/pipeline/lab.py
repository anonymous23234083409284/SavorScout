#!/usr/bin/env python3
"""The video lab: a producer that keeps notes.

It learns what made past videos travel, proposes new ones from SavorScout's
data, balances proven ideas against untested ones, and writes the scripts.

    python lab.py snapshot          add today's numbers to lab/snapshots.jsonl
    python lab.py report            fit the model, write lab/report.md
    python lab.py plan <date>       rank candidates, pick 2 countdowns + 2 experiments
    python lab.py script <date>     write batches/<date>/videos.json + posts.json from the plan
    python lab.py score             score experiments 3+ days old into experiments.json
    python lab.py maps <date>       "slug lat lng [street]" lines for rankmap.py

HOW IT LEARNS. Every posted TikTok becomes a row of features (format, how
famous the schools are, whether the hook names an upset, the #1's margin, how
many schools, posting time, age) and three outcomes (views, average watch,
shares per 1,000 views). A Bayesian linear model estimates each feature's
effect and how sure it is. The data is small, so the priors are skeptical: an
effect has to show up more than once before the model believes it.

HOW IT EXPLORES. Always picking the top prediction would copy one video
forever. Instead it draws one plausible version of the model from its
uncertainty (Thompson sampling) and picks the best ideas under that draw.
Untested formats are uncertain, so they win some draws and get tried; one that
keeps failing narrows to a low estimate and stops being picked. Groupings,
teases, regions and formats used recently are penalized so it varies itself.

TRENDS. A calendar of events (rivalry week, Thanksgiving, finals, bowls) and
lab/trends.json (written by each day's web research: schools or topics in the
news, with a weight and a reason) boost matching ideas.

Every number in a script comes from scripts/data/food-scene.json, and every
headline is checked against those numbers before it is written."""

import datetime as dt
import json
import math
import os
import re
import subprocess
import sys
from zoneinfo import ZoneInfo

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SOCIAL = os.path.dirname(HERE)
ROOT = os.path.dirname(SOCIAL)
DATA = os.path.join(ROOT, "scripts", "data")
LAB = os.path.join(SOCIAL, "lab")
BATCHES = os.path.join(SOCIAL, "batches")
SITE = "https://www.savorscout.net"
# Every caption points viewers at the site (Nov 25: social is what drives visits).
CTA_LINE = "Every place to eat near your campus: savorscout.net (link in bio)"
NY = ZoneInfo("America/New_York")


def jload(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def jsave(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, indent=1, ensure_ascii=False)
        f.write("\n")


# ---- SavorScout's data ------------------------------------------------------

CAMP = {}
for _f in ("campuses.json", "campuses-more.json"):
    for _c in jload(os.path.join(DATA, _f), []):
        CAMP[_c["s"]] = _c
# Dec 12: the site's third campus file (708 small colleges) only for names and map points, so a list of small
# schools (NESCAC, senior military colleges) gets its maps. Kept out of CAMP: in CAMP they changed the candidates
# (Caltech, in it, joined the guess rounds).
CAMP3 = {_c["s"]: _c for _c in jload(os.path.join(DATA, "campuses-third.json"), []) if _c["s"] not in CAMP}


def camp(slug):
    return CAMP.get(slug) or CAMP3.get(slug, {})
SCENE = {k[7:]: v for k, v in jload(os.path.join(DATA, "food-scene.json"), {}).get("pages", {}).items()
         if k.startswith("campus/")}
NAMES = jload(os.path.join(HERE, "social-names.json"), {})
RANKINGS = json.loads(subprocess.check_output(
    ["node", "-e", "process.stdout.write(JSON.stringify(require(process.argv[1])))",
     os.path.join(DATA, "rankings.js")]))

STATES = {"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado",
          "CT": "Connecticut", "DE": "Delaware", "DC": "Washington, DC", "FL": "Florida", "GA": "Georgia",
          "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas",
          "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts",
          "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana",
          "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico",
          "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma",
          "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota",
          "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington",
          "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming"}

# Short names already used on screen, where the generic rules would read badly.
EXTRA_NAMES = {"saint-louis-university": "Saint Louis University", "university-of-the-incarnate-word": "Incarnate Word", "the-university-of-texas-permian-basin": "UT Permian Basin", "stephen-f-austin-state-university": "Stephen F. Austin", "pennsylvania-western-university": "PennWest", "university-of-st-thomas": "St. Thomas", "california-baptist-university": "Cal Baptist", "northern-arizona-university": "Northern Arizona",
               "university-of-north-carolina-at-pembroke": "UNC Pembroke", "suny-at-albany": "UAlbany",
               "university-at-buffalo": "University at Buffalo", "farmingdale-state-college": "Farmingdale State",
               "university-of-rochester": "Rochester", "carnegie-mellon-university": "Carnegie Mellon",
               "university-of-new-haven": "University of New Haven", "university-of-hartford": "University of Hartford", "southern-arkansas-university-main-campus": "Southern Arkansas", "university-of-alabama-in-huntsville": "UAH", "west-chester-university-of-pennsylvania": "West Chester",
               "east-stroudsburg-university-of-pennsylvania": "East Stroudsburg", "indiana-university-of-pennsylvania-main-campus": "IUP",
               "kutztown-university-of-pennsylvania": "Kutztown", "millersville-university-of-pennsylvania": "Millersville",
               "shippensburg-university-of-pennsylvania": "Shippensburg", "slippery-rock-university-of-pennsylvania": "Slippery Rock",
               "commonwealth-university-of-pennsylvania": "Commonwealth University", "purdue-university-fort-wayne": "Purdue Fort Wayne",
               "purdue-university-northwest": "Purdue Northwest", "fairleigh-dickinson-university-metropolitan-campus": "Fairleigh Dickinson",
               "ramapo-college-of-new-jersey": "Ramapo", "william-paterson-university-of-new-jersey": "William Paterson",
               "concordia-university-chicago": "Concordia Chicago", "concordia-university-wisconsin": "Concordia Wisconsin",
               "new-york-institute-of-technology": "NYIT",
               "university-of-delaware": "Delaware", "cuny-new-york-city-college-of-technology": "City Tech", "cuny-brooklyn-college": "Brooklyn College", "cuny-york-college": "York College", "cuny-lehman-college": "Lehman College", "cuny-queens-college": "Queens College", "college-of-staten-island-cuny": "College of Staten Island", "university-of-washington-bothell-campus": "UW Bothell", "university-of-washington-tacoma-campus": "UW Tacoma", "university-of-new-orleans": "University of New Orleans", "northwestern-state-university-of-louisiana": "Northwestern State", "louisiana-state-university-shreveport": "LSU Shreveport", "southern-university-and-a-and-m-college": "Southern University", "university-of-the-pacific": "Pacific", "louisiana-state-university-and-agricultural-and-mechanical-college": "LSU", "university-of-southern-mississippi": "Southern Miss", "bowling-green-state-university-main-campus": "Bowling Green", "middle-tennessee-state-university": "Middle Tennessee", "saint-cloud-state-university": "St. Cloud State", "fashion-institute-of-technology": "FIT", "cuny-bernard-m-baruch-college": "Baruch", "cuny-john-jay-college-of-criminal-justice": "John Jay", "cuny-city-college": "City College", "the-new-school": "The New School",
               "rutgers-university-newark": "Rutgers-Newark", "new-jersey-institute-of-technology": "NJIT",
               "the-university-of-tennessee-chattanooga": "UT Chattanooga", "university-of-the-cumberlands": "Cumberlands",
               "university-of-massachusetts-lowell": "UMass Lowell", "university-of-massachusetts-boston": "UMass Boston", "university-of-massachusetts-dartmouth": "UMass Dartmouth", "university-of-massachusetts-amherst": "UMass Amherst",
               
    "university-of-alabama-at-birmingham": "UAB", "the-university-of-alabama": "Alabama",
    "metropolitan-state-university-of-denver": "MSU Denver", "university-of-colorado-colorado-springs": "UCCS",
    "university-of-colorado-boulder": "CU Boulder", "colorado-state-university-fort-collins": "Colorado State",
    "university-of-illinois-urbana-champaign": "UIUC", "university-of-illinois-chicago": "UIC",
    "indiana-university-purdue-university-indianapolis": "IU Indianapolis", "indiana-university-bloomington": "Indiana",
    "purdue-university-main-campus": "Purdue", "university-of-south-carolina-columbia": "South Carolina",
    "university-of-georgia": "UGA", "georgia-institute-of-technology-main-campus": "Georgia Tech",
    "university-of-michigan-ann-arbor": "Michigan", "ohio-state-university-main-campus": "Ohio State",
    "university-of-cincinnati-main-campus": "Cincinnati", "ohio-university-main-campus": "Ohio University",
    "kent-state-university-at-kent": "Kent State", "miami-university-oxford": "Miami (Ohio)",
    "the-university-of-texas-at-austin": "UT Austin", "texas-a-and-m-university-college-station": "Texas A&M",
    "louisiana-state-university-and-agricultural-and-mechanical-college": "LSU",
    "tulane-university-of-louisiana": "Tulane", "university-of-washington-seattle-campus": "Washington",
    "arizona-state-university-campus-immersion": "Arizona State", "university-of-missouri-columbia": "Mizzou",
    "university-of-north-carolina-at-chapel-hill": "UNC Chapel Hill", "new-york-university": "NYU",
    "massachusetts-institute-of-technology": "MIT", "california-institute-of-technology": "Caltech",
    "university-of-southern-california": "USC", "university-of-california-los-angeles": "UCLA",
    "university-of-pennsylvania": "Penn", "pennsylvania-state-university-main-campus": "Penn State",
}
RANK_NAMES = {s: n for g in RANKINGS for n, s in g["members"]}



# Clear short names (Nov 21): lists showed "California State" four times, "Wisconsin" six times, "Missouri" next to
# "Mizzou", "North Carolina" for UNC Greensboro. Every school a viewer could misread gets the name students use.
EXTRA_NAMES.update({"st-lawrence-university": "St. Lawrence", "virginia-military-institute": "VMI",
    "citadel-military-college-of-south-carolina": "The Citadel", "amherst-college": "Amherst", "williams-college": "Williams",
    "middlebury-college": "Middlebury", "bowdoin-college": "Bowdoin", "bates-college": "Bates", "colby-college": "Colby",
    "connecticut-college": "Conn College", "hamilton-college": "Hamilton", "trinity-college": "Trinity (Conn.)",
    "dickinson-college": "Dickinson", "franklin-and-marshall-college": "Franklin & Marshall", "gettysburg-college": "Gettysburg",
    "bryn-mawr-college": "Bryn Mawr", "swarthmore-college": "Swarthmore", "haverford-college": "Haverford",
    "mcdaniel-college": "McDaniel", "muhlenberg-college": "Muhlenberg", "ursinus-college": "Ursinus",
    "union-college": "Union", "vassar-college": "Vassar", "hobart-william-smith-colleges": "Hobart and William Smith",
    "skidmore-college": "Skidmore", "bard-college": "Bard", "clarkson-university": "Clarkson",
    "indiana-university-northwest": "IU Northwest", "minnesota-state-university-moorhead": "Minnesota State Moorhead", "austin-peay-state-university": "Austin Peay", "oregon-institute-of-technology": "Oregon Tech", "university-of-arkansas-at-little-rock": "UA Little Rock", "university-of-arkansas-fort-smith": "UA Fort Smith", "auburn-university-at-montgomery": "Auburn Montgomery", "university-of-louisiana-at-lafayette": "UL Lafayette", "university-of-louisiana-at-monroe": "UL Monroe", "university-of-michigan-dearborn": "UM-Dearborn", "university-of-michigan-flint": "UM-Flint", "university-of-minnesota-duluth": "Minnesota Duluth", "university-of-nebraska-at-omaha": "Nebraska Omaha", "university-of-nebraska-at-kearney": "Nebraska Kearney", "rutgers-university-camden": "Rutgers-Camden", "state-university-of-new-york-at-new-paltz": "SUNY New Paltz", "state-university-of-new-york-at-oswego": "SUNY Oswego", "the-university-of-tennessee-martin": "UT Martin", "texas-a-and-m-university-commerce": "East Texas A&M", "west-texas-a-and-m-university": "West Texas A&M", "georgia-college-and-state-university": "Georgia College", "st-thomas-university": "St. Thomas (Florida)", "texas-a-and-m-university-corpus-christi": "Texas A&M-Corpus Christi", "texas-a-and-m-university-kingsville": "Texas A&M-Kingsville", "colorado-state-university-pueblo": "CSU Pueblo", "texas-a-and-m-university-san-antonio": "Texas A&M-San Antonio", "the-university-of-texas-at-tyler": "UT Tyler", "texas-a-and-m-international-university": "Texas A&M International", "texas-a-and-m-university-college-station": "Texas A&M", "prairie-view-a-and-m-university": "Prairie View A&M", "embry-riddle-aeronautical-university-daytona-beach": "Embry-Riddle", "keiser-university-ft-lauderdale": "Keiser", "seminole-state-college-of-florida": "Seminole State", "florida-state-college-at-jacksonville": "FSC Jacksonville",
    "california-state-university-chico": "Chico State", "california-state-university-long-beach": "Long Beach State",
    "california-state-university-fresno": "Fresno State", "california-state-university-fullerton": "Cal State Fullerton",
    "california-state-university-bakersfield": "CSU Bakersfield", "california-state-university-channel-islands": "CSU Channel Islands",
    "california-state-university-dominguez-hills": "CSU Dominguez Hills", "california-state-university-east-bay": "Cal State East Bay",
    "california-state-university-los-angeles": "Cal State LA", "california-state-university-monterey-bay": "CSU Monterey Bay",
    "california-state-university-northridge": "CSUN", "california-state-university-sacramento": "Sac State",
    "california-state-university-san-bernardino": "CSU San Bernardino", "california-state-university-san-marcos": "CSU San Marcos",
    "california-state-university-stanislaus": "Stanislaus State", "california-state-polytechnic-university-humboldt": "Cal Poly Humboldt",
    "california-state-polytechnic-university-pomona": "Cal Poly Pomona", "california-polytechnic-state-university-san-luis-obispo": "Cal Poly",
    "san-diego-state-university": "SDSU", "san-jose-state-university": "SJSU", "san-francisco-state-university": "SF State",
    "sonoma-state-university": "Sonoma State",
    "university-of-wisconsin-milwaukee": "UW-Milwaukee", "university-of-wisconsin-eau-claire": "UW-Eau Claire",
    "university-of-wisconsin-green-bay": "UW-Green Bay", "university-of-wisconsin-la-crosse": "UW-La Crosse",
    "university-of-wisconsin-oshkosh": "UW-Oshkosh", "university-of-wisconsin-platteville": "UW-Platteville",
    "university-of-wisconsin-river-falls": "UW-River Falls", "university-of-wisconsin-stevens-point": "UW-Stevens Point",
    "university-of-wisconsin-whitewater": "UW-Whitewater", "university-of-wisconsin-stout": "UW-Stout",
    "university-of-missouri-kansas-city": "UMKC", "university-of-missouri-st-louis": "UMSL",
    "missouri-university-of-science-and-technology": "Missouri S&T", "washington-university-in-st-louis": "WashU",
    "missouri-state-university-springfield": "Missouri State",
    "university-of-north-carolina-at-greensboro": "UNC Greensboro", "university-of-north-carolina-wilmington": "UNC Wilmington",
    "north-carolina-a-and-t-state-university": "NC A&T", "north-carolina-central-university": "NC Central",
    "university-of-virginia-main-campus": "UVA",
    "university-of-maryland-baltimore": "UMaryland Baltimore", "university-of-maryland-baltimore-county": "UMBC",
    "loyola-university-maryland": "Loyola Maryland", "the-catholic-university-of-america": "Catholic University",
    "florida-agricultural-and-mechanical-university": "FAMU", "prairie-view-a-and-m-university": "Prairie View A&M",
    "southern-university-and-a-and-m-college": "Southern University", "alabama-a-and-m-university": "Alabama A&M",
    "grambling-state-university": "Grambling State", "winston-salem-state-university": "Winston-Salem State",
    "massachusetts-institute-of-technology": "MIT", "rensselaer-polytechnic-institute": "RPI", "worcester-polytechnic-institute": "WPI",
    "stevens-institute-of-technology": "Stevens", "michigan-technological-university": "Michigan Tech",
    "colorado-school-of-mines": "Colorado School of Mines", "rochester-institute-of-technology": "RIT",
    "illinois-institute-of-technology": "Illinois Tech", "louisiana-tech-university": "Louisiana Tech",
    "tennessee-technological-university": "Tennessee Tech", "florida-institute-of-technology": "Florida Tech",
    "loyola-marymount-university": "LMU", "loyola-university-chicago": "Loyola Chicago", "university-of-san-francisco": "University of San Francisco",
    "seattle-university": "Seattle U", "saint-joseph-s-university": "Saint Joseph's", "university-of-detroit-mercy": "Detroit Mercy",
    "university-of-connecticut": "UConn", "st-john-s-university-new-york": "St. John's", "university-of-mississippi": "Ole Miss",
    "university-of-alaska-fairbanks": "Alaska Fairbanks", "university-of-hawaii-at-manoa": "Hawaii", "university-at-buffalo": "University at Buffalo",
    "university-of-nevada-reno": "Nevada", "university-of-new-hampshire-main-campus": "New Hampshire",
    "university-of-new-mexico-main-campus": "New Mexico", "university-of-massachusetts-amherst": "UMass Amherst",
    "university-of-maryland-college-park": "Maryland", "william-and-mary": "William & Mary", "miami-university-oxford": "Miami (Ohio)",
    "brigham-young-university-idaho": "BYU-Idaho", "savannah-college-of-art-and-design": "SCAD", "emerson-college": "Emerson",
    "berklee-college-of-music": "Berklee", "maryville-university-of-saint-louis": "Maryville",
    "university-of-houston-downtown": "UH-Downtown", "university-of-houston-clear-lake": "UH-Clear Lake",
    "southern-illinois-university-carbondale": "SIU Carbondale", "southern-illinois-university-edwardsville": "SIU Edwardsville",
    "case-western-reserve-university": "Case Western", "university-of-akron-main-campus": "Akron", "george-washington-university": "George Washington", "virginia-commonwealth-university": "VCU",
    "university-of-dayton": "Dayton", "university-of-rhode-island": "Rhode Island",
    # Dec 9: clearer on screen. "American" alone reads as a word, and "Denver" sits next to MSU Denver in Colorado lists.
    "american-university": "American University", "university-of-denver": "University of Denver",
    # Dec 9: "North Georgia" and "West Georgia" read as regions on screen.
    "university-of-north-georgia": "University of North Georgia", "university-of-west-georgia": "University of West Georgia",
    # Dec 16 (New Orleans list): "Xavier" alone is the Cincinnati school, "Southern" alone reads as Baton Rouge.
    "xavier-university-of-louisiana": "Xavier of Louisiana", "loyola-university-new-orleans": "Loyola New Orleans",
    "southern-university-at-new-orleans": "Southern University at New Orleans",
})

def short(slug):
    for table in (EXTRA_NAMES, RANK_NAMES, NAMES):
        if slug in table:
            return table[slug]
    c = camp(slug)
    n = c.get("n") or slug.replace("-", " ").title()
    n = re.sub(r"\s*-\s*(Main Campus|Campus Immersion)$", "", n)
    n = re.sub(r"^The ", "", n)
    city = c.get("c", "")
    m = re.match(r"^(.*?)\s*-\s*(.+)$", n)
    if m and m.group(2) == city:
        n = m.group(1)
    if city and n.endswith(f" at {city}"):
        n = n[: -len(f" at {city}")]
    n = re.sub(r"^University of ", "", n)
    n = re.sub(r" University$", "", n)
    return n.strip()


NAME2SLUG = {}
for _table in (NAMES, RANK_NAMES, EXTRA_NAMES):
    for _s, _n in _table.items():
        NAME2SLUG[_n.lower()] = _s

OLD_PAC12 = ["university-of-california-los-angeles", "university-of-southern-california", "stanford-university",
             "university-of-california-berkeley", "university-of-oregon", "oregon-state-university",
             "university-of-washington-seattle-campus", "washington-state-university", "university-of-arizona",
             "arizona-state-university-campus-immersion", "university-of-utah", "university-of-colorado-boulder"]
# Household names, for the "famous universities" grouping and the fame score.
TIER3 = ["harvard-university", "stanford-university", "massachusetts-institute-of-technology", "yale-university",
         "princeton-university", "columbia-university-in-the-city-of-new-york", "university-of-pennsylvania",
         "brown-university", "cornell-university", "dartmouth-college", "duke-university", "university-of-chicago",
         "california-institute-of-technology", "northwestern-university", "johns-hopkins-university",
         "new-york-university", "university-of-southern-california", "university-of-california-los-angeles",
         "university-of-california-berkeley", "university-of-michigan-ann-arbor", "ohio-state-university-main-campus",
         "the-university-of-alabama", "the-university-of-texas-at-austin", "university-of-florida",
         "university-of-notre-dame", "university-of-north-carolina-at-chapel-hill",
         "pennsylvania-state-university-main-campus", "university-of-georgia", "clemson-university",
         "louisiana-state-university-and-agricultural-and-mechanical-college", "georgetown-university",
         "texas-a-and-m-university-college-station", "auburn-university", "florida-state-university"]
TIER3 = [s for s in TIER3 if s in SCENE] + [s for s in SCENE if s.startswith("columbia-university") and s not in TIER3][:1]
POWER = {s for g in RANKINGS if g["s"] in ("big-ten", "sec", "acc", "big-12", "ivy-league", "university-of-california")
         for _, s in g["members"]} | set(OLD_PAC12)
FAMOUS_20 = [s for s in TIER3 if s in (
    "harvard-university", "stanford-university", "massachusetts-institute-of-technology", "yale-university",
    "princeton-university", "university-of-pennsylvania", "brown-university", "cornell-university",
    "dartmouth-college", "duke-university", "university-of-chicago", "california-institute-of-technology",
    "northwestern-university", "johns-hopkins-university", "new-york-university", "university-of-southern-california",
    "university-of-california-los-angeles", "university-of-california-berkeley", "university-of-michigan-ann-arbor",
    "georgetown-university") or s.startswith("columbia-university")]

RIVALRIES = [("university-of-michigan-ann-arbor", "ohio-state-university-main-campus", "The Game"),
             ("the-university-of-alabama", "auburn-university", "the Iron Bowl"),
             ("university-of-southern-california", "university-of-california-los-angeles", "the crosstown rivalry"),
             ("the-university-of-texas-at-austin", "texas-a-and-m-university-college-station", "the Lone Star Showdown"),
             ("university-of-florida", "florida-state-university", "the Sunshine Showdown"),
             ("university-of-north-carolina-at-chapel-hill", "duke-university", "the Tobacco Road rivalry"),
             ("university-of-california-berkeley", "stanford-university", "the Big Game"),
             ("university-of-oregon", "oregon-state-university", "the Oregon rivalry"),
             ("university-of-washington-seattle-campus", "washington-state-university", "the Apple Cup"),
             ("harvard-university", "yale-university", "The Game (the other one)"),
             ("university-of-georgia", "georgia-institute-of-technology-main-campus", "Clean, Old-Fashioned Hate"),
             ("clemson-university", "university-of-south-carolina-columbia", "the Palmetto Bowl"),
             ("indiana-university-bloomington", "purdue-university-main-campus", "the Old Oaken Bucket"),
             ("university-of-arizona", "arizona-state-university-campus-immersion", "the Territorial Cup"),
             ("university-of-virginia-main-campus", "virginia-polytechnic-institute-and-state-university", "the Commonwealth Clash"),
             ("university-of-pittsburgh-pittsburgh-campus", "pennsylvania-state-university-main-campus", "the Backyard Brawl")]
RIVALRIES = [r for r in RIVALRIES if r[0] in SCENE and r[1] in SCENE]

# When a candidate's schools or format line up with what's happening, it gets a boost.
CALENDAR = [
    {"start": "2026-11-20", "end": "2026-11-29", "format": "rivalry", "weight": 0.35,
     "why": "rivalry week (The Game, the Iron Bowl and the Apple Cup are Nov 28)"},
    {"start": "2026-11-23", "end": "2026-11-27", "weight": 0.1, "why": "Thanksgiving week: students heading home"},
    {"start": "2026-12-04", "end": "2026-12-06", "kinds": ["conference"], "weight": 0.15,
     "why": "conference championship weekend"},
    {"start": "2026-12-07", "end": "2026-12-18", "weight": 0.1, "why": "finals: students eating near campus at odd hours"},
    {"start": "2026-11-03", "end": "2027-03-15", "keys": ["conf:acc", "conf:big-12", "conf:big-ten", "conf:sec"],
     "weight": 0.05, "why": "college basketball season"},
]

TWO_YEAR = re.compile(r"Community|Technical|Junior|Digital|Online|Global|Medical|Health Science|Graduate|"
                      r"Seminary|System$|Area |Lone Star|Pikes Peak|Front Range|Harold Washington|Lake County", re.I)
FOUR_YEAR_COLLEGE = re.compile(r"^(Farmingdale|Boston|Dartmouth|Emerson|Hunter|Brooklyn|Queens|Barnard|Lehman|John Jay|City|Berklee|"
                               r"Ithaca|Babson|Bentley|Spelman|Morehouse|Bard|Davidson|Middlebury|Williams|Amherst|"
                               r"Wellesley|Bowdoin|Oberlin|Vassar|Swarthmore|Pomona|Hamilton|Colby|Bates|Skidmore|"
                               r"Kenyon|Grinnell|Carleton|Macalester|Dickinson|Bryn Mawr|Haverford|Smith|Occidental|"
                               r"Reed|Whitman|Trinity|Simmons) College|^College of |CUNY|Baruch", re.I)


# Nov 25: community colleges whose names don't say so (they slipped into "universities" lists), and the
# "University and ... College" names (LSU, Southern University) that the "...College" rule wrongly dropped.
TWO_YEAR_SLUGS = {
    "college-of-alameda", "college-of-central-florida", "college-of-dupage", "college-of-san-mateo",
    "college-of-southern-idaho", "college-of-southern-maryland", "college-of-southern-nevada", "college-of-the-canyons",
    "college-of-the-desert", "college-of-the-mainland", "college-of-the-sequoias", "college-of-western-idaho",
    "city-college-of-san-francisco", "city-colleges-of-chicago-harry-s-truman-college", "city-colleges-of-chicago-malcolm-x-college",
    "city-colleges-of-chicago-richard-j-daley-college", "city-colleges-of-chicago-wilbur-wright-college",
    "county-college-of-morris", "rowan-college-at-burlington-county", "rowan-college-of-south-jersey-gloucester-campus",
    "ucnj-union-college-of-union-county-new-jersey", "pierce-college-district",
    "florida-state-college-at-jacksonville", "seminole-state-college-of-florida", "state-college-of-florida-manatee-sarasota",
    "lamar-institute-of-technology"}


def four_year(slug):
    if slug in TWO_YEAR_SLUGS:
        return False
    n = CAMP.get(slug, {}).get("n", "")
    if TWO_YEAR.search(n):
        return False
    if re.search(r"\bUniversity and\b.*College$", n):
        return True
    if re.search(r"College( System)?$", n) and not FOUR_YEAR_COLLEGE.search(n):
        return False
    return True


def fame(slug):
    if slug in TIER3:
        return 3.0
    if slug in POWER:
        return 2.0
    return 1.5 if CAMP.get(slug, {}).get("sz", 0) >= 5 else 1.0


def fame_by_name(name):
    s = NAME2SLUG.get(name.strip().lower())
    return fame(s) if s else 1.0


# ---- groupings and rankings ---------------------------------------------------

METRICS = {
    "w": {"value": lambda p: p.get("w"), "phrase": "restaurants within a 10-minute walk",
          "of_campus": "restaurants within a 10-minute walk of campus", "label": "places to eat within a 10-minute walk",
          "method": "Places to eat within half a mile of each campus's center, using Overture Maps listings."},
    # Part 2s only (a hit, re-ranked with a wider circle): a mile is about a 20-minute walk.
    "mile": {"value": lambda p: p.get("n"), "phrase": "restaurants within a mile",
             "of_campus": "restaurants within a mile of campus", "label": "places to eat within a mile",
             "method": "Places to eat within a mile of each campus's center, using Overture Maps listings."},
    "street": {"value": lambda p: (p.get("st") or [[None, None]])[0][1], "phrase": "places to eat on one street",
               "of_campus": "places to eat on its busiest food street", "label": None,
               "method": "Places to eat on each campus's busiest street, within a mile of its center, using Overture Maps listings."},
}


def comparable(slug, metric):
    p = SCENE.get(slug)
    if not p or METRICS[metric]["value"](p) is None:
        return False
    return metric != "street" or p.get("r") == 1.0


def ranking(members, metric):
    vals = [(s, METRICS[metric]["value"](SCENE[s])) for s in members]
    vals.sort(key=lambda x: (-x[1], short(x[0])))
    return [(1 + sum(1 for _, w in vals if w > v), s, v) for s, v in vals]


# Mostly-online universities: their enrollment puts them in "10,000+ students" lists, but their address is an
# office, so "restaurants within a 10-minute walk of campus" means nothing for them.
ONLINE_ONLY = {"wichita-state-university-campus-of-applied-sciences-and-technology", "embry-riddle-aeronautical-university-worldwide", "northcentral-university", "northeastern-university-professional-programs",  # (and duplicate campus listings)
                "university-of-the-people", "western-governors-university", "national-university", "excelsior-university",
               "southern-new-hampshire-university", "university-of-phoenix-arizona", "purdue-university-global",
               "capella-university", "walden-university", "american-public-university-system",
               # Nov 26: online arms that showed up in the 5,000+ state lists (World Campus sits on Penn State's address)
               "pennsylvania-state-university-world-campus", "university-of-arkansas-grantham", "thomas-edison-state-university",
               "empire-state-university", "franklin-university"}



NEW_GROUPS = [
    ("group:flagships", "famous", "Which state flagship university", "State flagship universities", "{n} state flagship universities",
     "Send this to a friend at their state's flagship.", "state flagship",
     ["the-university-of-alabama", "university-of-alaska-fairbanks", "university-of-arizona", "university-of-arkansas",
      "university-of-california-berkeley", "university-of-colorado-boulder", "university-of-connecticut", "university-of-delaware",
      "university-of-florida", "university-of-georgia", "university-of-hawaii-at-manoa", "university-of-idaho",
      "university-of-illinois-urbana-champaign", "indiana-university-bloomington", "university-of-iowa", "university-of-kansas",
      "university-of-kentucky", "louisiana-state-university-and-agricultural-and-mechanical-college", "university-of-maine",
      "university-of-maryland-college-park", "university-of-massachusetts-amherst", "university-of-michigan-ann-arbor",
      "university-of-minnesota-twin-cities", "university-of-mississippi", "university-of-missouri-columbia", "the-university-of-montana",
      "university-of-nebraska-lincoln", "university-of-nevada-reno", "university-of-new-hampshire-main-campus",
      "rutgers-university-new-brunswick", "university-of-new-mexico-main-campus", "university-at-buffalo",
      "university-of-north-carolina-at-chapel-hill", "university-of-north-dakota", "ohio-state-university-main-campus",
      "university-of-oklahoma-norman-campus", "university-of-oregon", "pennsylvania-state-university-main-campus",
      "university-of-rhode-island", "university-of-south-carolina-columbia", "university-of-south-dakota",
      "the-university-of-tennessee-knoxville", "the-university-of-texas-at-austin", "university-of-utah", "university-of-vermont",
      "university-of-virginia-main-campus", "university-of-washington-seattle-campus", "west-virginia-university",
      "university-of-wisconsin-madison", "university-of-wyoming"]),
    ("conf:big-east", "conference", "Which Big East school", "Big East schools", "{n} of the 11 Big East schools",
     "Send this to your friend at another Big East school.", "Big East school",
     ["university-of-connecticut", "villanova-university", "georgetown-university", "marquette-university", "creighton-university",
      "xavier-university", "butler-university", "st-john-s-university-new-york", "seton-hall-university", "depaul-university"]),
    ("group:hbcu", "famous", "Which HBCU", "HBCUs", "{n} HBCUs",
     "Send this to your friend at another HBCU.", "HBCU",
     ["howard-university", "florida-agricultural-and-mechanical-university", "north-carolina-a-and-t-state-university",
      "prairie-view-a-and-m-university", "southern-university-and-a-and-m-college", "jackson-state-university",
      "morgan-state-university", "tennessee-state-university", "grambling-state-university", "north-carolina-central-university",
      "alabama-a-and-m-university", "texas-southern-university", "delaware-state-university", "norfolk-state-university",
      "bowie-state-university", "virginia-state-university", "fayetteville-state-university", "winston-salem-state-university",
      "albany-state-university", "central-state-university"]),
    ("group:jesuit", "famous", "Which Jesuit university", "Jesuit universities", "{n} Jesuit universities",
     "Send this to your friend at another Jesuit school.", "Jesuit university",
     ["georgetown-university", "boston-college", "fordham-university", "marquette-university", "gonzaga-university",
      "santa-clara-university", "loyola-marymount-university", "loyola-university-chicago", "loyola-university-maryland",
      "saint-louis-university", "university-of-san-francisco", "seattle-university", "saint-joseph-s-university",
      "fairfield-university", "regis-university", "university-of-detroit-mercy", "creighton-university", "xavier-university"]),
    ("group:tech", "famous", "Which tech school", "Tech schools", "{n} tech schools",
     "Send this to your friend at another tech school.", "tech school",
     ["massachusetts-institute-of-technology", "carnegie-mellon-university", "rensselaer-polytechnic-institute",
      "worcester-polytechnic-institute", "stevens-institute-of-technology", "california-polytechnic-state-university-san-luis-obispo",
      "michigan-technological-university", "colorado-school-of-mines", "rochester-institute-of-technology",
      "illinois-institute-of-technology", "louisiana-tech-university", "tennessee-technological-university",
      "florida-institute-of-technology", "texas-tech-university", "virginia-polytechnic-institute-and-state-university",
      "georgia-institute-of-technology-main-campus", "new-jersey-institute-of-technology"]),
    ("system:csu", "system", "Which Cal State campus", "Cal State campuses", "{n} Cal State campuses",
     "Send this to your friend at another Cal State.", "Cal State campus",
     ["california-state-university-bakersfield", "california-state-university-channel-islands", "california-state-university-chico",
      "california-state-university-dominguez-hills", "california-state-university-east-bay", "california-state-university-fresno",
      "california-state-university-fullerton", "california-state-university-long-beach", "california-state-university-los-angeles",
      "california-state-university-monterey-bay", "california-state-university-northridge", "california-state-university-sacramento",
      "california-state-university-san-bernardino", "california-state-university-san-marcos", "california-state-university-stanislaus",
      "california-state-polytechnic-university-humboldt", "california-state-polytechnic-university-pomona",
      "california-polytechnic-state-university-san-luis-obispo", "san-diego-state-university", "san-jose-state-university",
      "san-francisco-state-university", "sonoma-state-university"]),
    ("conf:a-10", "conference", "Which Atlantic 10 school", "Atlantic 10 schools", "{n} of the 14 Atlantic 10 schools",
     "Send this to your friend at another A-10 school.", "Atlantic 10 school",
     ["university-of-dayton", "duquesne-university", "fordham-university", "george-mason-university", "george-washington-university",
      "loyola-university-chicago", "university-of-rhode-island", "saint-joseph-s-university", "saint-louis-university",
      "virginia-commonwealth-university"]),
    ("group:public-ivies", "famous", "Which Public Ivy", "The original Public Ivies", "The {n} original Public Ivies",
     "Send this to your friend at another Public Ivy.", "Public Ivy",
     ["william-and-mary", "miami-university-oxford", "university-of-michigan-ann-arbor", "university-of-north-carolina-at-chapel-hill",
      "the-university-of-texas-at-austin", "university-of-virginia-main-campus", "university-of-vermont",
      "university-of-california-berkeley", "university-of-california-los-angeles"]),
    # Nov 23: more conferences so 8 countdowns a day can run without repeating a ranking.
    # Nov 25: memberships updated for 2026-27 (the July 1, 2026 realignment). Full members only, never football-only
    # affiliates. The Mountain West (added Nov 28 as "8 of the 10", without Air Force and Grand Canyon); Tulsa (American) and Portland and Saint Mary's (WCC) are not in the data, so those titles
    # say "n of the N". Check memberships again each July.
    # Nov 27: mid-major conferences, 2026-27 full members (checked Nov 27). Members missing from our data are
    # left out and the title says "n of the N": MVC (Drake, Evansville, Valparaiso), Horizon (IU Indianapolis),
    # SoCon (Furman, The Citadel, VMI, Wofford), America East (Bryant), MEAC (Coppin State, UMES, SC State), CAA (Hampton).
    ("conf:mvc", "conference", "Which Missouri Valley school", "Missouri Valley schools", "{n} of the 11 Missouri Valley schools",
     "Send this to your friend at another Missouri Valley school.", "Missouri Valley school",
     ["belmont-university", "bradley-university", "illinois-state-university", "indiana-state-university",
      "murray-state-university", "university-of-northern-iowa", "southern-illinois-university-carbondale",
      "university-of-illinois-chicago"]),
    ("conf:horizon", "conference", "Which Horizon League school", "Horizon League schools", "{n} of the 12 Horizon League schools",
     "Send this to your friend at another Horizon League school.", "Horizon League school",
     ["cleveland-state-university", "university-of-detroit-mercy", "university-of-wisconsin-green-bay",
      "university-of-wisconsin-milwaukee", "northern-kentucky-university", "oakland-university", "purdue-university-fort-wayne",
      "robert-morris-university", "wright-state-university-main-campus", "youngstown-state-university",
      "northern-illinois-university"]),
    ("conf:socon", "conference", "Which SoCon school", "SoCon schools", "{n} of the 11 Southern Conference schools",
     "Send this to your friend at another SoCon school.", "SoCon school",
     ["the-university-of-tennessee-chattanooga", "east-tennessee-state-university", "mercer-university",
      "university-of-north-carolina-at-greensboro", "samford-university", "western-carolina-university",
      "tennessee-technological-university"]),
    ("conf:america-east", "conference", "Which America East school", "America East schools", "{n} of the 9 America East schools",
     "Send this to your friend at another America East school.", "America East school",
     ["binghamton-university", "university-of-maine", "university-of-new-hampshire-main-campus",
      "new-jersey-institute-of-technology", "suny-at-albany", "university-of-massachusetts-lowell",
      "university-of-maryland-baltimore-county", "university-of-vermont"]),
    ("conf:meac", "conference", "Which MEAC school", "MEAC schools", "{n} of the 8 MEAC schools",
     "Send this to your friend at another MEAC school.", "MEAC school",
     ["delaware-state-university", "howard-university", "morgan-state-university", "norfolk-state-university",
      "north-carolina-central-university"]),
    ("conf:caa", "conference", "Which CAA school", "CAA schools", "{n} of the 13 CAA schools",
     "Send this to your friend at another CAA school.", "CAA school",
     ["campbell-university", "college-of-charleston", "drexel-university", "elon-university", "hofstra-university",
      "monmouth-university", "north-carolina-a-and-t-state-university", "northeastern-university", "stony-brook-university",
      "towson-university", "university-of-north-carolina-wilmington", "william-and-mary"]),
    ("conf:big-sky", "conference", "Which Big Sky school", "Big Sky schools", "All {n} Big Sky schools",
     "Send this to your friend at another Big Sky school.", "Big Sky school",
     ["eastern-washington-university", "university-of-idaho", "idaho-state-university", "the-university-of-montana",
      "montana-state-university", "northern-arizona-university", "university-of-northern-colorado",
      "portland-state-university", "weber-state-university", "southern-utah-university", "utah-tech-university"]),
    # Nov 26: SUNY campuses with 5,000+ students, and the UAA (eight private research universities).
    ("system:suny", "system", "Which SUNY campus", "SUNY campuses", "{n} SUNY campuses with 5,000+ students",
     "Send this to your friend at another SUNY school.", "SUNY campus",
     ["stony-brook-university", "university-at-buffalo", "binghamton-university", "suny-at-albany", "farmingdale-state-college",
      "fashion-institute-of-technology", "suny-brockport", "suny-buffalo-state-university", "suny-cortland", "suny-oneonta",
      "state-university-of-new-york-at-new-paltz", "state-university-of-new-york-at-oswego"]),
    ("conf:uaa", "conference", "Which UAA university", "UAA universities", "All {n} UAA universities",
     "Send this to your friend at another UAA school.", "UAA university",
     ["brandeis-university", "carnegie-mellon-university", "case-western-reserve-university", "emory-university",
      "new-york-university", "university-of-rochester", "university-of-chicago", "washington-university-in-st-louis"]),
    # Nov 26: CUNY's senior colleges (Medgar Evers is not in the data, so the title says "n of the 11").
    ("system:cuny", "system", "Which CUNY college", "CUNY senior colleges", "{n} of CUNY's 11 senior colleges",
     "Send this to your friend at another CUNY college.", "CUNY senior college",
     ["cuny-bernard-m-baruch-college", "cuny-brooklyn-college", "cuny-city-college", "cuny-hunter-college",
      "cuny-john-jay-college-of-criminal-justice", "cuny-lehman-college", "cuny-new-york-city-college-of-technology",
      "cuny-queens-college", "college-of-staten-island-cuny", "cuny-york-college"]),
    ("conf:pac12", "conference", "Which Pac-12 school", "Pac-12 schools", "All {n} schools in the new Pac-12",
     "Send this to your friend at another Pac-12 school.", "Pac-12 school",
     ["boise-state-university", "colorado-state-university-fort-collins", "california-state-university-fresno", "gonzaga-university",
      "oregon-state-university", "san-diego-state-university", "texas-state-university", "utah-state-university",
      "washington-state-university"]),
    ("conf:aac", "conference", "Which American Conference school", "American Conference schools", "{n} of the 13 American Conference schools",
     "Send this to your friend at another American Conference school.", "American Conference school",
     ["university-of-north-carolina-at-charlotte", "east-carolina-university", "florida-atlantic-university", "university-of-memphis", "university-of-north-texas", "rice-university", "university-of-south-florida", "temple-university", "tulane-university-of-louisiana", "university-of-alabama-at-birmingham", "the-university-of-texas-at-san-antonio", "wichita-state-university"]),
    ("conf:mac", "conference", "Which MAC school", "MAC schools", "All {n} MAC schools",
     "Send this to your friend at another MAC school.", "MAC school",
     ["university-of-akron-main-campus", "ball-state-university", "bowling-green-state-university-main-campus", "university-at-buffalo", "central-michigan-university", "eastern-michigan-university", "kent-state-university-at-kent", "university-of-massachusetts-amherst", "miami-university-oxford", "ohio-university-main-campus", "university-of-toledo", "western-michigan-university"]),
    ("conf:sun-belt", "conference", "Which Sun Belt school", "Sun Belt schools", "All {n} Sun Belt schools",
     "Send this to your friend at another Sun Belt school.", "Sun Belt school",
     ["appalachian-state-university", "arkansas-state-university", "coastal-carolina-university", "georgia-southern-university", "georgia-state-university", "james-madison-university", "university-of-louisiana-at-lafayette", "university-of-louisiana-at-monroe", "louisiana-tech-university", "marshall-university", "old-dominion-university", "university-of-south-alabama", "university-of-southern-mississippi", "troy-university"]),
    ("conf:cusa", "conference", "Which Conference USA school", "Conference USA schools", "All {n} Conference USA schools",
     "Send this to your friend at another Conference USA school.", "Conference USA school",
     ["university-of-delaware", "florida-international-university", "jacksonville-state-university", "kennesaw-state-university", "liberty-university", "middle-tennessee-state-university", "missouri-state-university-springfield", "new-mexico-state-university-main-campus", "sam-houston-state-university", "western-kentucky-university"]),
    ("conf:wcc", "conference", "Which West Coast Conference school", "West Coast Conference schools", "{n} of the 10 West Coast Conference schools",
     "Send this to your friend at another West Coast Conference school.", "West Coast Conference school",
     ["university-of-denver", "loyola-marymount-university", "pepperdine-university", "university-of-san-diego", "university-of-san-francisco", "santa-clara-university", "seattle-university", "university-of-the-pacific"]),
    # Nov 27 (for Dec 9 on): 2026-27 full members, checked Nov 27, all in our data. Big West: Hawaii and UC Davis
    # left for the Mountain West on July 1, 2026; California Baptist, Sacramento State and Utah Valley joined (12).
    # Summit League: Denver left for the WCC, leaving 8.
    ("conf:big-west", "conference", "Which Big West school", "Big West schools", "All {n} Big West schools",
     "Send this to your friend at another Big West school.", "Big West school",
     ["california-polytechnic-state-university-san-luis-obispo", "california-state-university-bakersfield",
      "california-state-university-fullerton", "california-state-university-northridge", "california-state-university-long-beach",
      "university-of-california-irvine", "university-of-california-riverside", "university-of-california-san-diego",
      "university-of-california-santa-barbara", "california-baptist-university", "california-state-university-sacramento",
      "utah-valley-university"]),
    ("conf:summit", "conference", "Which Summit League school", "Summit League schools", "All {n} Summit League schools",
     "Send this to your friend at another Summit League school.", "Summit League school",
     ["university-of-missouri-kansas-city", "university-of-north-dakota", "north-dakota-state-university-main-campus",
      "university-of-nebraska-at-omaha", "oral-roberts-university", "university-of-south-dakota", "south-dakota-state-university",
      "university-of-st-thomas"]),
    # Nov 28: 2026-27 full members, checked Nov 28. OVC: 9 after Tennessee Tech (to the SoCon) and Little Rock left on
    # July 1, 2026. Southland: 12 (Houston Christian is not in our data). SWAC: 12 (Alabama State, Alcorn State,
    # Bethune-Cookman, Mississippi Valley State and Arkansas-Pine Bluff are not). Mountain West: 10 (Air Force and Grand
    # Canyon are not). UT System: the 9 universities on the system's own list, Stephen F. Austin included (joined 2023).
    # PASSHE: Pennsylvania's 10 state-owned universities (Cheyney is not in our data).
    ("conf:ovc", "conference", "Which OVC school", "OVC schools", "All {n} OVC schools",
     "Send this to your friend at another OVC school.", "OVC school",
     ["eastern-illinois-university", "lindenwood-university", "morehead-state-university",
      "southern-illinois-university-edwardsville", "southeast-missouri-state-university", "university-of-southern-indiana",
      "tennessee-state-university", "the-university-of-tennessee-martin", "western-illinois-university"]),
    ("system:ut", "system", "Which UT System university", "UT System universities", "All {n} UT System universities",
     "Send this to your friend at another UT System school.", "UT System university",
     ["the-university-of-texas-at-arlington", "the-university-of-texas-at-austin", "the-university-of-texas-at-dallas",
      "the-university-of-texas-at-el-paso", "the-university-of-texas-permian-basin", "the-university-of-texas-rio-grande-valley",
      "the-university-of-texas-at-san-antonio", "stephen-f-austin-state-university", "the-university-of-texas-at-tyler"]),
    ("conf:mw", "conference", "Which Mountain West school", "Mountain West schools", "{n} of the 10 Mountain West schools",
     "Send this to your friend at another Mountain West school.", "Mountain West school",
     ["university-of-nevada-reno", "university-of-new-mexico-main-campus", "san-jose-state-university",
      "university-of-nevada-las-vegas", "university-of-wyoming", "university-of-hawaii-at-manoa",
      "university-of-california-davis", "the-university-of-texas-at-el-paso"]),
    ("conf:southland", "conference", "Which Southland school", "Southland schools", "{n} of the 12 Southland schools",
     "Send this to your friend at another Southland school.", "Southland school",
     ["university-of-the-incarnate-word", "lamar-university", "mcneese-state-university", "university-of-new-orleans",
      "nicholls-state-university", "northwestern-state-university-of-louisiana", "southeastern-louisiana-university",
      "texas-a-and-m-university-corpus-christi", "texas-a-and-m-university-commerce",
      "the-university-of-texas-rio-grande-valley", "stephen-f-austin-state-university"]),
    ("conf:swac", "conference", "Which SWAC school", "SWAC schools", "{n} of the 12 SWAC schools",
     "Send this to your friend at another SWAC school.", "SWAC school",
     ["alabama-a-and-m-university", "florida-agricultural-and-mechanical-university", "grambling-state-university",
      "jackson-state-university", "prairie-view-a-and-m-university", "southern-university-and-a-and-m-college",
      "texas-southern-university"]),
    ("system:passhe", "system", "Which PASSHE university", "PASSHE universities", "{n} of the 10 PASSHE universities",
     "Send this to your friend at another PASSHE school.", "PASSHE university",
     ["west-chester-university-of-pennsylvania", "kutztown-university-of-pennsylvania", "millersville-university-of-pennsylvania",
      "slippery-rock-university-of-pennsylvania", "shippensburg-university-of-pennsylvania",
      "east-stroudsburg-university-of-pennsylvania", "indiana-university-of-pennsylvania-main-campus",
      "commonwealth-university-of-pennsylvania", "pennsylvania-western-university"]),
    # Nov 29. UAC: the United Athletic Conference's 9 full members for 2026-27 (the WAC renamed; Austin Peay, Central
    # Arkansas, Eastern Kentucky, North Alabama and West Georgia came from the ASUN, Little Rock from the OVC), checked
    # Nov 29. The ASUN is not a group: 4 of its 2026-27 members are in our data. State capitals: every university in our
    # data in a state capital with 20,000+ students (size 5); CU Denver/Anschutz is left out because its point is the
    # Anschutz campus in Aurora. Tigers, Bulldogs, Wildcats: four-year schools in our data whose teams have that name (many
    # small colleges with those names are not in our data), so those titles never say "all". Land-grant: the 1862
    # land-grant university of each state, plus MIT (Massachusetts has two); it shares 4+ schools with each of the Tigers,
    # Wildcats and capitals lists (2 with the Bulldogs), so it never runs on the same day as them.
    ("conf:uac", "conference", "Which UAC school", "UAC schools", "All {n} United Athletic Conference schools",
     "Send this to your friend at another UAC school.", "UAC school",
     ["abilene-christian-university", "austin-peay-state-university", "university-of-central-arkansas", "eastern-kentucky-university",
      "university-of-north-alabama", "tarleton-state-university", "university-of-west-georgia",
      "the-university-of-texas-at-arlington", "university-of-arkansas-at-little-rock"]),
    ("group:capitals", "famous", "Which capital-city university", "Capital-city universities", "{n} big universities in state capitals",
     "Send this to a friend at another capital-city school.", "big university in a state capital",
     ["georgia-state-university", "northeastern-university", "virginia-commonwealth-university", "the-university-of-texas-at-austin",
      "university-of-nebraska-lincoln", "university-of-wisconsin-madison", "ohio-state-university-main-campus",
      "north-carolina-state-university-at-raleigh", "boston-university", "florida-state-university",
      "university-of-south-carolina-columbia", "louisiana-state-university-and-agricultural-and-mechanical-college",
      "georgia-institute-of-technology-main-campus", "california-state-university-sacramento",
      "indiana-university-purdue-university-indianapolis", "university-of-utah", "boise-state-university"]),
    ("group:tigers", "famous", "Which Tigers school", "Tigers schools", "{n} schools whose teams are the Tigers",
     "Send this to a friend at another Tigers school.", "Tigers school",
     ["clemson-university", "louisiana-state-university-and-agricultural-and-mechanical-college", "auburn-university",
      "university-of-missouri-columbia", "university-of-memphis", "princeton-university", "towson-university",
      "university-of-the-pacific", "rochester-institute-of-technology", "jackson-state-university", "tennessee-state-university",
      "grambling-state-university", "texas-southern-university", "fort-hays-state-university"]),
    ("group:bulldogs", "famous", "Which Bulldogs school", "Bulldogs schools", "{n} schools whose teams are the Bulldogs",
     "Send this to a friend at another Bulldogs school.", "Bulldogs school",
     ["university-of-georgia", "mississippi-state-university", "yale-university", "gonzaga-university", "butler-university",
      "california-state-university-fresno", "louisiana-tech-university", "samford-university", "alabama-a-and-m-university",
      "ferris-state-university", "university-of-minnesota-duluth", "southwestern-oklahoma-state-university",
      "bowie-state-university"]),
    ("group:wildcats", "famous", "Which Wildcats school", "Wildcats schools", "{n} schools whose teams are the Wildcats",
     "Send this to a friend at another Wildcats school.", "Wildcats school",
     ["university-of-kentucky", "university-of-arizona", "kansas-state-university", "northwestern-university", "villanova-university",
      "university-of-new-hampshire-main-campus", "weber-state-university", "california-state-university-chico",
      "central-washington-university", "northern-michigan-university", "abilene-christian-university", "wilmington-university"]),
    # Huskies: Houston Christian is not in our data; Commonwealth University (Bloomsburg's Huskies, Lock Haven's Bald Eagles)
    # is left out. Eagles: not Golden Eagles (Marquette, Southern Miss...); Coppin State, Winthrop, Mary Washington and
    # Carson-Newman are not in our data. Panthers: its #1 is Georgia State, #1 of the capitals on Dec 10b, so not before Dec 13.
    ("group:huskies", "famous", "Which Huskies school", "Huskies schools", "{n} schools whose teams are the Huskies",
     "Send this to a friend at another Huskies school.", "Huskies school",
     ["university-of-connecticut", "university-of-washington-seattle-campus", "northeastern-university", "northern-illinois-university",
      "michigan-technological-university", "saint-cloud-state-university", "university-of-southern-maine"]),
    ("group:eagles", "famous", "Which Eagles school", "Eagles schools", "{n} schools whose teams are the Eagles",
     "Send this to a friend at another Eagles school.", "Eagles school",
     ["boston-college", "eastern-michigan-university", "georgia-southern-university", "eastern-washington-university",
      "american-university", "north-carolina-central-university", "morehead-state-university", "florida-gulf-coast-university",
      "university-of-wisconsin-la-crosse", "embry-riddle-aeronautical-university-daytona-beach", "biola-university"]),
    ("group:panthers", "famous", "Which Panthers school", "Panthers schools", "{n} schools whose teams are the Panthers",
     "Send this to a friend at another Panthers school.", "Panthers school",
     ["university-of-pittsburgh-pittsburgh-campus", "georgia-state-university", "florida-international-university",
      "university-of-northern-iowa", "prairie-view-a-and-m-university", "university-of-wisconsin-milwaukee",
      "eastern-illinois-university", "high-point-university", "chapman-university", "florida-institute-of-technology",
      "adelphi-university"]),
    ("group:rams", "famous", "Which Rams school", "Rams schools", "{n} schools whose teams are the Rams",
     "Send this to a friend at another Rams school.", "Rams school",
     ["colorado-state-university-fort-collins", "virginia-commonwealth-university", "fordham-university",
      "university-of-rhode-island", "angelo-state-university", "winston-salem-state-university",
      "framingham-state-university", "suffolk-university"]),
    ("group:spartans", "famous", "Which Spartans school", "Spartans schools", "{n} schools whose teams are the Spartans",
     "Send this to a friend at another Spartans school.", "Spartans school",
     ["michigan-state-university", "san-jose-state-university", "university-of-north-carolina-at-greensboro",
      "the-university-of-tampa", "case-western-reserve-university", "norfolk-state-university"]),
    ("group:aggies", "famous", "Which Aggies school", "Aggies schools", "{n} schools whose teams are the Aggies",
     "Send this to a friend at another Aggies school.", "Aggies school",
     ["texas-a-and-m-university-college-station", "utah-state-university", "new-mexico-state-university-main-campus",
      "university-of-california-davis", "north-carolina-a-and-t-state-university"]),
    ("group:trojans", "famous", "Which Trojans school", "Trojans schools", "{n} schools whose teams are the Trojans",
     "Send this to a friend at another Trojans school.", "Trojans school",
     ["university-of-southern-california", "troy-university", "university-of-arkansas-at-little-rock",
      "virginia-state-university", "dakota-state-university"]),
    ("conf:maac", "conference", "Which MAAC school", "MAAC schools", "{n} MAAC schools",
     "Send this to your friend at another MAAC school.", "MAAC school",
     ["fairfield-university", "marist-college", "merrimack-college", "quinnipiac-university", "sacred-heart-university"]),
    ("group:land-grant", "famous", "Which land-grant university", "Land-grant universities", "{n} land-grant universities",
     "Send this to a friend at another land-grant school.", "land-grant university",
     ["auburn-university", "university-of-alaska-fairbanks", "university-of-arizona", "university-of-arkansas",
      "university-of-california-berkeley", "colorado-state-university-fort-collins", "university-of-connecticut",
      "university-of-delaware", "university-of-florida", "university-of-georgia", "university-of-hawaii-at-manoa",
      "university-of-idaho", "university-of-illinois-urbana-champaign", "purdue-university-main-campus", "iowa-state-university",
      "kansas-state-university", "university-of-kentucky", "louisiana-state-university-and-agricultural-and-mechanical-college",
      "university-of-maine", "university-of-maryland-college-park", "university-of-massachusetts-amherst",
      "massachusetts-institute-of-technology", "michigan-state-university", "university-of-minnesota-twin-cities",
      "mississippi-state-university", "university-of-missouri-columbia", "montana-state-university",
      "university-of-nebraska-lincoln", "university-of-nevada-reno", "university-of-new-hampshire-main-campus",
      "rutgers-university-new-brunswick", "new-mexico-state-university-main-campus", "cornell-university",
      "north-carolina-state-university-at-raleigh", "north-dakota-state-university-main-campus",
      "ohio-state-university-main-campus", "oklahoma-state-university-main-campus", "oregon-state-university",
      "pennsylvania-state-university-main-campus", "university-of-rhode-island", "clemson-university",
      "south-dakota-state-university", "the-university-of-tennessee-knoxville", "texas-a-and-m-university-college-station",
      "utah-state-university", "university-of-vermont", "virginia-polytechnic-institute-and-state-university",
      "washington-state-university", "west-virginia-university", "university-of-wisconsin-madison", "university-of-wyoming"]),
    # Four more team names (checked Dec 1): none shares a school with the land-grant list or with each other, so all four
    # can run on the land-grant's day. Bears: Lenoir-Rhyne is not in our data; not Golden Bears (Cal, Kutztown) or Black
    # Bears (Maine). Owls: Keene State, Bryn Mawr and MUW are not in our data. Cardinals: not Stanford (the Cardinal, a
    # color, singular); Wesleyan (CT), North Central and Plattsburgh are not in our data. Lions: Texas A&M-Commerce is
    # East Texas A&M since 2025 (EXTRA_NAMES); not Nittany Lions (Penn State). Southeastern Louisiana is in the UL System,
    # so the Lions never run on the same day as a UL System list. Too thin in our data on Dec 1: Pirates (2), Hornets (3),
    # Broncos (4), Mavericks (4), Jaguars (4), Bearcats (3), Titans (3), Falcons (3), the Patriot League (4 of 10).
    ("group:bears", "famous", "Which Bears school", "Bears schools", "{n} schools whose teams are the Bears",
     "Send this to a friend at another Bears school.", "Bears school",
     ["baylor-university", "missouri-state-university-springfield", "brown-university", "university-of-northern-colorado",
      "mercer-university", "university-of-central-arkansas", "morgan-state-university", "washington-university-in-st-louis",
      "bridgewater-state-university"]),
    ("group:owls", "famous", "Which Owls school", "Owls schools", "{n} schools whose teams are the Owls",
     "Send this to a friend at another Owls school.", "Owls school",
     ["temple-university", "rice-university", "florida-atlantic-university", "kennesaw-state-university",
      "southern-connecticut-state-university", "westfield-state-university", "oregon-institute-of-technology"]),
    ("group:cardinals", "famous", "Which Cardinals school", "Cardinals schools", "{n} schools whose teams are the Cardinals",
     "Send this to a friend at another Cardinals school.", "Cardinals school",
     ["university-of-louisville", "ball-state-university", "lamar-university", "university-of-the-incarnate-word",
      "saginaw-valley-state-university", "the-catholic-university-of-america"]),
    ("group:lions", "famous", "Which Lions school", "Lions schools", "{n} schools whose teams are the Lions",
     "Send this to a friend at another Lions school.", "Lions school",
     ["columbia-university-in-the-city-of-new-york", "loyola-marymount-university", "southeastern-louisiana-university",
      "texas-a-and-m-university-commerce", "university-of-north-alabama", "lindenwood-university", "emerson-college"]),
    # Dec 5: five more new lists for Dec 14 and 14b, with no school shared between them or with the Massachusetts video
    # that moved from Dec 5 to Dec 14b. The UL System has 9 universities; UL Monroe is not in our data ("8 of the 9").
    # Texas A&M System: Texarkana, Central Texas and Victoria are not in our data, so the title never says "all".
    # Cougars: Chicago State is not in our data. Bobcats: Frostburg State and Bates are not; St. Thomas University
    # (Miami Gardens, FL; stubobcats.com) was added on Dec 5 because five Bobcats ran 27.9 s. Golden Eagles are not Eagles
    # (Dec 11b); Charleston (WV) and Minnesota Crookston are not in our data. Too thin on Dec 5: Bison (3), Pioneers (3),
    # Mustangs (3), Mountaineers (3), Hawks (3), Bulls (2), Knights (1); New Orleans (2) and San Antonio (3) as cities.
    ("system:ul", "system", "Which UL System university", "UL System universities", "{n} of the 9 UL System universities",
     "Send this to your friend at another UL System school.", "UL System university",
     ["university-of-louisiana-at-lafayette", "louisiana-tech-university", "mcneese-state-university",
      "northwestern-state-university-of-louisiana", "university-of-new-orleans", "southeastern-louisiana-university",
      "grambling-state-university", "nicholls-state-university"]),
    ("system:tamus", "system", "Which Texas A&M System university", "Texas A&M System universities",
     "{n} Texas A&M System universities", "Send this to your friend at another Texas A&M System school.",
     "Texas A&M System university",
     ["texas-a-and-m-university-college-station", "west-texas-a-and-m-university", "tarleton-state-university",
      "texas-a-and-m-university-commerce", "texas-a-and-m-university-corpus-christi", "texas-a-and-m-university-kingsville",
      "texas-a-and-m-international-university", "prairie-view-a-and-m-university", "texas-a-and-m-university-san-antonio"]),
    ("group:cougars", "famous", "Which Cougars school", "Cougars schools", "{n} schools whose teams are the Cougars",
     "Send this to a friend at another Cougars school.", "Cougars school",
     ["brigham-young-university", "university-of-houston", "washington-state-university", "college-of-charleston",
      "southern-illinois-university-edwardsville", "california-state-university-san-marcos", "columbus-state-university",
      "kean-university", "azusa-pacific-university"]),
    ("group:bobcats", "famous", "Which Bobcats school", "Bobcats schools", "{n} schools whose teams are the Bobcats",
     "Send this to a friend at another Bobcats school.", "Bobcats school",
     ["texas-state-university", "ohio-university-main-campus", "georgia-college-and-state-university",
      "montana-state-university", "quinnipiac-university", "st-thomas-university"]),
    ("group:golden-eagles", "famous", "Which Golden Eagles school", "Golden Eagles schools",
     "{n} schools whose teams are the Golden Eagles", "Send this to a friend at another Golden Eagles school.",
     "Golden Eagles school",
     ["university-of-southern-mississippi", "marquette-university", "tennessee-technological-university",
      "oral-roberts-university", "california-state-university-los-angeles"]),
    # Dec 6: six new lists for Dec 15 and 15b, no school shared between them. Every city with 5+ four-year schools in
    # our data has run, the WCC ran Dec 4b, and the Nov 29 lesson says to read the team-name lists' numbers (first posts
    # Dec 10b) before adding more, so these are other kinds. The College Football Playoff field was set on Dec 6, 2026
    # (ESPN, NBC Sports and CBS Sports agree; first round Dec 18-19): Georgia, Utah, Notre Dame and Wake Forest have
    # byes; Texas, Tennessee, Miami (FL), BYU, Indiana, Texas Tech, Iowa and Boise State play the first round. The old
    # Big Eight is its 1960-96 membership (like the old Pac-12 list). DFW: the six big universities in our data (Dallas
    # Baptist, Texas Wesleyan, UNT Dallas and the University of Dallas are not; Dallas College is two-year). The
    # Universities of Wisconsin (the UW System's name since 2023) have 13 universities; Parkside, River Falls, Stevens
    # Point, Stout and Superior are not in our data. Florida's State University System has 12; New College and Florida
    # Poly are not in our data (its top four match Nov 30b's Florida list, 15 days earlier). The Big East was founded
    # in 1979 by Boston College, UConn, Georgetown, Providence, St. John's, Seton Hall and Syracuse; Providence is not
    # in our data. Too thin on Dec 6: Vikings (4), NESCAC (1), SIAC (2), CIAA (4); Penn State's branch campuses are not
    # in our data. The UNC System's top five are Dec 1b's North Carolina top five, so it waits.
    ("group:cfp-2026", "famous", "Which College Football Playoff school", "College Football Playoff schools",
     "The {n} College Football Playoff schools", "Send this to a friend whose team made the Playoff.", "Playoff school",
     ["university-of-georgia", "university-of-utah", "university-of-notre-dame", "wake-forest-university",
      "the-university-of-texas-at-austin", "the-university-of-tennessee-knoxville", "university-of-miami",
      "brigham-young-university", "indiana-university-bloomington", "texas-tech-university", "university-of-iowa",
      "boise-state-university"]),
    ("conf:big8-old", "conference", "Which old Big Eight school", "The old Big Eight", "The {n} schools of the old Big Eight",
     "Send this to your friend at another old Big Eight school.", "old Big Eight school",
     ["university-of-colorado-boulder", "iowa-state-university", "university-of-kansas", "kansas-state-university",
      "university-of-missouri-columbia", "university-of-nebraska-lincoln", "university-of-oklahoma-norman-campus",
      "oklahoma-state-university-main-campus"]),
    ("city:dfw", "city", "Which big Dallas-Fort Worth university", "Big Dallas-Fort Worth universities",
     "{n} big Dallas-Fort Worth universities", "Send this to your friend at another DFW school.", "big DFW university",
     ["southern-methodist-university", "university-of-north-texas", "the-university-of-texas-at-arlington",
      "texas-christian-university", "texas-woman-s-university", "the-university-of-texas-at-dallas"]),
    ("system:uw", "system", "Which Wisconsin public university", "Wisconsin public universities",
     "{n} of the 13 Universities of Wisconsin", "Send this to your friend at another UW school.", "Wisconsin public university",
     ["university-of-wisconsin-madison", "university-of-wisconsin-milwaukee", "university-of-wisconsin-eau-claire",
      "university-of-wisconsin-la-crosse", "university-of-wisconsin-oshkosh", "university-of-wisconsin-whitewater",
      "university-of-wisconsin-green-bay", "university-of-wisconsin-platteville"]),
    ("system:flsus", "system", "Which Florida public university", "Florida public universities",
     "{n} of Florida's 12 public universities", "Send this to your friend at another Florida public university.",
     "Florida public university",
     ["university-of-florida", "florida-state-university", "university-of-south-florida", "university-of-central-florida",
      "florida-international-university", "florida-atlantic-university", "florida-agricultural-and-mechanical-university",
      "university-of-north-florida", "florida-gulf-coast-university", "the-university-of-west-florida"]),
    ("conf:big-east-1979", "conference", "Which original Big East school", "The original Big East",
     "{n} of the 7 schools that founded the Big East", "Send this to your friend at another original Big East school.",
     "original Big East school",
     ["boston-college", "university-of-connecticut", "georgetown-university", "st-john-s-university-new-york",
      "seton-hall-university", "syracuse-university"]),
    # Dec 7: every group above has run, and repeats did far worse, so six historical line-ups for Dec 16 and 16b.
    # No school is in two of them. The Pac-10 is the 1978-2011 conference (Arizona and Arizona State joined in 1978);
    # the Big Ten's founders are the 7 schools of the 1896 Western Conference; the ACC's are its 7 charter members of
    # May 1953 (Virginia joined that December); the SEC's are its 13 founders of 1932 (Sewanee, the University of the
    # South, is not in our data); the Southwest Conference's are its 8 members when it ended in 1996 (Arkansas had left
    # in 1991, so the title says "the last 8", Dec 13); the Mountain West's are its 8 founders of 1999 (Air Force is not in our data).
    ("conf:pac10-old", "conference", "Which old Pac-10 school", "The old Pac-10", "The {n} schools of the old Pac-10",
     "Send this to your friend at another old Pac-10 school.", "old Pac-10 school",
     ["university-of-arizona", "arizona-state-university-campus-immersion", "university-of-california-berkeley",
      "university-of-oregon", "oregon-state-university", "stanford-university", "university-of-california-los-angeles",
      "university-of-southern-california", "university-of-washington-seattle-campus", "washington-state-university"]),
    ("conf:big-ten-1896", "conference", "Which original Big Ten school", "The original Big Ten",
     "The {n} schools that founded the Big Ten in 1896", "Send this to your friend at another original Big Ten school.",
     "original Big Ten school",
     ["university-of-chicago", "university-of-illinois-urbana-champaign", "university-of-michigan-ann-arbor",
      "university-of-minnesota-twin-cities", "northwestern-university", "purdue-university-main-campus",
      "university-of-wisconsin-madison"]),
    ("conf:acc-1953", "conference", "Which original ACC school", "The original ACC",
     "The {n} schools that founded the ACC in 1953", "Send this to your friend at another original ACC school.",
     "original ACC school",
     ["clemson-university", "duke-university", "university-of-maryland-college-park",
      "university-of-north-carolina-at-chapel-hill", "north-carolina-state-university-at-raleigh",
      "university-of-south-carolina-columbia", "wake-forest-university"]),
    ("conf:sec-1932", "conference", "Which original SEC school", "The original SEC",
     "{n} of the 13 schools that founded the SEC in 1932", "Send this to your friend at another original SEC school.",
     "original SEC school",
     ["the-university-of-alabama", "auburn-university", "university-of-florida", "university-of-georgia",
      "georgia-institute-of-technology-main-campus", "university-of-kentucky",
      "louisiana-state-university-and-agricultural-and-mechanical-college", "university-of-mississippi",
      "mississippi-state-university", "the-university-of-tennessee-knoxville", "tulane-university-of-louisiana",
      "vanderbilt-university"]),
    ("conf:swc-old", "conference", "Which old Southwest Conference school", "The old Southwest Conference",
     "The last {n} schools of the old Southwest Conference", "Send this to your friend at another old Southwest Conference school.",
     "old Southwest Conference school",
     ["baylor-university", "university-of-houston", "rice-university", "southern-methodist-university",
      "texas-christian-university", "the-university-of-texas-at-austin", "texas-a-and-m-university-college-station",
      "texas-tech-university"]),
    ("conf:mw-1999", "conference", "Which original Mountain West school", "The original Mountain West",
     "{n} of the 8 schools that founded the Mountain West in 1999",
     "Send this to your friend at another original Mountain West school.", "original Mountain West school",
     ["brigham-young-university", "colorado-state-university-fort-collins", "university-of-new-mexico-main-campus",
      "san-diego-state-university", "university-of-nevada-las-vegas", "university-of-utah", "university-of-wyoming"]),
    # Dec 8: three new groups for Dec 17 (no school shared with each other or with HBCUs, Jesuit or tech schools).
    # The 9 colonial colleges, all chartered before the Revolution (Harvard 1636 ... Dartmouth 1769), all in our data.
    ("group:colonial", "famous", "Which colonial college", "Colonial colleges", "The {n} colonial colleges, chartered before 1776",
     "Send this to a friend at a colonial college.", "colonial college",
     ["harvard-university", "william-and-mary", "yale-university", "princeton-university",
      "columbia-university-in-the-city-of-new-york", "university-of-pennsylvania", "brown-university",
      "rutgers-university-new-brunswick", "dartmouth-college"]),
    # Every NCAA men's basketball champion from 2000 to 2026 (no tournament in 2020; Louisville's 2013 title was vacated
    # in 2018, so it is not listed). Michigan won on April 6, 2026, beating UConn 69-63.
    ("group:mbb-champs", "famous", "Which men's basketball champion", "Men's basketball champions",
     "Every men's basketball champion since 2000 ({n} schools)", "Send this to a friend whose team won it all.",
     "champion", ["michigan-state-university", "duke-university", "university-of-maryland-college-park", "syracuse-university",
                  "university-of-connecticut", "university-of-north-carolina-at-chapel-hill", "university-of-florida",
                  "university-of-kansas", "university-of-kentucky", "villanova-university", "university-of-virginia-main-campus",
                  "baylor-university", "university-of-michigan-ann-arbor"]),
    # The NCHC's 10 hockey schools in 2026-27 (St. Thomas joined July 1, 2026). Not in our data: Colorado College and
    # St. Cloud State.
    ("conf:nchc", "conference", "Which NCHC hockey school", "NCHC hockey schools", "{n} of the 10 NCHC hockey schools",
     "Send this to your friend at another NCHC school.", "NCHC school",
     ["arizona-state-university-campus-immersion", "university-of-denver", "miami-university-oxford",
      "university-of-minnesota-duluth", "university-of-north-dakota", "university-of-nebraska-at-omaha",
      "university-of-st-thomas", "western-michigan-university"]),
    # Dec 9: two new groups. They share UConn, so they never run on the same day.
    # Every NCAA women's basketball champion from 2000 to 2026 (no tournament in 2020). UCLA won on April 5, 2026,
    # beating South Carolina 79-51 for its first NCAA title.
    ("group:wbb-champs", "famous", "Which women's basketball champion", "Women's basketball champions",
     "Every women's basketball champion since 2000 ({n} schools)", "Send this to a friend whose team won it all.",
     "champion", ["university-of-connecticut", "university-of-notre-dame", "baylor-university",
                  "university-of-maryland-college-park", "the-university-of-tennessee-knoxville",
                  "texas-a-and-m-university-college-station", "university-of-south-carolina-columbia",
                  "stanford-university", "louisiana-state-university-and-agricultural-and-mechanical-college",
                  "university-of-california-los-angeles"]),
    # Hockey East's 11 schools (unchanged since UConn joined in 2014; Stonehill plays as an independent). Not in our
    # data: Providence.
    ("conf:hockey-east", "conference", "Which Hockey East school", "Hockey East schools", "{n} of the 11 Hockey East schools",
     "Send this to your friend at another Hockey East school.", "Hockey East school",
     ["boston-college", "boston-university", "university-of-connecticut", "university-of-maine",
      "university-of-massachusetts-amherst", "university-of-massachusetts-lowell", "merrimack-college",
      "university-of-new-hampshire-main-campus", "northeastern-university", "university-of-vermont"]),
    # Dec 12: three more team-name lists for Dec 20, checked against each school's athletics name. No school is in two
    # of them or on screen in Dec 20b's land-grant and Huskies videos. Hawks: every team with a hawk in its name
    # (Hawks, Hawkeyes, Jayhawks, RedHawks, Red Hawks, Redhawks, River Hawks, RiverHawks, Mountain Hawks, Crimson
    # Hawks, Seahawks, Skyhawks, Warhawks, Fighting Hawks). Not in our data: Maryland Eastern Shore, Stonehill and
    # Wagner. Keiser's Seahawks play at its West Palm Beach campus and our data has only its Fort Lauderdale address,
    # so it is left out. Devils and Demons: Blue Devils, Sun Devils, Blue Demons, Demons and Demon Deacons (not in our
    # data: Fredonia, Dickinson, Mississippi Valley State). Dragons, Phoenix and Thunderbirds are the mythical-creature
    # names (Titans and Argonauts are gods and heroes, so not here; not in our data: Tiffin, Lane).
    ("group:hawks", "famous", "Which Hawks school", "Hawks schools", "{n} schools with a hawk in the team name",
     "Send this to a friend at another Hawks school.", "Hawks school",
     ["cuny-hunter-college", "seattle-university", "university-of-iowa", "lehigh-university",
      "indiana-university-of-pennsylvania-main-campus", "state-university-of-new-york-at-new-paltz",
      "southeast-missouri-state-university", "university-of-wisconsin-whitewater", "university-of-massachusetts-lowell",
      "university-of-north-carolina-wilmington", "university-of-louisiana-at-monroe", "northeastern-state-university",
      "saint-joseph-s-university", "miami-university-oxford", "the-university-of-tennessee-martin", "university-of-kansas",
      "indiana-university-northwest", "montclair-state-university", "university-of-north-dakota", "university-of-hartford",
      "auburn-university-at-montgomery", "monmouth-university"]),
    ("group:devils", "famous", "Which Devils or Demons school", "Devils and Demons schools",
     "{n} schools with a devil or demon in the team name", "Send this to a friend at another Devils or Demons school.",
     "Devils or Demons school",
     ["depaul-university", "arizona-state-university-campus-immersion", "university-of-wisconsin-stout",
      "central-connecticut-state-university", "northwestern-state-university-of-louisiana", "duke-university",
      "wake-forest-university"]),
    ("group:myth", "famous", "Which Dragons, Phoenix or Thunderbirds school", "Dragons, Phoenix and Thunderbirds schools",
     "{n} schools whose teams are Dragons, Phoenix or Thunderbirds", "Send this to a friend whose team is a mythical creature.",
     "Dragons, Phoenix or Thunderbirds school",
     ["drexel-university", "suny-cortland", "southern-utah-university", "elon-university",
      "minnesota-state-university-moorhead", "university-of-wisconsin-green-bay", "suny-oneonta"]),
    # Dec 12: seven more for Dec 21-22. The six senior military colleges named in federal law (10 U.S.C. 2111a);
    # the six schools that founded the WAC in 1962 and the six that founded the Big Sky in 1963; Big East football's
    # first season, 1991 (Virginia Tech is in it and in the senior military list, so the two run on different days);
    # NESCAC (all 11), the Liberty League (all 11) and the Centennial Conference (10 of 11: Washington College is not in
    # our data). The small colleges' map points come from campuses-third.json (CAMP3). Not yet: ECAC Hockey (Yale, its
    # #1, topped Dec 17), the Patriot League (Army and Navy are not in our data), basketball's blue bloods (Indiana,
    # its #1, is a recent #1).
    ("group:senior-military", "famous", "Which senior military college", "Senior military colleges",
     "The {n} senior military colleges", "Send this to a friend at another senior military college.",
     "senior military college",
     ["texas-a-and-m-university-college-station", "virginia-polytechnic-institute-and-state-university",
      "virginia-military-institute", "citadel-military-college-of-south-carolina", "norwich-university",
      "university-of-north-georgia"]),
    ("conf:wac-1962", "conference", "Which original WAC school", "The original WAC",
     "The {n} schools that founded the WAC in 1962", "Send this to your friend at another original WAC school.",
     "original WAC school",
     ["university-of-arizona", "arizona-state-university-campus-immersion", "brigham-young-university",
      "university-of-new-mexico-main-campus", "university-of-utah", "university-of-wyoming"]),
    ("conf:big-sky-1963", "conference", "Which original Big Sky school", "The original Big Sky",
     "The {n} schools that founded the Big Sky in 1963", "Send this to your friend at another original Big Sky school.",
     "original Big Sky school",
     ["gonzaga-university", "university-of-idaho", "idaho-state-university", "the-university-of-montana",
      "montana-state-university", "weber-state-university"]),
    ("conf:big-east-football-1991", "conference", "Which 1991 Big East football school", "Big East football, 1991",
     "The {n} schools of Big East football's first season, 1991", "Send this to your friend at another old Big East school.",
     "1991 Big East football school",
     ["boston-college", "university-of-miami", "university-of-pittsburgh-pittsburgh-campus",
      "rutgers-university-new-brunswick", "syracuse-university", "temple-university",
      "virginia-polytechnic-institute-and-state-university", "west-virginia-university"]),
    ("conf:nescac", "conference", "Which NESCAC school", "NESCAC schools", "All {n} NESCAC schools",
     "Send this to your friend at another NESCAC school.", "NESCAC school",
     ["amherst-college", "bates-college", "bowdoin-college", "colby-college", "connecticut-college",
      "hamilton-college", "middlebury-college", "trinity-college", "tufts-university", "wesleyan-university",
      "williams-college"]),
    ("conf:liberty", "conference", "Which Liberty League school", "Liberty League schools", "All {n} Liberty League schools",
     "Send this to your friend at another Liberty League school.", "Liberty League school",
     ["bard-college", "clarkson-university", "hobart-william-smith-colleges", "ithaca-college",
      "rensselaer-polytechnic-institute", "rochester-institute-of-technology", "university-of-rochester",
      "st-lawrence-university", "skidmore-college", "union-college", "vassar-college"]),
    ("conf:centennial", "conference", "Which Centennial Conference school", "Centennial Conference schools",
     "{n} Centennial Conference schools", "Send this to your friend at another Centennial school.",
     "Centennial Conference school",
     ["bryn-mawr-college", "dickinson-college", "franklin-and-marshall-college", "gettysburg-college",
      "haverford-college", "johns-hopkins-university", "mcdaniel-college", "muhlenberg-college",
      "swarthmore-college", "ursinus-college"]),
    # Dec 15 (for Dec 24): almost every state list has run once, and repeats did worse (Pennsylvania 5,914 then
    # 754, Kentucky 351 then 24), so new place lists in the shape that works. LA County's universities with
    # 10,000+ students (our size class 4+; Azusa Pacific and Biola are 5,000+), upstate New York's (everything
    # 10,000+ outside New York City and Long Island) and California's Central Valley colleges with 5,000+, from
    # Chico to Bakersfield. Plus the power-conference schools known as "<Something> State" (LSU is Louisiana
    # State; Virginia Tech, whose official name also says "State University", goes by Tech and is left out).
    ("city:la", "city", "Which big LA-area university", "Big Los Angeles-area universities",
     "{n} Los Angeles-area universities with 10,000+ students", "Send this to your friend at another LA school.",
     "big LA-area university",
     ["university-of-southern-california", "university-of-california-los-angeles",
      "california-state-university-los-angeles", "loyola-marymount-university", "california-state-university-northridge",
      "california-state-university-long-beach", "california-state-polytechnic-university-pomona",
      "california-state-university-dominguez-hills", "pepperdine-university"]),
    ("region:upstate-ny", "famous", "Which big upstate New York university", "Big upstate New York universities",
     "{n} upstate New York universities with 10,000+ students", "Send this to your friend at another upstate school.",
     "big upstate New York university",
     ["cornell-university", "syracuse-university", "university-at-buffalo", "binghamton-university",
      "university-of-rochester", "rochester-institute-of-technology", "suny-at-albany"]),
    ("region:central-valley", "famous", "Which Central Valley college", "Central Valley colleges",
     "{n} colleges in California's Central Valley with 5,000+ students",
     "Send this to your friend at another Central Valley school.", "Central Valley college",
     ["california-state-university-chico", "university-of-california-davis", "california-state-university-sacramento",
      "california-state-university-stanislaus", "california-state-university-fresno", "university-of-the-pacific",
      "california-state-university-bakersfield", "university-of-california-merced"]),
    ("group:state-schools", "famous", "Which 'State' school", "Power-conference 'State' schools",
     "The {n} 'State' schools in the Big Ten, SEC, ACC and Big 12", "Send this to your friend at a rival 'State' school.",
     "'State' school",
     ["pennsylvania-state-university-main-campus", "ohio-state-university-main-campus", "michigan-state-university",
      "louisiana-state-university-and-agricultural-and-mechanical-college", "mississippi-state-university",
      "florida-state-university", "north-carolina-state-university-at-raleigh", "iowa-state-university",
      "kansas-state-university", "oklahoma-state-university-main-campus", "arizona-state-university-campus-immersion"]),
    # Dec 16 run (for Dec 25): three more lists never posted, in the shapes that work (a city's universities; famous
    # schools), and one for Christmas Day. The four-year schools inside Pittsburgh and New Orleans (La Roche, at a
    # Pittsburgh mailing address in McCandless, is left out), the 14 private universities of the Big Ten, SEC, ACC and
    # Big 12 (the other half of Dec 24's "State" schools; Notre Dame is an ACC member outside football), and the
    # colleges in our data with "Santa" in their name (two-year colleges included, so the title says colleges).
    ("city:pittsburgh", "city", "Which Pittsburgh university", "Pittsburgh universities",
     "{n} universities in Pittsburgh", "Send this to your friend at another Pittsburgh school.", "Pittsburgh university",
     ["point-park-university", "university-of-pittsburgh-pittsburgh-campus", "duquesne-university", "carlow-university",
      "chatham-university", "carnegie-mellon-university"]),
    ("city:new-orleans", "city", "Which New Orleans university", "New Orleans universities",
     "{n} universities in New Orleans", "Send this to your friend at another New Orleans school.", "New Orleans university",
     ["xavier-university-of-louisiana", "tulane-university-of-louisiana", "loyola-university-new-orleans",
      "dillard-university", "university-of-new-orleans", "southern-university-at-new-orleans"]),
    ("group:p4-private", "famous", "Which private Power Four school", "Private Power Four schools",
     "The {n} private universities in the Big Ten, SEC, ACC and Big 12",
     "Send this to your friend at a rival private school.", "private Power Four school",
     ["northwestern-university", "vanderbilt-university", "university-of-southern-california", "southern-methodist-university",
      "baylor-university", "syracuse-university", "texas-christian-university", "brigham-young-university",
      "stanford-university", "university-of-miami", "duke-university", "boston-college", "university-of-notre-dame",
      "wake-forest-university"]),
    ("group:santa", "famous", "Which 'Santa' college", "'Santa' colleges",
     "{n} colleges with 'Santa' in their name", "Send this to your friend at a 'Santa' school.", "'Santa' college",
     ["santa-rosa-junior-college", "santa-monica-college", "santa-clara-university", "santa-ana-college",
      "santa-barbara-city-college", "santa-fe-college", "university-of-california-santa-barbara",
      "university-of-california-santa-cruz"]),
]

def all_groups():
    out, seen = [], set()
    for g in RANKINGS:
        members = [s for _, s in g["members"] if s not in ONLINE_ONLY]
        if g["s"] == "university-of-california":
            key, kind, which, head = "system:uc", "system", "Which UC campus", "UC campuses"
            title = desc = f"All {len(members)} undergraduate UC campuses"   # Dec 10: UC has 10; UCSF has no undergrads
            cta = "Send this to your friend at another UC."
        elif g["noun"] == "university":
            st = {v: k for k, v in STATES.items()}[g["name"]]
            key, kind, which, head = f"state:{st}", "state", f"Which big {g['name']} university", f"Big {g['name']} universities"
            title, desc = f"Big {g['name']} universities", f"The big {g['name']} universities"
            cta = f"Send this to your friend at another {g['name']} school."
        else:
            key, kind, which, head = f"conf:{g['s']}", "conference", f"Which {g['name']} school", f"{g['name']} schools"
            title = desc = f"All {len(members)} {g['name']} schools"
            cta = f"Send this to your friend at another {g['name']} school."
        noun1 = {"system": "UC campus", "state": f"big {g['name']} university"}.get(kind, f"{g['name']} school")
        out.append(dict(key=key, kind=kind, which=which, head=head, title=title, desc=desc, cta=cta, noun1=noun1,
                        members=members, link=f"{SITE}/rankings/{g['s']}/", region=key, place=g["name"] if kind == "state" else None))
        seen.add(key)
    out.append(dict(key="conf:pac12-old", kind="conference", which="Which old Pac-12 school", head="The old Pac-12",
                    title="The 12 schools of the old Pac-12", desc="All 12 schools of the old Pac-12",
                    cta="Send this to your friend at another Pac-12 school.", members=OLD_PAC12, noun1="old Pac-12 school",
                    link=f"{SITE}/rankings/", region="conf:pac12-old"))
    out.append(dict(key="famous:20", kind="famous", which="Which famous university", head="Famous universities",
                    title=f"{len(FAMOUS_20)} famous American universities", desc=f"{len(FAMOUS_20)} famous American universities",
                    cta="Send this to a friend at one of these schools.", members=FAMOUS_20, noun1="school on the list",
                    link=f"{SITE}/rankings/", region="famous"))
    # More groupings in the countdown format (Nov 21), so a week can run without repeating a ranking.
    for key, kind, which, head, title, cta, noun1, members in NEW_GROUPS:
        members = [m for m in members if m in SCENE]
        out.append(dict(key=key, kind=kind, which=which, head=head, title=title.format(n=len(members)),
                        desc=title.format(n=len(members)), cta=cta, members=members, noun1=noun1,
                        link=f"{SITE}/rankings/", region=key))
    by_state, by_city = {}, {}
    for s, c in CAMP.items():
        if s not in SCENE or not four_year(s) or s in ONLINE_ONLY:
            continue
        if c.get("sz", 0) >= 4:
            by_state.setdefault(c["r"], []).append(s)
        if c.get("sz", 0) >= 3 and c.get("c"):
            by_city.setdefault((c["c"], c["r"]), []).append(s)
    for st, members in by_state.items():
        key = f"state:{st}"
        if key in seen or len(members) < 4 or st not in STATES:
            continue
        name = "DC" if st == "DC" else "Washington state" if st == "WA" else STATES[st]
        which = "Which big university in Washington state" if st == "WA" else f"Which big {name} university"
        out.append(dict(key=key, kind="state", which=which, head=f"Big {name} universities",
                        title=f"{name} universities with 10,000+ students", desc=f"Every {name} university with 10,000+ students",
                        cta=f"Send this to your friend at another {name} school.", members=members, noun1=f"big {name} university",
                        link=f"{SITE}/campus/{st.lower()}", region=key, place=STATES[st]))
    # Nov 23: regions and "5,000+ students" state lists, more distinct rankings for the daily stock.
    REGIONS = {"region:new-england": ("New England", ["CT", "MA", "RI", "NH", "VT", "ME"]),
               "region:pnw": ("Pacific Northwest", ["WA", "OR", "ID"]),
               "region:mountain": ("Rocky Mountain and Southwest", ["CO", "UT", "NV", "AZ", "NM", "WY", "MT"]),
               "region:deep-south": ("Deep South", ["AL", "MS", "LA", "GA", "SC"]),
               "region:plains": ("Great Plains", ["KS", "NE", "OK", "IA", "ND", "SD"]),
               "region:mid-atlantic": ("Mid-Atlantic", ["NJ", "DE", "MD", "DC"]),
               "region:great-lakes": ("Great Lakes", ["MI", "OH", "IN", "WI"])}
    for key, (name, sts) in REGIONS.items():
        members = [s for s, c in CAMP.items() if c.get("r") in sts and s in SCENE and four_year(s)
                   and s not in ONLINE_ONLY and c.get("sz", 0) >= 5]
        if len(members) >= 5:
            d = dict(key=key, kind="famous", which=f"Which big {name} university", head=f"Big {name} universities",
                     title=f"{name} universities with 20,000+ students", desc=f"Every {name} university with 20,000+ students",
                     cta=f"Send this to your friend at another {name} school.", members=members, noun1=f"big {name} university",
                     link=f"{SITE}/rankings/", region=key)
            if key == "region:mid-atlantic":   # Nov 24: it leaves out NY and PA, so say exactly which places it covers
                d.update(which="Which big university in DC, Maryland, Delaware or New Jersey",
                         head="Big universities in DC, Maryland, Delaware and New Jersey",
                         title="DC, Maryland, Delaware and New Jersey universities with 20,000+ students",
                         desc="Every DC, Maryland, Delaware and New Jersey university with 20,000+ students",
                         cta="Send this to your friend at another school in the area.", noun1="big university in the area")
            out.append(d)
    by_state5 = {}
    for s, c in CAMP.items():
        if s in SCENE and four_year(s) and s not in ONLINE_ONLY and c.get("sz", 0) >= 3:
            by_state5.setdefault(c["r"], []).append(s)
    for st, members in by_state5.items():
        if st not in STATES or len(members) < 6 or len(members) == len(by_state.get(st, [])):
            continue
        name = STATES[st]
        out.append(dict(key=f"state5k:{st}", kind="state", which=f"Which {name} college", head=f"{name} colleges",
                        title=f"{name} colleges with 5,000+ students", desc=f"Every {name} college with 5,000+ students",
                        cta=f"Send this to your friend at another {name} school.", members=members, noun1=f"{name} college",
                        link=f"{SITE}/campus/{st.lower()}", region=f"state:{st}", place=name))
    for (city, st), members in by_city.items():
        if len(members) < 5:
            continue
        # Dec 9: our data files DC's schools under the city "Washington", which on screen reads as Washington state.
        name, short_name = ("Washington, D.C.", "D.C.") if (city, st) == ("Washington", "DC") else (city, city)
        out.append(dict(key=f"city:{city}-{st}", kind="city", which=f"Which college in {name}", head=f"{name} colleges",
                        title=f"{name} colleges with 5,000+ students", desc=f"Every {name} college with 5,000+ students",
                        cta=f"Send this to your friend at another {short_name} college.", members=members, noun1=f"college in {name}", place=name,
                        link=f"{SITE}/campus/{st.lower()}", region=f"state:{st}", check="dense city: look at every map before trusting a count"))
    return out


# ---- what has run before -----------------------------------------------------

GROUP_WORDS = {"Big Ten": "conf:big-ten", "SEC": "conf:sec", "ACC": "conf:acc", "Big 12": "conf:big-12",
               "Ivy League": "conf:ivy-league", "Ivy": "conf:ivy-league", "UC": "system:uc", "Cal State": "system:csu",
               "old Pac-12": "conf:pac12-old", "Pac-12": "conf:pac12", "UAA": "conf:uaa", "SUNY": "system:suny", "Missouri Valley": "conf:mvc", "Horizon League": "conf:horizon", "SoCon": "conf:socon", "America East": "conf:america-east", "MEAC": "conf:meac", "CAA": "conf:caa", "Big Sky": "conf:big-sky", "Big West": "conf:big-west", "Summit League": "conf:summit", "Sun Belt": "conf:sun-belt", "OVC": "conf:ovc", "UT System": "system:ut", "Mountain West": "conf:mw", "Southland": "conf:southland", "SWAC": "conf:swac", "PASSHE": "system:passhe", "UAC": "conf:uac"}


def infer_key(v):
    hook = next((s for s in v.get("scenes", []) if s.get("style") == "hook"), {})
    t = hook.get("text", "").replace("*", "")
    metric = "street" if "food street" in t else "w" if "walk" in t else None
    m = re.search(r"Which (?:big )?(.+?) (?:university|school|campus|college)\b", t)
    if not m:   # older wording: "Which Ivy has...", "Big Ten schools ranked by..."
        hit = next((w for w in sorted(GROUP_WORDS, key=len, reverse=True) if re.search(rf"\b{re.escape(w)}\b", t)), None)
        return (GROUP_WORDS[hit], metric) if hit else (None, metric)
    g = m.group(1)
    if g in GROUP_WORDS:
        return GROUP_WORDS[g], metric
    st = {v2: k for k, v2 in STATES.items()}.get(g)
    return (f"state:{st}", metric) if st else (None, metric)


def sent_day(post):
    """The day (Eastern) a post went out."""
    return dt.datetime.fromisoformat(post["sent"].replace("Z", "+00:00")).astimezone(NY).date().isoformat()


def batch_dates(history=None):
    """Video id -> the batch dates that have a video with that id."""
    out = {}
    for r in history if history is not None else past_videos():
        out.setdefault(r["id"], []).append(r["date"])
    return out


def batch_of(post, dates):
    """The batch date a post belongs to: the latest date on or before the day it went out that has a video
    with its id. Ids repeat across dates (Dec 5's '20-countdown' re-runs Nov 12's), and matching by id alone
    let a Nov 12 post score and train as a video that had not gone out yet (found Nov 26)."""
    day = sent_day(post)
    have = dates.get(post.get("what"), [])
    earlier = [d for d in have if d <= day]
    if earlier:
        return max(earlier)
    soon = (dt.date.fromisoformat(day) + dt.timedelta(days=1)).isoformat()   # posted a day early (Nov 1-2)
    early = [d for d in have if d <= soon]
    return min(early) if early else None


def past_videos():
    rows = []
    for d in sorted(os.listdir(BATCHES)) if os.path.isdir(BATCHES) else []:
        spec = jload(os.path.join(BATCHES, d, "videos.json"))
        if not spec:
            continue
        posts = jload(os.path.join(BATCHES, d, "posts.json"), {})
        at = {p["video"]: p.get("at") for p in posts.get("tiktok", [])}
        for v in spec.get("videos", []):
            lab = v.get("lab", {})
            key, metric = (lab.get("key"), lab.get("metric")) if lab.get("key") else infer_key(v)
            rows.append({"date": spec.get("date", d[:10]), "id": v["id"], "video": v, "at": at.get(v["id"]),
                         "key": key, "metric": metric, "format": lab.get("format") or video_format(v), "batch": d})
    return rows


def video_format(v):
    scenes = v.get("scenes", [])
    hook = next((s for s in scenes if s.get("style") == "hook"), {})
    if v["id"].endswith("-tell") or hook.get("text", "").lower().startswith("how to tell"):
        return "tip"
    return "countdown" if sum(1 for s in scenes if s.get("style") == "rank") >= 3 else "other"


# ---- features ---------------------------------------------------------------

FEATS = [  # name, kind; "fmt" = untested formats, given a wider prior so they get explored
    ("countdown", "bin"), ("tip", "bin"), ("rivalry", "fmt"), ("guess", "fmt"), ("short", "fmt"), ("part2", "fmt"),
    ("g_conference", "bin"), ("g_system", "bin"), ("g_city", "fmt"), ("g_famous", "fmt"),
    ("fame_mean", "num"), ("tease_fame", "num"), ("named_tease", "bin"), ("log_margin", "num"),
    ("n_schools", "num"), ("metric_street", "fmt"), ("evening", "bin"), ("weekend", "bin"), ("log_age", "num"),
    ("punch", "fmt"), ("loop_end", "fmt"),     # style settings from Lab v2's playbook (lab2.py)
    ("voice", "fmt"),                          # a spoken voiceover (tts.py), from Nov 12
]
SAY = {
    "countdown": "a countdown of named schools (vs. the first week's videos)",
    "tip": "a 'how to tell' tip (vs. the first week's videos)",
    "rivalry": "a two-school rivalry head-to-head", "guess": "a 'guess the campus' video", "short": "a 15-20 second top-3 cut",
    "part2": "a 'part 2' of an earlier hit", "g_conference": "grouping by conference (vs. state)",
    "g_system": "grouping by university system (UC, Cal State)", "g_city": "grouping by city", "g_famous": "a famous-schools grouping",
    "fame_mean": "more famous schools on screen (+1 tier)", "tease_fame": "a more famous school named in the tease (+1 tier)",
    "named_tease": "naming the upset in the hook ('Hint: it's not X')", "log_margin": "a bigger lead for #1 (x2)",
    "n_schools": "one more school in the ranking", "metric_street": "ranking by busiest food street (vs. walkable count)",
    "evening": "posting at 6 or 9 PM (vs. noon or 3 PM)", "weekend": "posting on a weekend", "log_age": "an older video (x2 age)",
    "punch": "punch-in cuts on the map scenes (faster pacing)", "loop_end": "a looping ending (no end card)",
    "voice": "a spoken voiceover (vs. music only)",
}


def features_of(v, at, fmt, key, metric):
    scenes = v.get("scenes", [])
    hook = next((s for s in scenes if s.get("style") == "hook"), {})
    ranks = [s for s in scenes if s.get("style") == "rank"]
    lists = [s for s in scenes if s.get("style") == "list"]
    kind = key.split(":")[0] if key else ""
    f = {name: 0.0 for name, _ in FEATS}
    f["countdown"] = 1.0 if fmt in ("countdown", "short", "part2") else 0.0
    f["tip"] = 1.0 if fmt == "tip" else 0.0
    for x in ("rivalry", "guess", "short", "part2"):
        f[x] = 1.0 if fmt == x else 0.0
    f["g_conference"] = 1.0 if kind == "conf" else 0.0
    f["g_system"] = 1.0 if kind == "system" else 0.0
    f["g_city"] = 1.0 if kind == "city" else 0.0
    f["g_famous"] = 1.0 if kind == "famous" else 0.0
    slugs = [s["map"].split("@")[0] for s in ranks if s.get("map")]
    f["fame_mean"] = float(np.mean([fame(s) for s in slugs])) if slugs else 1.0
    m = re.search(r"it's not (.+?)\.?$", hook.get("sub", ""))
    names = re.split(r" or |, ", m.group(1)) if m else []
    f["named_tease"] = 1.0 if names else 0.0
    f["tease_fame"] = max(fame_by_name(n) for n in names) if names else 0.0
    by_num = {s.get("num"): s.get("count") for s in ranks}
    c1, c2 = by_num.get("1"), by_num.get("2")
    f["log_margin"] = math.log2(max(c1, 1) / max(c2, 1)) if c1 and c2 else 0.0
    f["n_schools"] = float(len(ranks) + sum(len(l.get("rows", [])) for l in lists))
    f["metric_street"] = 1.0 if metric == "street" else 0.0
    if at:
        t = dt.datetime.fromisoformat(at).astimezone(NY)
        f["evening"] = 1.0 if t.hour >= 17 else 0.0
        f["weekend"] = 1.0 if t.weekday() >= 5 else 0.0
    style = v.get("lab", {}).get("style", {})
    f["punch"] = 1.0 if style.get("punch") else 0.0
    f["loop_end"] = 1.0 if style.get("loop_end") else 0.0
    f["voice"] = 1.0 if style.get("voice") else 0.0
    return f


def tiktok_rows():
    """Training rows: every TikTok at least a day old, matched to its script."""
    stats = jload(os.path.join(SOCIAL, "stats.json"), {})
    pulled = dt.datetime.fromisoformat(stats.get("pulled", dt.datetime.now(dt.timezone.utc).isoformat()))
    history = past_videos()
    vids, dates = {(r["id"], r["date"]): r for r in history}, batch_dates(history)
    snaps = load_snapshots()
    lengths = {}
    if os.path.exists(os.path.join(LAB, "videos.jsonl")):
        for line in open(os.path.join(LAB, "videos.jsonl")):
            if line.strip():
                d = json.loads(line)
                lengths[(d["id"], d.get("date"))] = d["duration_s"]
    rows = []
    for p in stats.get("posts", []):
        if p.get("service", "").lower() != "tiktok" or p.get("views") is None or not p.get("what"):
            continue
        sent = dt.datetime.fromisoformat(p["sent"].replace("Z", "+00:00"))
        # Dec 8: a row's numbers are as old as its last read ("asked"), not the file's pull: rows read minutes
        # after posting were kept for days and learned from as if they were days old.
        read = dt.datetime.fromisoformat(p["asked"]) if p.get("asked") else pulled
        age = (read - sent).total_seconds() / 86400
        if age < 1:
            continue
        views, watch, shares = p["views"], p.get("avg_watch_s") or 0, p.get("shares") or 0
        at72 = snap_at(snaps.get(p["what"], []), sent, 3.0)
        if at72:
            views, age = at72, 3.0
        day = batch_of(p, dates)
        r = vids.get((p["what"], day))
        f = (features_of(r["video"], r["at"], r["format"], r["key"], r["metric"]) if r
             else {**{n: 0.0 for n, _ in FEATS}, "fame_mean": 1.0})
        f["log_age"] = math.log2(max(age, 0.5))
        rows.append({"id": p["what"], "sent": p["sent"], "views": views, "watch": watch, "shares": shares,
                     "duration": lengths.get((p["what"], day)), "f": f, "key": r["key"] if r else None,
                     "format": r["format"] if r else "other"})
    # School features only mean something for videos that show schools. For the
    # rest, fill in the average of those that do, so "how famous" is learned
    # among rankings instead of soaking up the difference between formats.
    with_schools = [r for r in rows if r["format"] not in ("tip", "other")]
    for name in SCHOOL_FEATS:
        avg = float(np.mean([r["f"][name] for r in with_schools])) if with_schools else 0.0
        for r in rows:
            if r["format"] in ("tip", "other"):
                r["f"][name] = avg
    return rows


SCHOOL_FEATS = ("fame_mean", "tease_fame", "named_tease", "log_margin", "n_schools")
NOVEL = ("rivalry", "guess", "short", "part2", "g_city", "g_famous", "g_system", "metric_street")


# ---- snapshots ----------------------------------------------------------------

def load_snapshots():
    out = {}
    path = os.path.join(LAB, "snapshots.jsonl")
    if os.path.exists(path):
        for line in open(path):
            try:
                s = json.loads(line)
            except json.JSONDecodeError:
                continue
            out.setdefault(s["id"], []).append(s)
    return out


def snap_at(snaps, sent, days):
    """Views at `days` old, interpolated from snapshots taken within a day of it."""
    pts = []
    for s in snaps:
        age = (dt.datetime.fromisoformat(s["pulled"]) - sent).total_seconds() / 86400
        pts.append((age, s["views"]))
    pts.sort()
    before = [p for p in pts if days - 1 <= p[0] <= days]
    after = [p for p in pts if days <= p[0] <= days + 1]
    if before and after:
        (a0, v0), (a1, v1) = before[-1], after[0]
        return v0 if a1 == a0 else v0 + (v1 - v0) * (days - a0) / (a1 - a0)
    return None


def snapshot():
    stats = jload(os.path.join(SOCIAL, "stats.json"), {})
    path = os.path.join(LAB, "snapshots.jsonl")
    os.makedirs(LAB, exist_ok=True)
    done = set()
    if os.path.exists(path):
        done = {json.loads(l).get("pulled") for l in open(path) if l.strip()}
    if stats.get("pulled") in done:
        print(f"snapshot {stats.get('pulled')} already recorded")
        return
    n = 0
    # Dec 8: rows carry the time they were read ("asked"); a row kept from an earlier pull is already in an earlier
    # snapshot, and recording it again under this pull's time would make old numbers look current.
    stamped = any(p.get("asked") for p in stats.get("posts", []))
    with open(path, "a") as f:
        for p in stats.get("posts", []):
            if stamped and p.get("asked") != stats.get("pulled"):
                continue
            if p.get("service", "").lower() == "tiktok" and p.get("what") and p.get("views") is not None:
                f.write(json.dumps({"pulled": stats["pulled"].replace("Z", "+00:00"), "id": p["what"], "sent": p["sent"],
                                    "views": p["views"], "watch": p.get("avg_watch_s"), "shares": p.get("shares")}) + "\n")
                n += 1
    print(f"snapshot: {n} videos at {stats.get('pulled')}")


# ---- the model ----------------------------------------------------------------

def design(rows):
    raw = np.array([[r["f"][n] for n, _ in FEATS] for r in rows], dtype=float)
    mean, std = raw.mean(axis=0), raw.std(axis=0)
    design.lo, design.hi = raw.min(axis=0), raw.max(axis=0)
    for j, (_, kind) in enumerate(FEATS):
        if kind != "num" or std[j] < 1e-9:
            mean[j], std[j] = 0.0, 1.0
    return raw, mean, std


def fit_outcome(rows, y, mean, std, m0=None, sd_over=None):
    """Bayesian linear model. m0 / sd_over: starting beliefs (from the niche) for some features."""
    raw = np.array([[r["f"][n] for n, _ in FEATS] for r in rows], dtype=float)
    X = np.hstack([np.ones((len(rows), 1)), (raw - mean) / std])
    sd = np.array([10.0] + [1.0 if k == "fmt" else 0.6 if k == "bin" else 0.3 for _, k in FEATS])
    for j, v in (sd_over or {}).items():
        sd[j] = v
    m0 = np.zeros(X.shape[1]) if m0 is None else m0
    P = np.diag(1 / sd ** 2)
    s2 = float(np.var(y)) if len(y) > 1 else 1.0
    for _ in range(6):
        S = np.linalg.inv(X.T @ X / s2 + P)
        mu = S @ (X.T @ y / s2 + P @ m0)
        resid = y - X @ mu
        dof = max(1.0, len(y) - float(np.trace(X @ S @ X.T)) / s2)
        s2 = max(0.05, float(resid @ resid) / dof)
    r2 = 1 - float(resid @ resid) / max(1e-9, float(((y - y.mean()) ** 2).sum()))
    return {"mu": mu, "S": S, "s2": s2, "r2": r2}


def fit():
    rows = tiktok_rows()
    if len(rows) < 8:
        sys.exit("not enough videos to learn from yet")
    _, mean, std = design(rows)
    views = np.log1p(np.array([r["views"] for r in rows], dtype=float))
    names = [n for n, _ in FEATS]
    niche = jload(os.path.join(LAB, "niche.json"), {})
    m0, sd_over = np.zeros(1 + len(FEATS)), {}
    for k, v in niche.get("lab_priors", {}).items():
        if k in names:
            m0[1 + names.index(k)], sd_over[1 + names.index(k)] = v["mean"], v["sd"]
    m = {"rows": rows, "mean": mean, "std": std, "lo": design.lo, "hi": design.hi, "niche": niche,
         "views": fit_outcome(rows, views, mean, std, m0, sd_over)}
    wr = [r for r in rows if r["watch"] > 0]
    m["watch"] = fit_outcome(wr, np.array([r["watch"] for r in wr], dtype=float), mean, std)
    cr = [r for r in wr if r.get("duration")]
    m["completion_rows"] = cr
    if len(cr) >= 8:
        m["completion"] = fit_outcome(cr, np.array([r["watch"] / r["duration"] for r in cr], dtype=float), mean, std)
    m["share"] = fit_outcome(rows, np.log(np.array([(r["shares"] + 0.5) / (r["views"] + 1) * 1000 for r in rows])), mean, std)
    return m


def xvec(f, m):
    """Numeric inputs are clamped to what the model has seen: no extrapolating
    a 3-school short or an all-Ivy fame score beyond past videos."""
    raw = np.array([f[n] for n, _ in FEATS], dtype=float)
    for j, (_, kind) in enumerate(FEATS):
        if kind == "num":
            raw[j] = min(max(raw[j], m["lo"][j]), m["hi"][j])
    return np.concatenate([[1.0], (raw - m["mean"]) / m["std"]])


def effects(m, outcome="views"):
    """Plain-English effect of each feature: multiplier (views, shares) or seconds (watch)."""
    o = m[outcome]
    out = []
    for j, (name, kind) in enumerate(FEATS, start=1):
        b, sd = o["mu"][j] / m["std"][j - 1], math.sqrt(o["S"][j, j]) / m["std"][j - 1]
        z = b / sd if sd else 0
        shown = [r for r in m["rows"] if r["format"] not in ("tip", "other")]
        seen = (sum(1 for r in m["rows"] if r["f"][name] == 1.0) if kind != "num"
                else len(shown) if name in SCHOOL_FEATS else len(m["rows"]))
        out.append({"name": name, "b": b, "sd": sd, "z": z, "seen": seen,
                    "sure": "clear" if abs(z) >= 2 else "likely" if abs(z) >= 1 else "unclear"})
    return sorted(out, key=lambda e: -abs(e["z"]))


# ---- candidates -----------------------------------------------------------------

def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def pick_tease(rows):
    """The most famous school that didn't win, if it's at least as famous as the winner."""
    top_fame = fame(rows[0][1])
    rank3 = {s: i for i, s in enumerate(TIER3)}
    losers = [(fame(s), -rank3.get(s, 99), CAMP.get(s, {}).get("sz", 0), r, s) for r, s, v in rows if r > 1]
    if not losers:
        return None
    f, _, _, r, s = max(losers)
    return (s, r) if f >= top_fame and f >= 2 else None


def headline(rows, metric, desc_noun):
    """A one-line fact that is true by construction."""
    of = METRICS[metric]["of_campus"]
    (r1, s1, v1), (r2, s2, v2) = rows[0], rows[1]
    n1, n2 = short(s1), short(s2)
    if r2 == 1:
        return f"{n1} and {n2} are tied for the most {of}, with {v1} each."
    vals = [v for _, _, v in rows]
    if len(vals) >= 4 and v1 > sum(vals[1:4]):
        return f"{n1} has more {of} than {n2}, {short(rows[2][1])} and {short(rows[3][1])} combined."
    if v2 > 0 and v1 > 2 * v2:
        k = int(v1 // v2) if v1 % v2 else int(v1 // v2) - 1
        times = "twice" if k == 2 else f"{['', '', 'two', 'three', 'four', 'five'][k]} times" if k <= 5 else f"{k} times"
        return f"{n1} has more than {times} as many {of} as {n2}."
    if v1 - v2 <= max(2, round(0.08 * v1)):
        return f"{n1} edges out {n2} by {v1 - v2} for the most {of}."
    return f"{n1} has the most {of} of any {desc_noun}. {n2} is {v1 - v2} behind."


def base_features(fmt, kind, shown, tease, margin, n_schools, metric):
    f = {n: 0.0 for n, _ in FEATS}
    f["countdown"] = 1.0 if fmt in ("countdown", "short", "part2") else 0.0
    for x in ("rivalry", "guess", "short", "part2"):
        f[x] = 1.0 if fmt == x else 0.0
    f["g_conference"] = 1.0 if kind == "conference" else 0.0
    f["g_system"] = 1.0 if kind == "system" else 0.0
    f["g_city"] = 1.0 if kind == "city" else 0.0
    f["g_famous"] = 1.0 if kind == "famous" else 0.0
    f["fame_mean"] = float(np.mean([fame(s) for s in shown])) if shown else 1.0
    f["named_tease"] = 1.0 if tease else 0.0
    f["tease_fame"] = fame(tease[0]) if tease else 0.0
    f["log_margin"] = margin
    f["n_schools"] = float(n_schools)
    f["metric_street"] = 1.0 if metric == "street" else 0.0
    f["evening"], f["log_age"] = 0.5, math.log2(3)
    return f


def candidates(date):
    out = []
    groups = all_groups()
    for g in groups:
        for metric in ("w", "street"):         # "mile" is for part 2s only (below)
            # 5+ schools: a 4-school list is thin, lopsided and ends up under 30 s (Washington, Kansas, Maryland).
            if not all(comparable(s, metric) for s in g["members"]) or len(g["members"]) < 5:
                continue
            rows = ranking(g["members"], metric)
            if rows[0][2] < 10 or rows[1][2] == rows[0][2] == 0:
                continue
            tease = pick_tease(rows)
            shown = [s for r, s, v in rows[:5]]
            margin = math.log2(max(rows[0][2], 1) / max(rows[1][2], 1))
            noun = g["head"].lower().rstrip("s") if g["kind"] != "state" else "big " + g["head"].split(" ", 1)[1].lower()[:-1]
            base = dict(group=g, metric=metric, rows=rows, tease=tease, key=g["key"], kind=g["kind"],
                        head=headline(rows, metric, g["noun1"]))
            out.append(dict(base, format="countdown", id=f"{g['key']}|{metric}|countdown",
                            f=base_features("countdown", g["kind"], shown, tease, margin, len(rows), metric)))
            out.append(dict(base, format="short", id=f"{g['key']}|{metric}|short",
                            f=base_features("short", g["kind"], [s for _, s, _ in rows[:3]], tease, margin, 3, metric)))
    for a, b, label in RIVALRIES:
        rows = ranking([a, b], "w")
        if rows[0][2] == rows[1][2]:
            continue
        margin = math.log2(max(rows[0][2], 1) / max(rows[1][2], 1))
        out.append(dict(format="rivalry", id=f"rivalry:{a}|{b}", key=f"rivalry:{a}|{b}", kind="rivalry", metric="w",
                        rows=rows, tease=None, label=label, group=None,
                        f=base_features("rivalry", "", [a, b], None, margin, 2, "w")))
    rounds = []
    for s in TIER3:
        p, c = SCENE.get(s), CAMP.get(s, {})
        if not p or p.get("w", 0) < 40:
            continue
        pool = [o for o in POWER | set(TIER3) if o != s and o in SCENE and CAMP.get(o, {}).get("r") == c.get("r")]
        pool = sorted(pool, key=lambda o: (-fame(o), short(o)))[:2]
        if len(pool) == 2:
            rounds.append([(1, s, p["w"])] + [(0, o, SCENE[o]["w"]) for o in pool])
    for a in rounds:
        for b in rounds:
            sa, sb = a[0][1], b[0][1]
            if sa >= sb or CAMP[sa]["r"] == CAMP[sb]["r"]:
                continue
            third = next((r for r in rounds if r[0][1] > sb and CAMP[r[0][1]]["r"] not in (CAMP[sa]["r"], CAMP[sb]["r"])), None)
            if not third:
                continue
            sc = third[0][1]
            out.append(dict(format="guess", id=f"guess:{sa}|{sb}|{sc}", key=f"guess:{sa}|{sb}|{sc}", kind="guess", metric="w",
                            rows=a, rounds=[a, b, third], tease=None, group=None,
                            f=base_features("guess", "", [sa, sb, sc], None, 0.0, 9, "w")))
    best = past_hits()
    for g in groups:
        for metric in ("street", "mile"):
            if g["key"] in best and comparable_all(g, metric):
                rows = ranking(g["members"], metric)
                tease = pick_tease(rows)
                margin = math.log2(max(rows[0][2], 1) / max(rows[1][2], 1))
                out.append(dict(format="part2", id=f"{g['key']}|{metric}|part2", key=g["key"], kind=g["kind"], metric=metric,
                                rows=rows, tease=tease, group=g,
                                head=headline(rows, metric, g["noun1"]),
                                f=base_features("part2", g["kind"], [s for _, s, _ in rows[:5]], tease, margin, len(rows), metric)))
    return out


def comparable_all(g, metric):
    return all(comparable(s, metric) for s in g["members"])


def past_hits(min_views=1500):
    stats = jload(os.path.join(SOCIAL, "stats.json"), {})
    history = past_videos()
    dates = batch_dates(history)
    views = {(p["what"], batch_of(p, dates)): p.get("views") or 0 for p in stats.get("posts", [])
             if p.get("service", "").lower() == "tiktok" and p.get("what")}
    return {r["key"] for r in history if r["key"] and views.get((r["id"], r["date"]), 0) >= min_views}


def grouping(key):
    """'state5k:AL' and 'state:AL' are one grouping for novelty: their top schools are the same (Nov 26: Dec 7's
    Alabama 5,000+ list had the same top three as Nov 25's big-Alabama list, and the lab let it through)."""
    return re.sub(r"^state5k:", "state:", key or "")


def adjustments(c, date, history):
    """Novelty penalties and trend boosts, in log-views. Returns (total, reasons) or None to exclude."""
    d = dt.date.fromisoformat(date)
    adj, why = 0.0, []
    for h in history:
        age = (d - dt.date.fromisoformat(h["date"])).days
        if age < 0 or age > 14:
            continue
        if h["key"] and grouping(h["key"]) == grouping(c["key"]):
            if h["metric"] == c["metric"] and (c["format"] != "part2" or h["format"] == "part2"):
                return None                # never the same ranking twice in two weeks (a part 2 once)
            if c["format"] != "part2":
                adj -= 0.25
                why.append(f"same grouping {age}d ago (-0.25)")
        if age <= 3 and c.get("group") and h["key"] and grouping(h["key"]).split(":")[0] == "state" and grouping(c["group"]["region"]) == grouping(h["key"]):
            adj -= 0.15
            why.append("same state in the last 3 days (-0.15)")
        if age <= 2 and c["format"] not in ("countdown",) and h["format"] == c["format"]:
            adj -= 0.2
            why.append(f"{c['format']} used {age}d ago (-0.2)")
        tease = c.get("tease")
        if tease and age <= 7 and c["format"] != "part2":    # a part 2 answers the earlier tease on purpose
            hook = next((s for s in h["video"].get("scenes", []) if s.get("style") == "hook"), {})
            if short(tease[0]) in hook.get("sub", ""):
                adj -= 0.3
                why.append(f"teased {short(tease[0])} {age}d ago (-0.3)")
    for e in CALENDAR:
        if not (e["start"] <= date <= e["end"]):
            continue
        if ("format" in e and e["format"] != c["format"]) or ("kinds" in e and c["kind"] not in e["kinds"]) \
                or ("keys" in e and c["key"] not in e["keys"]):
            continue
        adj += e["weight"]
        why.append(f"{e['why']} (+{e['weight']})")
    trends = jload(os.path.join(LAB, "trends.json"), {})
    text = " ".join(short(s) for _, s, _ in c["rows"]) + " " + c["key"]
    for t in trends.get("boost", []) if trends.get("date", date) >= (d - dt.timedelta(days=2)).isoformat() else []:
        if re.search(t["match"], text, re.I):
            adj += float(t.get("weight", 0.15))
            why.append(f"in the news: {t.get('why', t['match'])} (+{t.get('weight', 0.15)})")
    return adj, why


def plan(date, seed=None, draws=300):
    m = fit()
    rng = np.random.default_rng(seed if seed is not None else int(date.replace("-", "")))
    # Dec 13: not the batch being planned. Re-scripting a day (script --force) used to read that day's own
    # videos as "used 0 days ago", drop every pin and pick four other videos.
    history = [h for h in past_videos() if h.get("batch") != date]
    o = m["views"]
    cands = []
    for c in candidates(date):
        a = adjustments(c, date, history)
        if a is None:
            continue
        c["adj"], c["adj_why"] = a
        x = xvec(c["f"], m)
        c["x"] = x
        c["pred"] = float(x @ o["mu"])
        c["pred_sd"] = float(math.sqrt(x @ o["S"] @ x))
        cands.append(c)
    betas = rng.multivariate_normal(o["mu"], o["S"], size=draws)
    X = np.array([c["x"] for c in cands])
    adj = np.array([c["adj"] for c in cands])
    scores = X @ betas.T + adj[:, None]
    # What counts as new: formats, groupings and metrics seen in fewer than 3 videos.
    untested = {n for n, k in FEATS if n in NOVEL and sum(1 for r in m["rows"] if r["f"][n] == 1.0) < 3}
    for c in cands:
        nov = {n for n in untested if c["f"][n] == 1.0}
        if c["format"] == "part2":
            nov.discard("metric_street")          # a part 2 is defined by its new metric
            nov -= {"g_system", "g_city", "g_famous"}   # and its grouping was already tested by the hit it follows
        c["novel"] = sorted(nov)
    is_cd = np.array([c["format"] == "countdown" and not c["novel"] for c in cands])
    is_ex = np.array([len(c["novel"]) == 1 for c in cands])
    for i, c in enumerate(cands):
        pool = is_cd if is_cd[i] else is_ex
        if not pool.any():
            c["win_rate"] = 0.0
            continue
        top = np.sort(scores[pool], axis=0)[-5:, :].min(axis=0)
        c["win_rate"] = float((scores[i] >= top).mean())
    s = scores[:, 0]
    chosen, used_keys, used_tops, used_kinds, used_novel = [], set(), set(), set(), set()
    # Pinned for this date by the day's research (trends.json "pin"): e.g. the part 2 of a hit. They go first,
    # in the slot they belong to, and the draw fills the rest.
    trends = jload(os.path.join(LAB, "trends.json"), {})
    for pid in (trends.get("pin", []) if trends.get("date") == date else []):
        i = next((k for k, c in enumerate(cands) if c["id"] == pid and (is_cd[k] or is_ex[k])), None)
        if i is None:
            print(f"pinned {pid} isn't a candidate today (used recently, or more than one new thing); skipped")
            continue
        c, slot = cands[i], "proven" if is_cd[i] else "experiment"
        if len(chosen) < 4:                    # the day's research may pin more than two of one slot
            c["sample"], c["slot"] = float(s[i]), slot
            chosen.append(c)
            used_keys.add(c["key"]), used_tops.add(c["rows"][0][1]), used_kinds.add(c["kind"])
            used_novel.update(c["novel"] + (["metric_street"] if c["format"] == "part2" else []))
    for slot, pool, strict in (("proven", is_cd, True), ("proven", is_cd, False), ("experiment", is_ex, True)):
        order = sorted([i for i in range(len(cands)) if pool[i]], key=lambda i: -s[i])
        picked = sum(1 for c in chosen if c["slot"] == slot)
        if picked >= 2 or len(chosen) >= 4:
            continue
        for i in order:
            c = cands[i]
            top = c["rows"][0][1]
            if c["key"] in used_keys or top in used_tops:
                continue
            if slot == "proven" and strict and c["kind"] in used_kinds:
                continue
            if slot == "experiment" and set(c["novel"]) & used_novel:
                continue
            c["sample"], c["slot"] = float(s[i]), slot
            chosen.append(c)
            used_keys.add(c["key"]), used_tops.add(top), used_kinds.add(c["kind"])
            used_novel.update(c["novel"] + (["metric_street"] if c["format"] == "part2" else []))
            picked += 1
            if picked == 2:
                break
    cd = [c for c in chosen if c["slot"] == "proven"]
    ex = [c for c in chosen if c["slot"] == "experiment"]
    chosen = [x for pair in zip(cd, ex) for x in pair] + cd[len(ex):] + ex[len(cd):]
    ranked = sorted(cands, key=lambda c: -c["pred"])
    return m, chosen, ranked


def why_text(c, m):
    o = m["views"]
    contrib = [(FEATS[j - 1][0], float(c["x"][j] * o["mu"][j])) for j in range(1, len(FEATS) + 1)]
    contrib = [k for k in sorted(contrib, key=lambda t: -abs(t[1])) if abs(k[1]) > 0.05 and k[0] != "log_age"][:3]
    parts = [f"{'+' if v > 0 else '-'} {SAY[n]}" for n, v in contrib]
    return "; ".join(parts + c["adj_why"])


def describe(c):
    if c["format"] == "rivalry":
        return f"rivalry: {short(c['rows'][0][1])} vs {short(c['rows'][1][1])}"
    if c["format"] == "guess":
        return "guess the campus: " + ", ".join(short(r[0][1]) for r in c["rounds"])
    g = c["group"]
    t = f", tease {short(c['tease'][0])} ({ordinal(c['tease'][1])})" if c.get("tease") else ""
    return f"{c['format']}: {g['title']} by {c['metric']} (#1 {short(c['rows'][0][1])} {c['rows'][0][2]}{t})"


def cmd_plan(date):
    m, chosen, ranked = plan(date)
    out = {"date": date, "videos_learned_from": len(m["rows"]), "r2_views": round(m["views"]["r2"], 2), "chosen": [], "top": []}
    for c in chosen:
        out["chosen"].append(slim(c, m))
    for c in ranked[:15]:
        out["top"].append(slim(c, m))
    jsave(os.path.join(LAB, f"plan-{date}.json"), out)
    print(f"learned from {len(m['rows'])} videos (views R^2 {m['views']['r2']:.2f})\n\nchosen for {date}:")
    for c in out["chosen"]:
        print(f"  {c['slot'] or '':<10} {c['what']}  [new: {', '.join(c['new']) or 'nothing'}]\n            predicted {c['views_mid']:,} views (80%: {c['views_lo']:,}-{c['views_hi']:,}), "
              f"wins {c['win_rate']:.0%} of draws\n            why: {c['why']}")
    print("\nhighest predicted overall:")
    for c in out["top"][:8]:
        print(f"  {c['views_mid']:>6,}  {c['what']}")
    return out


def slim(c, m):
    lo, mid, hi = (math.expm1(c["pred"] + z * c["pred_sd"]) for z in (-1.28, 0, 1.28))
    return {"id": c["id"], "format": c["format"], "slot": c.get("slot"), "new": c.get("novel", []), "what": describe(c), "views_mid": int(mid), "views_lo": int(lo),
            "views_hi": int(hi), "win_rate": round(c.get("win_rate", 0), 3), "why": why_text(c, m)}


# ---- scripts ------------------------------------------------------------------

Q_CAMPUS = ["university campus autumn", "college students walking campus", "students on campus lawn"]


COMPASS = {"N": "North", "S": "South", "E": "East", "W": "West"}


def street_label(street):
    """'N St' is North Street, not a compass letter on a nameless street: said as "Street" alone it broke the
    Stephen F. Austin line (Nov 28). Spell the direction out when nothing but a suffix follows it."""
    w = (street or "").split()
    if len(w) == 2 and w[0] in COMPASS and w[1] in STREET_SAY:
        return f"{COMPASS[w[0]]} {w[1]}"
    # Dec 16: "W End Ave" is West End Avenue (Vanderbilt); the voice dropped the "W" and said "End Avenue".
    if len(w) >= 2 and w[0] in COMPASS and w[1] == "End":
        return " ".join([COMPASS[w[0]]] + w[1:])
    return street


def rank_scene(c, i, num, label=None):
    r, s, v = c["rows"][i]
    p = SCENE[s]
    street = street_label((p.get("st") or [[None]])[0][0])
    ties = [short(t) for rr, t, _ in c["rows"] if rr == r and t != s]
    # Dec 10: grid addresses lose their directions in the data, so Rexburg's "W 2nd S" and "S 2nd W" (two streets)
    # merged into a bare "2nd" for BYU-Idaho. A bare number names no one street: say neither.
    sub = (f"Busiest food street: {street}" if street and not re.fullmatch(r"\d+(st|nd|rd|th)", street)
           else "Within half a mile of campus")
    if c["metric"] == "street":
        sub = "Within a mile of campus"
    if c["metric"] == "mile":
        sub = f"Within a mile of campus · {METRICS['w']['value'](p)} within a 10-minute walk"
    if ties and num:
        sub = f"Tied with {' and '.join(ties)} for {ordinal(r)}. " + sub
    sc = {"beats": 8 if num == "1" else 7, "style": "rank", "num": num, "text": card_name(c, s), "count": v, "sub": sub,
          "map": s + ("@mile" if c["metric"] == "mile" else ""),
          "label": label or METRICS[c["metric"]]["label"] or f"places to eat on {street}"}
    return sc


ACRONYMS = {"texas-a-and-m-university-college-station": "Texas A&M", "the-university-of-tennessee-knoxville": "UT Knoxville", "washington-state-university": "WSU", "university-of-kansas": "KU", "kansas-state-university": "K-State",
            "university-of-houston": "UH", "university-of-houston-downtown": "UH-Downtown",
            "university-of-houston-clear-lake": "UH-Clear Lake", "oklahoma-state-university-main-campus": "Oklahoma State",
            "indiana-university-bloomington": "IU Bloomington", "university-of-maryland-college-park": "UMD",
            "university-of-michigan-ann-arbor": "UMich", "university-of-minnesota-twin-cities": "UMN Twin Cities",
            "university-of-oklahoma-norman-campus": "OU", "university-of-washington-seattle-campus": "UW Seattle",
            "university-of-wisconsin-madison": "UW-Madison"}


def tease_name(slug, g):
    """'Hint: it's not Kansas' reads as the state in a Kansas ranking: say KU, or the University of Kansas."""
    n = short(slug)
    # Dec 6: groups from NEW_GROUPS carry no "place", so "Which Florida public university" hinted "it's not Florida".
    # A state named in the hook's question counts as the place.
    place = (g or {}).get("place") or next((st for st in STATES.values()
                                            if re.search(rf"\b{re.escape(st)}\b", (g or {}).get("which", ""))), None)
    # Dec 14: only a short name that IS the place ("Kentucky", "Kansas"). "Ohio State" in an Ohio list hinted
    # "it's not Ohio State University" while its own card said "Ohio State".
    if place and place.lower() == n.lower():
        if slug in ACRONYMS:
            return ACRONYMS[slug]
        full = re.sub(r"\s*-\s*(Main Campus|Campus Immersion)$", "", camp(slug).get("n", n))
        full = re.sub(r"^The (University of )", r"\1", full)    # "it's not the University of Alabama", not "The"
        return "the " + full if full.startswith("University of ") else full
    return n


def card_name(c, slug):
    """Dec 10: in a state's own list a school whose short name is the state ("Indiana" for IU in a ranking of
    Indiana universities) reads as the state on its card and in the voiceover: use the hint's name, without "the"."""
    n, g = short(slug), c.get("group") or {}
    if g.get("place") and n.lower() == g["place"].lower():
        return re.sub(r"^the ", "", tease_name(slug, g))
    return n


def style_for(vid, date):
    """Lab v2's settings for one video. One video in four flips one setting, so our own results can
    confirm or overrule what the niche suggests."""
    import random
    try:
        import lab2
        k = lab2.knobs()
    except Exception:
        k = {"shot_target_s": None, "hook_beats": 4, "loop_end": False}
    rng = random.Random(f"{date}:{vid}")
    shot = float(k.get("shot_target_s") or 6.0)
    punch, loop = shot < 5.0, bool(k.get("loop_end"))
    if rng.random() < 0.25:            # a real test: punch-ins every ~2 s, or none at all
        if rng.random() < 0.5:
            punch = not punch
            shot = 2.0 if punch else shot
        else:
            loop = not loop
    return {"punch": punch, "loop_end": loop, "hook_beats": int(k.get("hook_beats") or 4), "shot_target_s": shot}


def apply_style(spec, style):
    """Punch-ins to reach the target shot length, the hook length, and an optional looping ending."""
    scenes = spec["scenes"]
    if scenes and scenes[0]["style"] == "hook" and spec["lab"]["format"] in ("countdown", "short", "part2"):
        scenes[0]["beats"] = style["hook_beats"]
    used_punch = False
    if style["punch"]:
        for sc in scenes:
            if sc["style"] == "rank":
                n = int((sc["beats"] * 0.75) // style["shot_target_s"]) - 1
                if n > 0:
                    sc["punch"] = [round((i + 1) / (n + 1), 3) for i in range(n)]
                    used_punch = True
    used_loop = False
    if style["loop_end"] and spec["lab"]["format"] in ("countdown", "short", "part2") and scenes[-1]["style"] == "end":
        scenes.pop()                       # end on #1's map, which is also the opening frame: a seamless loop
        scenes[-1]["beats"] += 2
        used_loop = True
    spec["lab"]["style"] = {"punch": used_punch, "loop_end": used_loop, "hook_beats": scenes[0]["beats"],
                            "shot_target_s": style["shot_target_s"]}
    if narrate(spec):
        spec["lab"]["style"]["voice"] = True
    return spec


def video_spec(c, vid):
    return apply_style(_video_spec(c, vid), style_for(vid, c.get("date", "")))


ORDINAL = {1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth", 6: "sixth", 7: "seventh", 8: "eighth", 9: "ninth",
           10: "tenth", 11: "eleventh", 12: "twelfth", 13: "thirteenth", 14: "fourteenth", 15: "fifteenth", 16: "sixteenth",
           17: "seventeenth", 18: "eighteenth", 19: "nineteenth", 20: "twentieth"}


STREET_SAY = {"St": "Street", "Ave": "Avenue", "Blvd": "Boulevard", "Dr": "Drive", "Rd": "Road", "Ln": "Lane", "Pkwy": "Parkway",
              "Pl": "Place", "Sq": "Square", "Hwy": "Highway", "Ct": "Court", "Ter": "Terrace", "Cir": "Circle",
              "Tpke": "Turnpike"}   # Dec 6: St. John's "Union Tpke" was spoken letter by letter


def street_say(sub):
    """'Busiest food street: 14th St NW' -> '14th Street' (spoken; compass suffixes dropped)."""
    m = re.match(r"Busiest food street:\s*(.+)$", sub or "")
    if not m:
        return None
    words = [w for w in m.group(1).split() if w not in ("NW", "NE", "SW", "SE", "N", "S", "E", "W")]
    # Nov 29: a leading "St" is a saint ("St Germain St" -> "Saint Germain Street"), not "Street Germain Street".
    return " ".join("Saint" if w == "St" and i == 0 and len(words) > 1 else STREET_SAY.get(w, w)
                    for i, w in enumerate(words)) or None


def narrate(spec):
    """A spoken line ("say") for each scene of a countdown, the way a creator would read it: the
    question from the first frame, last place called out (people send that one to a friend), the
    hinted school's surprise, each reveal as it lands, #1 with its margin. Only when the voice is
    installed (tts.py); a line is read with acronyms spelled out. Returns True when lines were added."""
    import tts
    if not tts.engine() or spec.get("lab", {}).get("format") not in ("countdown", "part2", "rivalry"):
        return False
    scenes = spec["scenes"]
    if spec["lab"]["format"] == "rivalry":      # read what's on screen: the question, each count, the verdict
        for sc in scenes:
            text = re.sub(r"[*]", "", sc.get("text", ""))
            if sc["style"] == "rank":
                sc["say"] = f"{text}: {sc['count']:,}."
            elif sc["style"] == "hook":
                sc["say"] = text + " Guess before it shows."
            elif text:
                sc["say"] = text
        return True
    hook = next((sc for sc in scenes if sc["style"] == "hook"), None)
    if not hook:
        return False
    tease = re.search(r"it's not (.+?)\.?$", hook.get("sub", ""))
    tease = tease.group(1) if tease else None
    hook["say"] = re.sub(r"\bbig\s+", "", re.sub(r"[*]", "", hook["text"]))
    before = {}
    if spec["lab"]["format"] == "part2":
        q = re.sub(r"^Part 2:\s*", "", hook["say"])
        hook["say"] = "You asked for part two. " + q[:1].upper() + q[1:]
        g = next((g for g in all_groups() if g["key"] == spec["lab"].get("key")), None)
        if g:   # where each school stood in the original video (restaurants within a 10-minute walk)
            before = {short(s_): r for r, s_, _ in ranking(g["members"], "w")}
    counts = [sc.get("count") for sc in scenes if sc["style"] == "rank"]
    top, second = (counts[-1], counts[-2]) if len(counts) >= 2 else (None, None)
    prev_num, prev_last_tied = None, False
    for sc in scenes:
        if sc["style"] == "list" and sc.get("rows"):
            rows = sc["rows"]
            r0 = rows[0]
            n0 = int(str(r0[2]).replace(",", "") or 0) if str(r0[2]).replace(",", "").isdigit() else None
            just = 'just ' if n0 is not None and 0 < n0 < 10 else ''
            tied = [r for r in rows if r[0] == r0[0]]       # Nov 26: a tie at the bottom is said as one
            if len(tied) == 1:
                line = f"Dead last: {r0[1]}. Zero." if n0 == 0 else f"Dead last: {r0[1]}, with {just}{r0[2]}."
            elif len(tied) <= 3:
                names = ", ".join(r[1] for r in tied[:-1]) + " and " + tied[-1][1]
                line = f"Tied for dead last: {names}. Zero." if n0 == 0 else f"Tied for dead last: {names}, with {just}{r0[2]} each."
            else:
                line = f"{len(tied)} schools tie for dead last, with {'zero' if n0 == 0 else just + str(r0[2])}."
            if n0 is not None and n0 <= 5:
                line += " Pack a lunch."
            rest = rows[len(tied):]
            if len(rest) <= 4:
                line += (" " + " ".join(f"{r[1]}, {r[2]}." for r in rest)) if rest else ""
            else:
                hinted = next((r for r in rest if tease and r[1] == tease), None)
                if hinted:
                    rank = int(hinted[0]) if str(hinted[0]).isdigit() else None
                    lead = "" if hinted is rest[0] else f" {rest[0][1]}, {rest[0][2]}."
                    # Nov 29: a shared place is said as one ("Ohio State? Only tied for sixth.")
                    tie = "tied for " if sum(1 for r in rows if r[0] == hinted[0]) > 1 else ""
                    line += f"{lead} And {tease}? Only {tie}{ORDINAL.get(rank, hinted[0])}." if rank else ""
                else:
                    line += f" {rest[0][1]}, {rest[0][2]}. {rest[1][1]}, {rest[1][2]}."
                    # Dec 1: a teased school outside the list rows and the top five (MIT, tied for 10th of the 51
                    # land-grants) was never said, so the hook's hint went unanswered; say where it stands.
                    shown = {r[1] for r in rows} | {s2.get("text") for s2 in scenes if s2["style"] == "rank"}
                    g = (next((g for g in all_groups() if g["key"] == spec["lab"].get("key")), None)
                         if tease and tease not in shown else None)
                    if g:
                        ranks = [(r, short(s_)) for r, s_, _ in ranking(g["members"], spec["lab"].get("metric", "w"))]
                        hit = next((r for r, nm in ranks if nm == tease), None)
                        if hit:
                            tie = "tied for " if sum(1 for r, _ in ranks if r == hit) > 1 else ""
                            line += f" And {tease}? Only {tie}{ORDINAL.get(hit, ordinal(hit))}."
            sc["say"] = line.strip()
        elif sc["style"] == "rank":
            num, name, n = str(sc.get("num", "")), sc.get("text", ""), sc.get("count")
            last = not any(x["style"] == "list" for x in scenes) and sc is next(x for x in scenes if x["style"] == "rank")
            # Dec 5: a tie for last with no list on screen was said "Dead last: Oral Roberts, with 14." then "Also number 4:
            # Cal State LA. 14." (Golden Eagles); both are now said as tied for last.
            rk = [x for x in scenes if x["style"] == "rank"]
            last_tied = last and len(rk) > 1 and str(rk[1].get("num", "")) == num
            street = street_say(sc.get("sub", ""))
            if num == "1":
                big = top is not None and second and top >= 2 * second
                sc["say"] = f"And number one{', by a mile' if big else ''}: {name}. {n:,}." if isinstance(n, int) else f"And number one: {name}."
                nxt = [c for c in counts[:-1] if isinstance(c, int)][-3:]
                if isinstance(n, int) and len(nxt) == 3 and n > sum(nxt):
                    sc["say"] += " More than the next three combined."
            elif last and n == 0:
                sc["say"] = f"{'Tied for dead' if last_tied else 'Dead'} last: {name}. Zero restaurants. Pack a lunch."
            elif last:
                sc["say"] = (f"{'Tied for dead' if last_tied else 'Dead'} last: {name}, with {'just ' if isinstance(n, int) and n < 10 else ''}{n:,}."
                             + (" Pack a lunch." if isinstance(n, int) and n <= 5 else ""))
                if street and not (isinstance(n, int) and n <= 5):
                    sc["say"] += f" Busiest food street: {street}."
            elif n == 0:
                sc["say"] = f"Number {num}: {name}. Zero."
            else:
                sc["say"] = f"Number {num}: {name}. {'Just ' if isinstance(n, int) and n < 10 else ''}{n:,}." if isinstance(n, int) else f"Number {num}: {name}."
                was = before.get(name)
                if was and num.isdigit() and was - int(num) >= 2:
                    sc["say"] += f" Up from {ORDINAL.get(was, was)} last time."
                elif street:
                    sc["say"] += f" Busiest food street: {street}."
            if num and num == prev_num and prev_last_tied:   # Dec 5: the second of a tie for last
                sc["say"] = f"Also tied for last: {name}. " + ("Zero." if n == 0 else f"{n:,}." if isinstance(n, int) else "")
            elif num and num == prev_num:      # the second of a tie: "Also number 3: Mizzou. 98."
                sc["say"] = re.sub(r"^(And n|N)umber", "Also number", sc["say"], count=1)
            prev_num, prev_last_tied = num, last_tied
        elif sc["style"] == "end":
            key = spec.get("lab", {}).get("key") or ""
            if spec["lab"].get("metric") == "street":      # a street ranking names each street aloud
                for r in scenes:
                    m_ = re.match(r"places to eat on (.+)$", r.get("label") or "")
                    if r["style"] == "rank" and m_ and isinstance(r.get("count"), int):
                        lead = r["say"].split(":")[0]
                        r["say"] = f"{lead}: {r['text']}. {street_say('Busiest food street: ' + m_.group(1))}, with {r['count']} places."
            # Nov 25: the 70-visit days came from social, so the last line sends viewers to the site.
            sc["say"] = "Did we rank your school right? Tell us in the comments. Find your campus on Savor Scout dot net."
    return True


def mover(c):
    """For a part 2: (school, was, now) for the most famous school that climbed 2+ places since the original
    video (restaurants within a 10-minute walk), or None."""
    g = c.get("group")
    if c.get("format") != "part2" or not g:
        return None
    was = {s: r for r, s, _ in ranking(g["members"], "w")}
    ups = [(s, was[s], r) for r, s, _ in c["rows"] if s in was and was[s] - r >= 2]
    return max(ups, key=lambda u: (fame(u[0]), u[1] - u[2])) if ups else None


def _video_spec(c, vid):
    g, metric, rows = c.get("group"), c["metric"], c["rows"]
    phrase = METRICS[metric]["phrase"]
    if c["format"] in ("countdown", "short", "part2"):
        q = "busiest *food street?*" if metric == "street" else f"most *{phrase}?*"
        hook_text = f"{'Part 2: w' if c['format'] == 'part2' else 'W'}{g['which'][1:]} has the {q}"
        sub = f"Hint: it's not {tease_name(c['tease'][0], g)}." if c.get("tease") else "Guess before it shows."
        mv = mover(c)
        if mv:
            sub = f"Hint: {tease_name(mv[0], g)} moves up."
        scenes = [{"beats": 4, "style": "hook", "map": rows[0][1] + ("@mile" if metric == "mile" else ""), "text": hook_text, "sub": sub}]
        top_n = min(3 if c["format"] == "short" else 5, len(rows))
        while top_n < len(rows) and top_n < 7 and rows[top_n][0] <= top_n:   # keep ties together
            top_n += 1
        rest = rows[top_n:]
        if (not rest or c["format"] == "short") and re.search(r"\bof the \d+\b", g.get("title") or ""):
            # Nov 27: with no list on screen, the hook's sub-line is the only place that can say "5 of the 8
            # MEAC schools"; without it the video reads as the whole conference.
            scenes[0]["sub"] = g["title"]
        if rest and c["format"] != "short":
            # Up to 14 rows fit on screen (reel.list_size shrinks the type past 12); a longer list shows only
            # its bottom 12 (Nov 21: 50 state flagships). Nov 26: 13 or 14 rows used to be cut to 12 under an
            # "All 18 ACC schools" title, silently dropping the place just below the countdown.
            shown = list(reversed(rest)) if len(rest) <= 14 else list(reversed(rest))[:12]
            title = g["title"] if len(rest) <= 14 else f"{g['title']}: the bottom {len(shown)}"
            scenes.append({"beats": max(4, min(16, len(shown) + 2)), "style": "list", "title": title,
                           "rows": [[str(r), short(s), str(v)] for r, s, v in shown], "q": Q_CAMPUS})
        for i in reversed(range(top_n)):
            scenes.append(rank_scene(c, i, str(rows[i][0])))
        end = {"beats": 6, "style": "end", "text": "Did we rank your school right? *Comment below.*", "sub": g["cta"]}
        if rest and c["format"] != "short":
            end["reuse"] = 1
        else:
            end["q"] = Q_CAMPUS
        scenes.append(end)
        source = g["link"]
    elif c["format"] == "rivalry":
        (_, w, vw), (_, l, vl) = rows
        scenes = [{"beats": 4, "style": "hook", "map": w,
                   "text": f"{short(rows[0][1])} vs {short(rows[1][1])}: which campus has more *restaurants within a 10-minute walk?*",
                   "sub": "Comment your guess before it shows."},
                  dict(rank_scene(c, 1, ""), beats=11), dict(rank_scene(c, 0, ""), beats=12),
                  {"beats": 8, "style": "cap", "text": margin_line(short(w), vw, vl), "q": Q_CAMPUS},
                  {"beats": 7, "style": "cap", "text": streets_line(w, l), "q": Q_CAMPUS},
                  {"beats": 7, "style": "end", "text": "Which rivalry should we settle next? *Comment below.*",
                   "sub": f"Send this to a {short(l)} fan.", "reuse": 3}]
        scenes[0]["beats"] = 7
        source = f"{SITE}/campus/{w}/"
    else:  # guess, two rounds
        scenes = []
        for k, rnd in enumerate(c["rounds"]):
            ans = rnd[0]
            opts = sorted(rnd, key=lambda r: short(r[1]))
            letter = "ABC"[[o[1] for o in opts].index(ans[1])]
            rows_ = [["ABC"[i], short(o[1]), ""] for i, o in enumerate(opts)]
            if k == 0:
                scenes.append({"beats": 6, "style": "hook", "map": ans[1],
                               "text": f"Guess the campus: *{ans[2]:,} restaurants within a 10-minute walk.*",
                               "sub": "Three rounds. Answers on screen."})
                scenes.append({"beats": 7, "style": "list", "title": "Round 1: is it...", "rows": rows_, "q": Q_CAMPUS})
            else:
                scenes.append({"beats": 8, "style": "list",
                               "title": f"Round {k + 1}: {ans[2]:,} restaurants within a 10-minute walk. Is it...", "rows": rows_, "q": Q_CAMPUS})
            scenes.append(dict(rank_scene({**c, "rows": [ans]}, 0, ""), text=f"{letter}: {short(ans[1])}", beats=10))
        scenes.append({"beats": 7, "style": "end", "text": "How many did you get? *Comment your score.*",
                       "sub": "Which campus should we hide next?", "reuse": 1})
        source = f"{SITE}/campus/{c['rounds'][0][0][1]}/"
    return {"id": vid, "mood": "upbeat", "source": source, "scenes": scenes,
            "lab": {"key": c["key"], "metric": metric, "format": c["format"], "candidate": c["id"]}}


def streets_line(w, l):
    sw, sl = ((SCENE[x].get("st") or [[None, 0]])[0] for x in (w, l))
    return (f"Busiest food streets: *{sw[0]}* ({sw[1]} places) vs. *{sl[0]}* ({sl[1]})"
            if sw[0] and sl[0] else "Every count is places to eat within half a mile of campus.")


def margin_line(w, vw, vl):
    """The rivalry's closing line, true by construction."""
    if vl > 0 and vw > 2 * vl:
        k = int(vw // vl) if vw % vl else int(vw // vl) - 1
        times = "twice" if k == 2 else f"{k} times"
        return f"{w} has more than *{times} as many.*"
    return f"{w} wins by *{vw - vl}.*"


def hashtags(slugs):
    tags = []
    for s in slugs[:3]:
        t = re.sub(r"[^a-z0-9]", "", short(s).lower())
        if t and f"#{t}" not in tags:
            tags.append(f"#{t}")
    return " ".join(tags + ["#collegelife", "#collegefood"])


def posts_for(c, vid):
    rows, metric, g = c["rows"], c["metric"], c.get("group")
    of = METRICS[metric]["of_campus"]
    method = METRICS[metric]["method"]
    if c["format"] in ("countdown", "short", "part2"):
        tease = c.get("tease")

        def place(r):   # Nov 27: "Northern Illinois is 2nd" hid that Youngstown State shares 2nd
            return f"tied for {ordinal(r)}" if sum(1 for x in rows if x[0] == r) > 1 else ordinal(r)
        lead = f"{tease_name(tease[0], g)} is {place(tease[1])}" if tease else f"{tease_name(rows[1][1], g)} is {place(rows[1][0])}"
        mv = mover(c)
        if mv:
            lead = f"{tease_name(mv[0], g)} jumps from {ordinal(mv[1])} to {ordinal(mv[2])}"
        lead = lead[0].upper() + lead[1:]
        q = (f"{g['which']} has the busiest food street?" if metric == "street"
             else f"{g['which']} has the most {METRICS[metric]['phrase']}?")
        lst = "\n".join(f"{r}. {short(s)}: {v}" for r, s, v in rows[:14])
        inline = ", ".join(f"{short(s)} {v}" for r, s, v in rows[:14])
        more = "" if len(rows) <= 14 else f" (top 14 of {len(rows)})"
        tiktok = f"{lead} 👀 {q} {g['cta']}\n\n{CTA_LINE}\n\n{hashtags([s for _, s, _ in rows])}"
        x = [f"{c['head']}\n\n{g['desc']}{more}:", lst, f"{method}\n\nLook up any campus, with the closest places first: {g['link']}"]
        threads = [f"{c['head']} {g['desc']}{more}:\n\n{inline}.\n\nDid your campus land where you expected?",
                   f"Look up any campus, with the closest places first: {g['link']}"]
        card = {"type": "ranking", "title": f"{g['head']} ranked by *{'their busiest food street' if metric == 'street' else METRICS[metric]['phrase']}*",
                "subtitle": f"{g['desc']}. " + {"street": "Places to eat on one street, within a mile.",
                                                 "mile": "Places to eat within a mile."}.get(metric, "Places to eat within half a mile."),
                "rows": [[str(r), short(s), v] for r, s, v in rows[:12]], "source": "Data: Overture Maps"}
        topic = g["head"].replace("Big ", "").replace(" universities", "").replace(" schools", "").replace(" campuses", "")
    elif c["format"] == "rivalry":
        (_, w, vw), (_, l, vl) = rows
        tiktok = (f"{short(rows[0][1])} vs {short(rows[1][1])} 👀 Which campus has more restaurants within a 10-minute walk? "
                  f"Comment your guess before it shows.\n\n{hashtags([w, l])}")
        x = [f"{short(w)} has {vw} {of}. {short(l)} has {vl}.", f"{method}\n\nLook up any campus: {SITE}/campus/{w}/"]
        threads = [f"{short(w)} has {vw} {of}. {short(l)} has {vl}.\n\nWhich rivalry should we settle next?", f"Look up any campus: {SITE}/campus/{w}/"]
        card = {"type": "ranking", "title": f"{short(w)} vs {short(l)}: *restaurants within a 10-minute walk*",
                "subtitle": "Places to eat within half a mile of each campus.", "rows": [["1", short(w), vw], ["2", short(l), vl]],
                "source": "Data: Overture Maps"}
        topic = "College Football"
    else:
        qs, answers = [], []
        for rnd in c["rounds"]:
            ans, opts = rnd[0], sorted(rnd, key=lambda r: short(r[1]))
            names = [short(o[1]) for o in opts]
            qs.append(f"{ans[2]:,} restaurants within a 10-minute walk: {names[0]}, {names[1]} or {names[2]}?")
            answers.append(f"{short(ans[1])} ({ans[2]:,}); " + ", ".join(f"{short(o[1])} has {o[2]:,}" for o in rnd[1:]))
        all_slugs = [o[1] for rnd in c["rounds"] for o in rnd]
        tiktok = f"Guess the campus 👀 Three rounds, from {len(qs)} states. Comment your score.\n\n{hashtags(all_slugs)}"
        x = ["Guess the campus, three rounds:\n\n" + "\n".join(f"{i + 1}. {q}" for i, q in enumerate(qs)),
             "Answers:\n" + "\n".join(f"{i + 1}. {a}" for i, a in enumerate(answers)) + f"\n\n{SITE}/campus/{c['rounds'][0][0][1]}/"]
        threads = ["Guess the campus, three rounds:\n\n" + "\n".join(f"{i + 1}. {q}" for i, q in enumerate(qs)) + "\n\nAnswers in the reply.",
                   " ".join(f"{i + 1}. {a}." for i, a in enumerate(answers)) + f" {SITE}/campus/{c['rounds'][0][0][1]}/"]
        card = {"type": "ranking", "title": "Guess the campus: *restaurants within a 10-minute walk*",
                "subtitle": "Places to eat within half a mile of each campus.",
                "rows": [[str(i + 1), short(sl), v] for i, (_, sl, v) in enumerate(sorted([o for rnd in c["rounds"] for o in rnd], key=lambda r: -r[2])[:8])],
                "source": "Data: Overture Maps"}
        topic = "College"
    return {"tiktok": tiktok, "x": x, "threads": threads, "card": card, "topic": topic}


def slot_times(date):
    cfg = jload(os.path.join(SOCIAL, "config.json"), {})
    rng = np.random.default_rng(int(date.replace("-", "")) + 7)
    day = dt.date.fromisoformat(date)

    def at(hm):
        h, mi = map(int, hm.split(":"))
        t = dt.datetime(day.year, day.month, day.day, h, mi, tzinfo=NY) + dt.timedelta(minutes=int(rng.integers(-3, 4)))
        return t.isoformat(timespec="seconds")
    return {k: [at(x) for x in cfg["slots"][k]] for k in ("tiktok", "twitter", "threads")}


def cmd_script(date, force=False, out_dir=None):
    out_dir = out_dir or os.path.join(BATCHES, date)
    testing = out_dir != os.path.join(BATCHES, date)
    if os.path.exists(os.path.join(out_dir, "videos.json")) and not force:
        sys.exit(f"{out_dir}/videos.json already exists (use --force to overwrite)")
    m, chosen, _ = plan(date)
    times = slot_times(date)
    videos, posts = [], {"tiktok": [], "twitter": [], "threads": [], "cards": {}}
    exps = jload(os.path.join(SOCIAL, "experiments.json"), {})
    old = {v["id"] for v in jload(os.path.join(out_dir, "videos.json"), {}).get("videos", [])}
    if old:       # re-scripting replaces the batch's own experiments, even ones whose video is no longer picked
        exps["results"] = [r for r in exps.get("results", []) if not (r.get("date") == date and r.get("video") in old)]
    for i, c in enumerate(chosen[:4]):
        base = re.sub(r"[^a-z0-9]+", "-", (c["group"]["key"].split(":")[1] if c.get("group") else c["key"].split(":")[0]
                                           + "-" + short(c["rows"][0][1])).lower()).strip("-")
        vid = f"{base}-{c['format']}"[:40]
        c["date"] = date
        spec = video_spec(c, vid)
        p = posts_for(c, vid)
        videos.append(spec)
        posts["tiktok"].append({"video": vid, "at": times["tiktok"][i], "text": p["tiktok"]})
        posts["twitter"].append({"id": f"x-{vid}", "at": times["twitter"][i], "card": vid, "thread": p["x"]})
        posts["threads"].append({"id": f"t-{vid}", "at": times["threads"][i], "card": vid, "topic": p["topic"], "thread": p["threads"]})
        posts["cards"][vid] = p["card"]
        if c.get("slot") == "experiment":
            res = exps.setdefault("results", [])
            res[:] = [r for r in res if (r.get("date"), r.get("video")) != (date, vid)]   # re-scripting replaces, never repeats
            res.append({"date": date, "video": vid, "experiment": "+".join(c["novel"]) or c["format"],
                        "what": describe(c), "status": "posted", "predicted": slim(c, m)["views_mid"]})
    jsave(os.path.join(out_dir, "videos.json"), {"date": date, "videos": videos})
    jsave(os.path.join(out_dir, "posts.json"), posts)
    if not testing:
        jsave(os.path.join(SOCIAL, "experiments.json"), exps)
    problems = check_posts(posts)
    print(f"wrote {out_dir}/videos.json and posts.json: " + ", ".join(v["id"] for v in videos))
    print("\n".join(problems) if problems else "length checks passed")
    print("Now read every line as a first-time viewer, fix wording, then build as usual.")


def check_posts(posts):
    problems = []
    for p in posts["twitter"]:
        for t in p["thread"]:
            if len(t) > 280:
                problems.append(f"{p['id']}: X post is {len(t)} characters (max 280)")
    for p in posts["threads"]:
        if len(p["thread"][0]) > 500:
            problems.append(f"{p['id']}: Threads post is {len(p['thread'][0])} characters (max 500)")
    return problems


def cmd_maps(date):
    spec = jload(os.path.join(BATCHES, date, "videos.json"), {})
    seen = {}
    for v in spec.get("videos", []):
        street_metric = v.get("lab", {}).get("metric") == "street"
        mile_metric = v.get("lab", {}).get("metric") == "mile"
        for s in v["scenes"]:
            slug = s.get("map")
            base = (slug or "").split("@")[0]
            wants_street = street_metric and s.get("style") == "rank"     # a street video's hook shares #1's map
            if slug and (slug not in seen or (wants_street and '"' not in seen[slug])) and camp(base).get("lat"):
                street = (SCENE.get(base, {}).get("st") or [[None]])[0][0] if street_metric and s.get("style") == "rank" else None
                seen[slug] = f"{slug} {camp(base)['lat']} {camp(base)['lng']}" + (f' "{street}"' if street else " --mile" if slug.endswith("@mile") else "")
    print("\n".join(seen.values()))


# ---- scoring experiments and the report --------------------------------------

def cmd_score():
    exps = jload(os.path.join(SOCIAL, "experiments.json"), {})
    stats = jload(os.path.join(SOCIAL, "stats.json"), {})
    dates = batch_dates()
    by = {(p["what"], batch_of(p, dates)): p for p in stats.get("posts", [])
          if p.get("service", "").lower() == "tiktok" and p.get("what")}
    pulled = dt.datetime.fromisoformat(stats["pulled"].replace("Z", "+00:00"))
    changed = 0
    for r in exps.get("results", []):
        p = by.get((r.get("video"), r.get("date")))
        if r.get("status") != "posted" or not p:
            continue
        age = (pulled - dt.datetime.fromisoformat(p["sent"].replace("Z", "+00:00"))).total_seconds() / 86400
        if age < 3:
            continue
        v, w = p.get("views") or 0, p.get("avg_watch_s") or 0
        r.update(views=v, watch_s=w, shares=p.get("shares") or 0, scored=stats["pulled"][:10],
                 status="promote" if v >= 1000 and w >= 9 else "drop" if v < 500 else "retry")
        changed += 1
        print(f"{r['video']}: {v:,} views, {w}s -> {r['status']}")
    jsave(os.path.join(SOCIAL, "experiments.json"), exps)
    print(f"scored {changed} experiment(s)")


def cmd_report():
    m = fit()
    rows = m["rows"]
    lines = ["# What the lab has learned", "",
             f"Learned from **{len(rows)} TikToks** posted {min(r['sent'] for r in rows)[:10]} to {max(r['sent'] for r in rows)[:10]}. "
             f"The model explains about {m['views']['r2']:.0%} of the differences in views (in-sample, so treat it as a guide). "
             "Multipliers below are on views; \"clear\" means the data shows it repeatedly, \"likely\" means it leans that way, "
             "\"unclear\" means not enough evidence yet.", ""]
    recent = [r for r in rows if r["sent"] >= (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=8)).isoformat()]
    if recent:
        v = [r["views"] for r in recent]
        lines += [f"**Last 7 days:** {len(v)} videos, median {int(np.median(v)):,} views, "
                  f"{sum(x >= 1000 for x in v)} of {len(v)} at 1,000+.", ""]
    names = [n for n, _ in FEATS]
    i, j = 1 + names.index("countdown"), 1 + names.index("tip")
    o = m["views"]
    d = float(o["mu"][i] - o["mu"][j])
    dsd = math.sqrt(max(1e-12, o["S"][i, i] + o["S"][j, j] - 2 * o["S"][i, j]))
    lines += ["## What drives views", "",
              f"- **Countdown vs. 'how to tell' tip: x{math.exp(d):.1f} views** "
              f"({'clear' if abs(d / dsd) >= 2 else 'likely' if abs(d / dsd) >= 1 else 'unclear'})"]
    for e in effects(m, "views"):
        if e["name"] == "log_age" or e["seen"] == 0:
            continue
        lines.append(f"- {SAY[e['name']]}: **x{math.exp(e['b']):.2f}** views ({e['sure']}, seen in {e['seen']} videos)")
    for label, outcome, unit in (("watch time", "watch", "s"), ("shares", "share", "x")):
        lines += ["", f"## What drives {label}", ""]
        for e in effects(m, outcome)[:5]:
            if e["name"] == "log_age" or e["seen"] == 0:
                continue
            val = f"{e['b']:+.1f} s" if unit == "s" else f"x{math.exp(e['b']):.2f}"
            lines.append(f"- {SAY[e['name']]}: **{val}** ({e['sure']})")
    if "completion" in m:
        cr = m["completion_rows"]
        lines += ["", "## What drives completion (share of the video watched)", "",
                  f"Median completion: **{np.median([r['watch'] / r['duration'] for r in cr]):.0%}** "
                  f"of the video, across {len(cr)} videos with a known length.", ""]
        for e in effects(m, "completion")[:6]:
            if e["name"] == "log_age" or e["seen"] == 0:
                continue
            lines.append(f"- {SAY[e['name']]}: **{e['b'] * 100:+.1f} points** ({e['sure']})")
    nic = m.get("niche") or {}
    platforms = nic.get("platforms") or ({"youtube": nic} if nic.get("effects") else {})
    for pname, pdata in platforms.items():
        label = {"tiktok": "TikTok", "youtube": "YouTube Shorts"}.get(pname, pname)
        how = ("views compared after controlling for each creator's followers" if pname == "tiktok"
               else "views compared with each channel's own average, so big channels don't drown out the signal")
        lines += ["", f"## What works in the niche: {label} ({pdata['videos']:,} videos, {pdata['channels']:,} accounts, {nic.get('date', '')})",
                  "", how[0].upper() + how[1:] + ".", ""]
        for name, e in sorted(pdata["effects"].items(), key=lambda kv: -abs(kv[1]["z"]))[:10]:
            sure = "clear" if abs(e["z"]) >= 2 else "likely" if abs(e["z"]) >= 1 else "unclear"
            lines.append(f"- {e['says']}: **x{e['mult']:.2f}** ({sure}, {e['seen']} videos)")
    if platforms:
        lines += ["", "The lab starts from these (both platforms combined, the more certain one counting for more) where its own "
                  "features match: " + ", ".join(SAY[k] for k in nic.get("lab_priors", {}) if k in SAY) +
                  ". Our own results then overrule them."]
    untested = [SAY[n] for n, k in FEATS if k in ("fmt", "bin") and n not in ("tip",)
                and sum(1 for r in rows if r["f"][n] not in (0, 0.0)) < 3]
    lines += ["", "## Not tested enough yet (the lab will try these)", ""] + [f"- {u}" for u in untested]
    exps = jload(os.path.join(SOCIAL, "experiments.json"), {}).get("results", [])
    if exps:
        lines += ["", "## Experiments", ""]
        for r in exps[-12:]:
            res = f"{r.get('views', '?'):,} views, {r.get('watch_s', '?')}s" if r.get("views") is not None else "waiting for 3 days of numbers"
            lines.append(f"- {r['date']} {r['experiment']}: {r['what']} -> **{r['status']}** ({res}; predicted {format(r['predicted'], ',') if isinstance(r.get('predicted'), (int, float)) else '?'})")
    lines += ["", "_Written by social/pipeline/lab.py. Regenerated every daily run._"]
    jsave_text(os.path.join(LAB, "report.md"), "\n".join(lines) + "\n")
    print("\n".join(lines))


def jsave_text(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(text)


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    cmd = args[0]
    if cmd == "snapshot":
        snapshot()
    elif cmd == "report":
        cmd_report()
    elif cmd == "plan":
        cmd_plan(args[1])
    elif cmd == "script":
        cmd_script(args[1], force="--force" in args, out_dir=args[args.index("--out") + 1] if "--out" in args else None)
    elif cmd == "score":
        cmd_score()
    elif cmd == "maps":
        cmd_maps(args[1])
    else:
        sys.exit(__doc__)
