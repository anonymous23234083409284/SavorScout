"""OpenStreetMap's own answer for each venue still in doubt: one request a second, live pages first.

  python osm_search.py WORK      reads WORK/decide.json, writes WORK/nom.json; can be stopped and run again
"""
import json,sys,time,re,os,urllib.request,urllib.parse
DEC,OUT=sys.argv[1]+"/decide.json",sys.argv[1]+"/nom.json"; D=json.load(open(DEC,encoding="utf8")); have=json.load(open(OUT,encoding="utf8")) if os.path.exists(OUT) else {}
L=[(r["held"],{"move":0,"look":1,"none":2}[k],r) for k in ("move","look","none") for r in D[k] if r["k"] not in ("wed","ev","exit","hotel")]; L.sort(key=lambda z:(z[0],z[1])); L=[r for _,_,r in L if r["s"] not in have]; print("to ask",len(L),flush=True)
def ask(q):
    u="https://nominatim.openstreetmap.org/search?"+urllib.parse.urlencode({"q":q,"format":"jsonv2","limit":4,"countrycodes":"us"})
    for a in range(2):
        try: r=json.load(urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"open-data-reader/1.0"}),timeout=20)); time.sleep(1.1); return [[round(float(x["lat"]),5),round(float(x["lon"]),5),x.get("category"),x.get("type"),x.get("name"),[round(float(b),5) for b in x["boundingbox"]],x["display_name"][:90]] for x in r]
        except Exception as e: print("ERR",q[:50],repr(e)[:90],flush=True); time.sleep(8)
    return None
t0=time.time()
for i,r in enumerate(L):
    n=re.sub(r"\s*\(.*?\)","",r["n"]).strip(); a=ask(f"{n}, {r['c']}, {r['r']}")
    if a==[]: a=ask(f"{n}, {r['r']}") 
    if a is None: continue
    have[r["s"]]=a
    if i%25==24: json.dump(have,open(OUT,"w",encoding="utf8"),ensure_ascii=False); print(i+1,f"{time.time()-t0:.0f}s",flush=True)
json.dump(have,open(OUT,"w",encoding="utf8"),ensure_ascii=False); print("NOMINATIM DONE",len(have),f"{time.time()-t0:.0f}s")
