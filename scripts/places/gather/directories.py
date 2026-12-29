"""Pages about a restaurant that are not the restaurant's own.

Map copies, menu collections, review and city guides, old articles: each makes a page for a place out of somebody else's
data, and the page stays up after the place has closed. It proves nothing about an open door, and its hours are nobody's
word. Site builders, ordering services, hotels, malls and campuses are left out of this list on purpose: there the page
is the restaurant's own, or belongs to whoever runs the building.

copied(url) looks at where a link ends up, so pass the final address when there is one: poi.place, jany.io and keeq.io
all lead to edan.io.
"""
import re
from urllib.parse import urlsplit

HOSTS = frozenset("""
edan.io poi.place jany.io lany.io keeq.io paqe.io jeeq.io yeeq.io slue.io
foodeist.com food-places.com food-ts.com food-pi.com food-24h.com four-food.com 4-food.com t2-food.com food61.com food62.com food73.com food74.com
food96.com food94.com food90.com food83.com
jmaps.net riny.top pily.top piyw.top piyn.top piky.top pery.top jawy.top rinns.top mapsy.top rendy.top
gogiw.com emaps.top kmaps.top lmaps.top mmaps.top silvermap.top almap.top
retmaps.com opmap.top voltd.top varmp.top cily.top lolcv.top sertp.top vymaps.top
yvmaps.com vindy.top kusn.top pucy.top tarzhome.net libino.top lordmap.top murti.top hudut.top xmaps.top zups.top lutty.top raxper.top
vuyo.me usplaces.me mapz4.com zoynu.com dotlo.me dinfo.me ilacfiyati.org elomaps.me bizsite.link usmapz.me usmapy.com robunz.com
emayon.com lohuz.com localz24.com findbusiness.solutions location.com runinos.com cyrusramsey.com profile.place gofreeweb.com weeblyte.com
cafecityguide.website mybistro.online bestcafes.online gastrobars.com 24cafes.com restaurant-facilities.com goodbistros.com cafesplanet.com
favorite-cafes.com gastro-america.com millionsofcafes.com all-cafes.com cafes-usa.com cafe-inspector.com local-cafes.com cafes-nearby.com
cafes-world.com cafes-guide.com cafes-city.com top-cafes.com coffeebars.us bestcoffeenearme.us
restaurantwebx.com restaurantwebexpert.com restaurantwebexperts.com restaurantsnapshot.com restaurantportals.com restaurantselects.com
diningoption.com dineoption.com dineoptions.com restoguides.com
menupages.com eat24hour.com menuguide.com usmenuguide.com menutoeat.com menusinla.com midlandmenus.com paducahmenus.com cortlandmenus.com
niagarafallsmenus.com oxfordmenus.com saratogaspringsmenus.com ithacamenus.com athensmenus.com rgvmenu.com rioxp.net singleplatform.com sirved.com
sluurpy.us openmenu.com jpn-restaurants.com restaurants-us.com restaurants-info.com thaicuisine.com pizzeriaspr.com restauranteur.com zabihah.com
koshernear.me happycow.net restaurantguru.com beermenus.com untappd.com untp.beer destination-bbq.com roadtrippers.com attractionsbook.com fivestars.com
yellowpagesdirectory.com yellowpagesgoesgreen.org buzzfile.com hub.biz manta.com westernunion.com workstream.us giftly.com treatgiftcards.com
ezcater.com city-data.com tickeri.com ticketmaster.com goherbalife.com herbalife.com whatsapp.com wa.me
eater.com thrillist.com texasmonthly.com houstonpress.com dallasobserver.com metrotimes.com usatoday.com lasvegassun.com alteatscolumbus.com
localwiki.org kansastravel.org koreaportal.com thereggae411.com longisland.com dallas.com sanantonio.com santacruz.com santabarbara.com carmel.com
eatsnowmass.com jocogov.org
""".split())
# a tourist office's list, an article with its date in the address, a search page
PATHS = re.compile(r"/listings?/|/(?:19|20)[0-2]\d/[01]?\d/|/en-view\.php")
OFFICE = re.compile(r"^(?:www\.)?visit[a-z]")
SEARCH = re.compile(r"^/(?:search|maps|url)\b")


def host(url):
    """'https://la-familia.edan.io/menu' -> 'edan.io'"""
    try:
        h = urlsplit(url if "//" in url else "//" + url).hostname or ""
    except ValueError:
        return ""
    return ".".join(h.lower().split(".")[-2:])


def copied(url):
    if not url:
        return False
    h = host(url)
    if h in HOSTS:
        return True
    try:
        u = urlsplit(url if "//" in url else "//" + url)
    except ValueError:
        return False
    path = u.path.lower()
    return bool(PATHS.search(path) or OFFICE.match((u.hostname or "").lower()) or (h == "google.com" and SEARCH.match(path)))
