"""Which venues does Wikipedia describe in the past tense? Article titles from Wikidata, then the opening sentences, 20 articles
a request and one request every 3 seconds, waiting as long as the site asks. Only used to flag a venue for a look: nothing is copied.

  python wikipedia_read.py WORK      reads WORK/join.json, writes WORK/wiki.json; then node wikipedia_closed.js WORK
"""
import json,sys,time,re,os,urllib.request,urllib.parse,urllib.error
J=json.load(open(sys.argv[1]+"/join.json",encoding="utf8")); OUT=sys.argv[1]+"/wiki.json"; Q={}; UA={"User-Agent":"open-data-reader/1.0"}
for r in J:
    for q in r.get("wq") or []: Q.setdefault(q,[]).append(r["s"])
D=json.load(open(OUT,encoding="utf8")) if os.path.exists(OUT) else {"title":{},"text":{}}; ids=sorted(q for q in Q if q not in D["title"]); t0=time.time()
for k in range(0,len(ids),400):
    B=ids[k:k+400]; q="SELECT ?i ?n WHERE { VALUES ?i { "+" ".join("wd:"+x for x in B)+" } ?a schema:about ?i ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?n . }"
    try: j=json.load(urllib.request.urlopen(urllib.request.Request("https://query.wikidata.org/sparql",data=urllib.parse.urlencode({"query":q}).encode(),headers={**UA,"Accept":"application/sparql-results+json"}),timeout=60))
    except Exception as e: print("titles",k,repr(e)[:120],flush=True); time.sleep(5); continue
    for x in B: D["title"].setdefault(x,None)
    for b in j["results"]["bindings"]: D["title"][b["i"]["value"].rsplit("/",1)[1]]=b["n"]["value"]
    time.sleep(1)
json.dump(D,open(OUT,"w",encoding="utf8"),ensure_ascii=False); T=sorted({t for t in D["title"].values() if t and t not in D["text"]}); print("articles",len([t for t in D["title"].values() if t]),"to read",len(T),f"{time.time()-t0:.0f}s",flush=True)
t0=time.time(); bad=0; k=0
while k<len(T):
    u="https://en.wikipedia.org/w/api.php?"+urllib.parse.urlencode({"action":"query","prop":"extracts","exintro":1,"explaintext":1,"exsentences":3,"exlimit":20,"titles":"|".join(T[k:k+20]),"format":"json","maxlag":5})
    try: j=json.load(urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"open-data-reader/1.0"}),timeout=30))
    except urllib.error.HTTPError as e:
        w=int(e.headers.get("Retry-After") or 60); bad+=1; print("asked to wait",w,"at",k,flush=True)
        if bad>5: print("STOPPED, too many refusals"); break
        time.sleep(min(w,120)+2); continue
    except Exception as e: print(repr(e)[:90],flush=True); time.sleep(10); bad+=1; 
    else:
        back={n["to"]:n["from"] for n in j.get("query",{}).get("normalized",[])}
        for p in j.get("query",{}).get("pages",{}).values(): D["text"][back.get(p["title"],p["title"])]=p.get("extract","")
        k+=20
        if k%400==0: json.dump(D,open(OUT,"w",encoding="utf8"),ensure_ascii=False); print(k,f"{time.time()-t0:.0f}s",flush=True)
    if bad>8: break
    time.sleep(3)
json.dump(D,open(OUT,"w",encoding="utf8"),ensure_ascii=False); print("WIKI DONE",len(D["text"]),f"{time.time()-t0:.0f}s")
