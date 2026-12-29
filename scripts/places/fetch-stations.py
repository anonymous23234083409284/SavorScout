"""Rail and subway stations of the US, from OpenStreetMap (ODbL), for the places-by-stop section of the city pages.
  python fetch-stations.py OUT.json"""
import json, sys, urllib.request, urllib.parse, time
BOX = {"lower48": "24.4,-125,49.4,-66.9", "hi": "18.8,-160.3,22.3,-154.7", "ak": "54,-170,71.5,-130"}
out = []
for k, b in BOX.items():
    q = f'[out:json][timeout:100];(node["railway"="station"]["name"]({b});node["station"~"subway|light_rail"]["name"]({b}););out;'
    r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(),
                               headers={"User-Agent": "open-data-reader/1.0", "Accept": "application/json"})
    t = time.time(); d = json.load(urllib.request.urlopen(r, timeout=115)); print(k, len(d["elements"]), f"{time.time()-t:.0f}s", flush=True)
    for e in d["elements"]:
        g = e.get("tags", {})
        out.append({"n": g["name"], "lat": e["lat"], "lng": e["lon"], "net": g.get("network", ""), "op": g.get("operator", ""), "st": g.get("station", ""), "use": g.get("usage", ""),
                    "sub": g.get("subway", ""), "lr": g.get("light_rail", ""), "tr": g.get("train", ""), "her": g.get("heritage", "") or g.get("railway:preserved", ""), "tour": g.get("tourism", ""), "line": g.get("line", "")})
    time.sleep(3)
json.dump(out, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False)
print(len(out))
