"""Join every line of evidence into one table of places we are willing to list.

  python verify.py CHECK      writes CHECK/verified.parquet
"""
import duckdb,sys,time,pickle,re,json,collections
import pyarrow as pa,pyarrow.parquet as pq
import hours as H
from web_read import holiday,both
from stores import gone
D=sys.argv[1]; t0=time.time(); c=duckdb.connect(D+"/work.duckdb",read_only=True); say=lambda *a: print(*a,f"[{time.time()-t0:.0f}s]",flush=True)
W=pickle.load(open(D+"/web_evidence.pkl","rb"))
AK=["opening_hours","drive_through","outdoor_seating","internet_access","delivery","brand","name","spider"]
sel=",".join(f'"{k}"' for k in AK)
A1={r[0]:r[1:] for r in c.execute(f"select ma.id,{sel} from ma join a using(aid)").fetchall()}; A2={r[0]:r[1:] for r in c.execute(f"select ma2.id,{sel},aid from ma2 join a2 using(aid)").fetchall()}
lost,_=gone(c); say("stores a chain has taken off its list since early December",len(lost))
say("chain matches",len(A1),len(A2))
G={r[0]:r[1:] for r in c.execute("select id,src,gstatus,date,seats from mg").fetchall()}
rows=c.execute(f"""select f.id,f.name,f.cat,f.tax,f.status,f.conf,f.lng,f.lat,f.brand,f.st,f.city,f.reg,f.zip,f.web,f.phone,f.ds,f.dmin from f""").fetchall(); say("listings",len(rows))
CLOSE=re.compile(r"(?i)permanently closed|closed permanently|closed (?:our|its|their) doors|closed for good|no longer (?:open|in business|operating)|out of business|last day of (?:service|business|operation)|(?:is|are) now closed")
C=collections.Counter(); out=[]; why=collections.Counter(); chi=collections.Counter()
for i,name,cat,tax,st,conf,x,y,brand,street,city,reg,zp,web,phone,ds,dmin in rows:
    if st in("permanently_closed","temporarily_closed"): continue
    g=G.get(i); w=W.get(i) or {}; a=A1.get(i); b=A2.get(i)
    if b and not a and b[8] in lost: b=None      # the brand dropped this store from its list since early December
    chain=a or b; gov=bool(g and g[1]=="active" and ((g[2] or "")>="2025-07" or g[0] in("nyc","boston"))); gx=bool(g and g[1] not in("active","unknown"))
    site=bool(w.get("ok")); meta=bool(ds and "meta" in ds and st=="open" and conf>=0.97 and (web or phone))
    shut=bool(w.get("closed") and CLOSE.search(w["closed"]) and not w.get("w"))
    if reg=="IL" and g and city and city.lower()=="chicago" and meta: chi["closed" if gx else "active" if gov else "other"]+=1
    if not(gov or chain or site or (meta and conf>=0.985)): why["no evidence"]+=1; continue
    if gx and not (site and w.get("w")) and not chain: why["inspection file says closed"]+=1; continue
    if shut: why["own site says closed"]+=1; continue
    if (w.get("gone") or w.get("parked")) and not site and not chain and not (gov and (g[2] or "")>="2026-04"): why["website gone or parked"]+=1; continue
    if w.get("miss") and not site and not chain and not gov: why["website page missing"]+=1; continue
    hrs=None; h0=False
    if b and b[0]: hrs=H.osm(b[0])
    if hrs is None and a and a[0]: hrs=holiday(H.osm(a[0]))
    if w.get("w"): hrs=w["w"] if hrs is None else hrs
    fl=0; ch=chain or (None,)*8
    if ch[1] in("yes","only"): fl|=1
    if ch[2]=="yes": fl|=2
    if ch[3] in("wlan","yes"): fl|=4
    if w.get("book"): fl|=8
    if ch[4]=="yes": fl|=16
    if w.get("walkin"): fl|=32
    ver=(1 if gov else 0)|(2 if chain else 0)|(4 if site else 0)|(8 if meta else 0)
    seats=int(g[3]) if gov and g[3] and 0<int(g[3])<1500 else 0
    C[ver]+=1
    out.append((i,name,cat,tax,"open",max(conf,0.9),x,y,brand or (ch[5] if chain else None),street,city,reg,zp,web,phone,ver,(g[2] or "")[:7] if gov and (g[2] or "")>"2000" else "",H.enc(hrs),w.get("price",0),fl,seats,dmin,bool(chain)))
say("kept",len(out),"of",len(rows)); print("dropped:",dict(why)); print("evidence:",{("insp+" if k&1 else "")+("chain+" if k&2 else "")+("site+" if k&4 else "")+("map" if k&8 else ""):v for k,v in C.most_common()}); print("Chicago, map evidence against the city's file:",dict(chi))
n=["id","name","cat","tax","status","conf","x","y","brand","street","city","reg","zip","web","phone","ver","vdate","hours","price","flags","seats","dmin","onlist"]
pq.write_table(pa.table({k:[r[j] for r in out] for j,k in enumerate(n)}),D+"/verified.parquet",compression="zstd")
near=[r for r in out if r[21]<=1.5]; k=max(1,len(near)); print("within 1.5 mi",len(near),"with hours",round(sum(bool(r[17]) for r in near)/k,3),"price",round(sum(r[18]>0 for r in near)/k,3),"book",sum(1 for r in near if r[19]&8),"drive-thru",sum(1 for r in near if r[19]&1),"seats",sum(1 for r in near if r[20]))
