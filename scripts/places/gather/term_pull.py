"""Airport terminal outlines (Overture base/infrastructure, OpenStreetMap data) near our airports.

  python term_pull.py CHECK      writes CHECK/terminals.json: [lat, lng, name, size]
"""
import json,os,sys,time,numpy as np,pyarrow as pa,pyarrow.compute as pc,pyarrow.parquet as pq,pyarrow.fs as fs
from concurrent.futures import ThreadPoolExecutor,as_completed
D=sys.argv[1]; V=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data","near-points.json"),encoding="utf8")); A=np.array([(v["lat"],v["lng"]) for v in V if v["k"]=="airport"]); t0=time.time()
s3=fs.S3FileSystem(anonymous=True,region="us-west-2",connect_timeout=15,request_timeout=60); b=f"overturemaps-us-west-2/release/{os.environ.get('OVERTURE_RELEASE','2026-12-16.0')}/theme=base/type=infrastructure/"
F=[f.path for f in s3.get_file_info(fs.FileSelector(b)) if f.path.endswith(".parquet")]
def foot(p):
    m=pq.ParquetFile(s3.open_input_file(p)).metadata; ci={m.schema.column(i).path:i for i in range(m.num_columns)}; o=[]
    for r in range(m.num_row_groups):
        g=m.row_group(r); st=lambda k:g.column(ci[k]).statistics
        x0,x1,y0,y1=st("bbox.xmin").min,st("bbox.xmax").max,st("bbox.ymin").min,st("bbox.ymax").max; c=st("class")
        if c and not (c.min<="terminal"<=c.max): continue
        if ((A[:,1]>=x0-.05)&(A[:,1]<=x1+.05)&(A[:,0]>=y0-.05)&(A[:,0]<=y1+.05)).any(): o.append((p,r))
    return o
with ThreadPoolExecutor(24) as ex: G=[g for o in ex.map(foot,F) for g in o]
print("files",len(F),"groups",len(G),f"{time.time()-t0:.0f}s",flush=True)
def one(g):
    for k in range(4):
        try:
            with s3.open_input_file(g[0]) as h: f=pq.ParquetFile(h,pre_buffer=True); t=f.read_row_group(g[1],columns=["class","names","bbox"]); break
        except Exception:
            if k==3: raise
            time.sleep(2)
    t=t.filter(pc.equal(t["class"],"terminal")); return [((q["bbox"]["ymin"]+q["bbox"]["ymax"])/2,(q["bbox"]["xmin"]+q["bbox"]["xmax"])/2,(q["names"] or {}).get("primary"),(q["bbox"]["xmax"]-q["bbox"]["xmin"])*(q["bbox"]["ymax"]-q["bbox"]["ymin"])*1e6) for q in t.to_pylist()]
out=[]
with ThreadPoolExecutor(28) as ex:
    for f in as_completed([ex.submit(one,g) for g in G]): out+=f.result()
out=[o for o in out if ((abs(A[:,0]-o[0])<.05)&(abs(A[:,1]-o[1])<.05)).any()]; json.dump(out,open(D+"/terminals.json","w")); print("terminals",len(out),f"{time.time()-t0:.0f}s"); print(out[:4])
