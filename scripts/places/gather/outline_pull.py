"""Outlines of campuses, hospitals, stadiums, parks and airports near our pages (Overture base/land_use, OpenStreetMap data, ODbL).

  python outline_pull.py CHECK      reads CHECK/centres.json, writes CHECK/outlines.parquet
"""
import json,os,sys,time,numpy as np,pyarrow as pa,pyarrow.compute as pc,pyarrow.parquet as pq,pyarrow.fs as fs
from concurrent.futures import ThreadPoolExecutor,as_completed
D=sys.argv[1]; t0=time.time(); s3=fs.S3FileSystem(anonymous=True,region="us-west-2",connect_timeout=15,request_timeout=60)
P=np.array([(c[1],c[2]) for c in json.load(open(D+"/centres.json"))]); d=0.03
cells=set()
for la,ln in P:
    for a in range(-1,2):
        for b in range(-1,2): cells.add(int(np.floor(la/d)+a)*100000+int(np.floor(ln/d)+b))
S=np.array(sorted(cells),dtype=np.int64)
b=f"overturemaps-us-west-2/release/{os.environ.get('OVERTURE_RELEASE','2026-12-16.0')}/theme=base/type=land_use/"; F=[f.path for f in s3.get_file_info(fs.FileSelector(b)) if f.path.endswith(".parquet")]
def foot(p):
    m=pq.ParquetFile(s3.open_input_file(p)).metadata; ci={m.schema.column(i).path:i for i in range(m.num_columns)}; o=[]
    for r in range(m.num_row_groups):
        g=m.row_group(r); st=lambda k: g.column(ci[k]).statistics
        x0,x1,y0,y1=st("bbox.xmin").min,st("bbox.xmax").max,st("bbox.ymin").min,st("bbox.ymax").max
        if x0<-64 and x1>-180 and y0<72 and y1>17: o.append((p,r,x0,x1,y0,y1))
    return o
with ThreadPoolExecutor(24) as ex: G=[g for o in ex.map(foot,F) for g in o]
hit=[g for g in G if ((P[:,1]>=g[2]-.03)&(P[:,1]<=g[3]+.03)&(P[:,0]>=g[4]-.03)&(P[:,0]<=g[5]+.03)).any()]; print("files",len(F),"groups",len(G),"hit",len(hit),f"{time.time()-t0:.0f}s",flush=True)
WANT={"university","college","hospital","stadium","theme_park","zoo","airport","aerodrome","international_airport","regional_airport","municipal_airport","sports_centre","recreation_ground","track","racetrack","marina","military","school","clinic","attraction","water_park","resort","fairground","aquarium","museum","retail","commercial"}
def one(g):
    for k in range(4):
        try:
            with s3.open_input_file(g[0]) as h: t=pq.ParquetFile(h,pre_buffer=True).read_row_group(g[1],columns=["id","subtype","class","names","bbox","geometry"]); break
        except Exception:
            if k==3: raise
            time.sleep(2)
    t=t.filter(pc.is_in(t["class"],value_set=pa.array(sorted(WANT-{"retail","commercial","school","recreation_ground","track"}))))
    if not t.num_rows: return []
    bx=t["bbox"].to_pylist(); cx=np.array([(q["xmin"]+q["xmax"])/2 for q in bx]); cy=np.array([(q["ymin"]+q["ymax"])/2 for q in bx]); c=np.floor(cy/d).astype(np.int64)*100000+np.floor(cx/d).astype(np.int64); i=np.searchsorted(S,c); i[i==len(S)]=0; ok=np.flatnonzero(S[i]==c)
    t=t.take(pa.array(ok)); return [(r["id"],r["class"],(r["names"] or {}).get("primary"),r["geometry"]) for r in t.select(["id","class","names","geometry"]).to_pylist()]
out=[]; n=0
with ThreadPoolExecutor(28) as ex:
    for f in as_completed([ex.submit(one,g) for g in hit]):
        n+=1; out+=f.result()
        if n%200==0: print(n,len(out),f"{time.time()-t0:.0f}s",flush=True)
seen={}; [seen.setdefault(o[0],o) for o in out]; out=list(seen.values())
pq.write_table(pa.table({"id":[o[0] for o in out],"cls":[o[1] for o in out],"name":[o[2] for o in out],"g":pa.array([o[3] for o in out],pa.binary())}),D+"/outlines.parquet",compression="zstd")
import collections; print("DONE",len(out),collections.Counter(o[1] for o in out).most_common(20),f"{time.time()-t0:.0f}s",flush=True)
