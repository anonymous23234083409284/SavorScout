"""Does Wikidata (CC0) say any of our venues has closed for good? dissolved, official closure, demolished, state of use.

  python closed_wikidata.py WORK      reads WORK/join.json
"""
import json,sys,time,urllib.request,urllib.parse
J=json.load(open(sys.argv[1]+"/join.json",encoding="utf8")); Q={}
for r in J:
    for q in r.get("wq") or []: Q.setdefault(q,[]).append(r["s"])
ids=sorted(Q); print("ids",len(ids),"venues",len({s for v in Q.values() for s in v}),flush=True); out=[]; t0=time.time()
for k in range(0,len(ids),300):
    B=ids[k:k+300]; q="SELECT ?i ?p ?v ?vl WHERE { VALUES ?i { "+" ".join("wd:"+x for x in B)+" } VALUES (?pp ?p) { (wdt:P576 'dissolved') (wdt:P3999 'closed') (wdt:P5817 'use') (wdt:P5816 'condition') (wdt:P582 'end') (wdt:P730 'retired') } ?i ?pp ?v . OPTIONAL { ?v rdfs:label ?vl . FILTER(LANG(?vl)='en') } }"
    r=urllib.request.Request("https://query.wikidata.org/sparql",data=urllib.parse.urlencode({"query":q}).encode(),headers={"User-Agent":"open-data-reader/1.0","Accept":"application/sparql-results+json"})
    try: j=json.load(urllib.request.urlopen(r,timeout=60))
    except Exception as e: print("query",k,repr(e)[:140],flush=True); time.sleep(5); continue
    for b in j["results"]["bindings"]: out.append((b["i"]["value"].rsplit("/",1)[1],b["p"]["value"],(b.get("vl") or b["v"])["value"]))
    time.sleep(1.2)
print("answers",len(out),f"{time.time()-t0:.0f}s"); json.dump(out,open(sys.argv[1]+"/closed.json","w",encoding="utf8"),ensure_ascii=False)
for q,p,v in sorted(out,key=lambda r:(r[1],r[2])):
    if p=="use" and v=="in use": continue
    if p=="condition" and v in("preserved","well-preserved","good condition","fully restored"): continue
    print(p,v[:40],Q[q])
