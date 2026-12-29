"""AllThePlaces (CC0): every US food location in the brands' own store lists,
with the hours those lists give. Fetches only files that can hold US stores.

  python atp_fetch.py DATA RUN [suffix]      after atp_list.py, with the same RUN and suffix
"""
import sys,json,re,zlib,struct,time,urllib.request
from concurrent.futures import ThreadPoolExecutor,as_completed
import pyarrow as pa,pyarrow.parquet as pq
D,RUN=sys.argv[1:3]; SFX=sys.argv[3] if len(sys.argv)>3 else ""; U=f"https://alltheplaces-data.openaddresses.io/runs/{RUN}/output.zip"
L=json.load(open(D+f"/atp_files{SFX}.json"))
SKIP=re.compile(r"address|_trees|poles|street_lamp|street_cabinet|substation|hydrant|traffic|cameras?_|benches|parcel|cemeter|manhole|toilets|bins|bus_stops|graves|monument|heritage|transformers|towers|lights|signs|public_art")
CC=set("ad ae af ag al am ao ar at au az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cd cf cg ch ci cl cm cn co cr cu cv cy cz de dj dk dm do dz ec ee eg es et fi fj fr ga gb gd ge gg gh gi gl gm gn gp gr gt gu gy hk hn hr ht hu id ie il im in iq ir is it je jm jo jp ke kg kh kr kw ky kz la lb li lk lr ls lt lu lv ly ma mc md me mg mk ml mm mn mo mq mr mt mu mv mw mx my mz na nc ne ng ni nl no np nz om pa pe pf pg ph pk pl pt py qa re ro rs ru rw sa sc sd se sg si sk sl sn sr sv sy sz tg th tj tm tn tr tt tw tz ua ug uk uy uz va ve vi vn ye za zm zw".split())
def keep(n):
    b=n.split("/")[-1].replace(".geojson","")
    if SKIP.search(b): return False
    t=b.split("_"); suf=[]
    while len(t)>1 and len(t[-1])==2 and (t[-1] in CC or t[-1]=="us"): suf.append(t.pop())
    return not suf or "us" in suf
C=[x for x in L if keep(x[0]) and x[1]>30]; print(len(C),"files",round(sum(x[1] for x in C)/1e6),"MB",flush=True)
FOOD={"restaurant","fast_food","cafe","bar","pub","ice_cream","food_court","biergarten"}; SHOP={"bakery","coffee","pastry","deli","confectionery","ice_cream","tea"}
KEYS=["brand","brand:wikidata","name","branch","amenity","shop","cuisine","addr:full","addr:housenumber","addr:street","addr:street_address","addr:city","addr:state","addr:postcode","phone","website","opening_hours","opening_hours:drive_through","drive_through","takeaway","delivery","indoor_seating","outdoor_seating","internet_access","wheelchair","breakfast","reservation","end_date","ref"]
def rng(a,b):
    for k in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(U,headers={"User-Agent":"open-data-reader/1.0","Range":f"bytes={a}-{b-1}"}),timeout=90).read()
        except Exception:
            if k==4: raise
            time.sleep(1.5*(k+1))
def one(x):
    n,cs,us,m,ho=x; raw=rng(ho,ho+30+len(n)+400+cs)
    nl,xl=struct.unpack("<HH",raw[26:30]); d=raw[30+nl+xl:30+nl+xl+cs]
    if m==8: d=zlib.decompress(d,-15)
    try: feats=json.loads(d).get("features",[])
    except Exception:
        feats=[]
        for ln in d.decode("utf8","replace").splitlines():
            ln=ln.strip().rstrip(",")
            if ln.startswith('{"type": "Feature"') or ln.startswith('{"type":"Feature"'):
                try: feats.append(json.loads(ln))
                except Exception: pass
    out=[]; nus=0
    for f in feats:
        p=f.get("properties") or {}; g=f.get("geometry") or {}; c=g.get("coordinates") if g.get("type")=="Point" else None
        if not c or len(c)<2 or c[0] is None: continue
        lng,lat=c[0],c[1]
        if not(-180<=lng<=-64 and 17<=lat<=72): continue
        if p.get("addr:country") not in (None,"US","PR","USA"): continue
        nus+=1
        a=p.get("amenity"); s=p.get("shop")
        if a in FOOD or s in SHOP or (a=="charging_station" and "tesla" in n): out.append([n.split("/")[-1][:-8],lat,lng]+[None if p.get(k) is None else str(p.get(k)) for k in KEYS])
    return n,len(feats),nus,out
rows=[]; stat=[]; t0=time.time(); done=0
with ThreadPoolExecutor(14) as ex:
    fs={ex.submit(one,x):x for x in C}
    for fu in as_completed(fs):
        done+=1
        try: n,a,b,o=fu.result(); rows+=o; stat.append([n,a,b,len(o)])
        except Exception as e: print("ERR",fs[fu][0],repr(e)[:120],flush=True)
        if done%400==0: print(done,len(C),len(rows),f"{time.time()-t0:.0f}s",flush=True)
cols=["spider","lat","lng"]+KEYS; T=pa.table({c:[r[i] for r in rows] for i,c in enumerate(cols)}); pq.write_table(T,D+f"/atp_food{SFX}.parquet",compression="zstd"); json.dump(stat,open(D+f"/atp_stat{SFX}.json","w"))
oh=sum(1 for r in rows if r[3+KEYS.index("opening_hours")]); print("rows",len(rows),"with hours",oh,f"{time.time()-t0:.0f}s")
