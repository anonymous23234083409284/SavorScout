"""One table: each venue's point against Wikidata, the map's outlines and the map's own records of the full name.

  python compare.py WORK other.parquet outlines.parquet      (gather/extract_overture.py and outline_pull.py); writes WORK/join.json
"""
import json,os,sys,re,math,collections,unicodedata,time
import duckdb,shapely,numpy as np,pyarrow.parquet as pq
O,OTHER,OUTL=sys.argv[1:4]; WD,OUT=O+"/wd.json",O+"/join.json"; t0=time.time(); V=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data","near-points.json"),encoding="utf8")); W=json.load(open(WD,encoding="utf8"))["rows"]
nz=lambda s: re.sub(r"[^a-z0-9]","",unicodedata.normalize("NFKD",(s or "")).encode("ascii","ignore").decode().lower().replace("&","and"))
mi=lambda a,b: 69*math.hypot(a[0]-b[0],(a[1]-b[1])*math.cos(math.radians(a[0])))
def forms(n):
    n=n.strip(); b=re.sub(r"\s*\(.*?\)","",n).strip(); return {nz(x) for x in (n,b,re.sub(r"^The ","",b),re.sub(r",.*$","",b))}
wd=collections.defaultdict(dict)
for l,i,la,ln in W: wd[nz(l)][i]=(la,ln)
F=[set().union(*[forms(n) for n in [v["n"],*v.get("aka",[])]]) for v in V]
c=duckdb.connect(); c.execute("create table k(i int,k varchar,la double,ln double)"); c.executemany("insert into k values (?,?,?,?)",[(i,f,V[i]["lat"],V[i]["lng"]) for i in range(len(V)) for f in F[i] if len(f)>=6])
c.execute(r"create macro nz(s) as regexp_replace(lower(strip_accents(replace(coalesce(s,''),'&','and'))),'[^a-z0-9]','','g')")
c.execute(f"create table o as select nz(name) k,nz(regexp_replace(name,'^The |,.*$|\\s*\\(.*\\)','','g')) k2,name,cat,conf,x,y from read_parquet('{OTHER}') where name is not null and conf>=0.3")
M=collections.defaultdict(list)
for i,n,cat,cf,y,x in c.execute("select k.i,o.name,o.cat,o.conf,o.y,o.x from k join o on o.k=k.k where abs(o.y-k.la)<0.3 and abs(o.x-k.ln)<0.4 union select k.i,o.name,o.cat,o.conf,o.y,o.x from k join o on o.k2=k.k where abs(o.y-k.la)<0.3 and abs(o.x-k.ln)<0.4").fetchall(): M[i].append((n,cat,cf or 0.3,y,x))
t=pq.read_table(OUTL).to_pydict(); G=shapely.from_wkb(t["g"]); T=[nz(n) for n in t["name"]]; byname=collections.defaultdict(list)
for j,n in enumerate(T):
    if n: byname[n].append(j)
print("read",f"{time.time()-t0:.0f}s"); rows=[]
for i,v in enumerate(V):
    p=(v["lat"],v["lng"]); w={}
    for f in F[i]:
        for q,xy in wd.get(f,{}).items():
            d=mi(p,xy)
            if d<25: w[q]=(round(d,2),*xy)
    P=shapely.Point(p[1],p[0]); g=None
    for f in F[i]:
        for j in byname.get(f,[]):
            d=G[j].distance(P)*62
            if d<25 and (g is None or d<g[0]): cc=G[j].representative_point(); g=(round(d,2),t["cls"][j],t["name"][j],round(cc.y,5),round(cc.x,5))
    m=sorted(M.get(i,[]),key=lambda r:-r[2]); near=min((mi(p,(r[3],r[4])) for r in m),default=None)
    rows.append(dict(s=v["s"],k=v["k"],n=v["n"],c=v["c"],r=v["r"],p=p,wd=sorted(w.values()),wq=[q for q,_ in sorted(w.items(),key=lambda z:z[1])],ol=g,m=[(round(mi(p,(r[3],r[4])),2),r[0],r[1],round(r[2],2),round(r[3],5),round(r[4],5)) for r in m[:8]],near=None if near is None else round(near,2)))
json.dump(rows,open(OUT,"w",encoding="utf8"),ensure_ascii=False)
S=collections.Counter()
for r in rows: S["wikidata" if r["wd"] else "-","outline" if r["ol"] else "-","records" if r["m"] else "-"]+=1
print(S); h=[r["wd"][0][0] for r in rows if r["wd"]]; print("wikidata distance: under .1",sum(x<.1 for x in h),"under .25",sum(x<.25 for x in h),"under .5",sum(x<.5 for x in h),"over .5",sum(x>=.5 for x in h),"over 1",sum(x>=1 for x in h),"of",len(h))
