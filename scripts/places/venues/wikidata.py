"""Coordinates on Wikidata (CC0) for every venue name we use: one polite query at a time, 120 names each.

  python wikidata.py WORK [seconds]      writes WORK/wd.json; run it again until nothing is left to ask
"""
import json,sys,re,time,urllib.request,urllib.parse,os
OUT=sys.argv[1]+"/wd.json"; V=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data","near-points.json"),encoding="utf8")); names=set()
for v in V:
    for n in [v["n"],*v.get("aka",[])]:
        n=n.strip(); names.add(n); b=re.sub(r"\s*\(.*?\)","",n).strip(); names.add(b); names.add(re.sub(r"^The ","",b)); names.add(re.sub(r",.*$","",b)); names.add(b.replace("&","and")); names.add(b.replace(" and "," & ")); names.add(b.replace("'","’"))
names=sorted(n for n in names if len(n)>=5); out=json.load(open(OUT,encoding="utf8")) if os.path.exists(OUT) else {"done":[],"rows":[]}; done=set(out["done"]); names=[n for n in names if n not in done]; print("names to ask",len(names)); t0=time.time(); LIM=float(sys.argv[2]) if len(sys.argv)>2 else 80
q=lambda s: '"'+s.replace("\\","\\\\").replace('"','\\"')+'"@en'
for k in range(0,len(names),120):
    if time.time()-t0>LIM: print("time up, run again"); break
    B=names[k:k+120]; Q="SELECT ?l ?i ?c WHERE { VALUES ?l { "+" ".join(map(q,B))+" } ?i rdfs:label|skos:altLabel ?l ; wdt:P625 ?c . }"
    r=urllib.request.Request("https://query.wikidata.org/sparql",data=urllib.parse.urlencode({"query":Q}).encode(),headers={"User-Agent":"open-data-reader/1.0","Accept":"application/sparql-results+json"})
    try: j=json.load(urllib.request.urlopen(r,timeout=60))
    except Exception as e: print("query",k,repr(e)[:160]); time.sleep(5); continue
    for b in j["results"]["bindings"]:
        m=re.match(r"Point\((\S+) (\S+)\)",b["c"]["value"])
        if m: out["rows"].append([b["l"]["value"],b["i"]["value"].rsplit("/",1)[1],float(m[2]),float(m[1])])
    out["done"]+=B; json.dump(out,open(OUT,"w",encoding="utf8"),ensure_ascii=False); time.sleep(1)
print("asked",len(out["done"]),"answers",len(out["rows"]),f"{time.time()-t0:.0f}s")
