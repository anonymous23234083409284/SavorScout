"""Where does each venue's other name lead? Every aka and short name is resolved to an article (redirects followed), 50 to a request, one request every 3 seconds.

  python names_read.py WORK      writes WORK/aka.json; then node names_check.js WORK
"""
import json,os,sys,time,urllib.request,urllib.parse,urllib.error
OUT=sys.argv[1]+"/aka.json"; V=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data","near-points.json"),encoding="utf8"))
T=sorted({a for v in V for a in [v["n"],*v.get("aka",[]),*v.get("short",[])] if len(a)>4 and "|" not in a and "#" not in a}); print("names",len(T),flush=True)
res={}; i=0
while i<len(T):
    q=urllib.parse.urlencode({"action":"query","format":"json","formatversion":"2","redirects":"1","prop":"pageprops|coordinates","ppprop":"disambiguation|wikibase_item","colimit":"max","titles":"|".join(T[i:i+50])})
    rq=urllib.request.Request("https://en.wikipedia.org/w/api.php",data=q.encode(),headers={"User-Agent":"open-data-reader/1.0"})
    try: d=json.load(urllib.request.urlopen(rq,timeout=40))
    except urllib.error.HTTPError as e:
        if e.code==429: w=int(e.headers.get("Retry-After") or 30); print("asked to wait",w,flush=True); time.sleep(min(w,120)+1); continue
        raise
    k=d["query"]; m={t:t for t in T[i:i+50]}
    for key in ("normalized","redirects"):
        r={x["from"]:x["to"] for x in k.get(key,[])}; m={a:r.get(b,b) for a,b in m.items()}
    pg={p["title"]:p for p in k["pages"]}
    for a,b in m.items():
        p=pg.get(b)
        if p and not p.get("missing"): c=(p.get("coordinates") or [None])[0]; res[a]=[p["title"],"disambiguation" in (p.get("pageprops") or {}),(p.get("pageprops") or {}).get("wikibase_item"),[c["lat"],c["lon"]] if c else None]
    i+=50; time.sleep(3)
json.dump(res,open(OUT,"w",encoding="utf8"),ensure_ascii=False); print("AKA DONE",len(res),flush=True)
