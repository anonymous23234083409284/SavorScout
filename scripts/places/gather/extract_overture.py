"""Overture places, a monthly release: US food places with every field the site
needs, plus a slim table of all other US places (for venue points).

  python extract_overture.py DATA      (OVERTURE_RELEASE names the release)
"""
import sys, time, os
from concurrent.futures import ThreadPoolExecutor, as_completed
import pyarrow as pa, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc
REL=os.environ.get("OVERTURE_RELEASE", "2026-12-16.0"); OUT=sys.argv[1]
s3=fs.S3FileSystem(anonymous=True,region="us-west-2",request_timeout=60,connect_timeout=20)
base=f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/"
files=[f.path for f in s3.get_file_info(fs.FileSelector(base)) if f.path.endswith(".parquet")]
BOX=(-180,-64,17,72)
t0=time.time()
def meta(p):
    f=pq.ParquetFile(p,filesystem=s3,pre_buffer=True); m=f.metadata; names=[m.schema.column(i).path for i in range(m.num_columns)]
    ix={n:i for i,n in enumerate(names)}; out=[]
    for g in range(m.num_row_groups):
        rg=m.row_group(g); s={k:rg.column(ix[f"bbox.{k}"]).statistics for k in("xmin","xmax","ymin","ymax")}
        if s["xmin"].min<=BOX[1] and s["xmax"].max>=BOX[0] and s["ymin"].min<=BOX[3] and s["ymax"].max>=BOX[2]: out.append(g)
    return p,out,m.num_row_groups,names
with ThreadPoolExecutor(16) as ex: metas=list(ex.map(meta,files))
print("columns:",sorted({n.split('.')[0] for n in metas[0][3]}),flush=True)
jobs=[(p,g) for p,gs,_,_ in metas for g in gs]; print(len(jobs),"row groups of",sum(m[2] for m in metas),f"{time.time()-t0:.0f}s",flush=True)
FOOD=["restaurant","casual_eatery","fast_food_restaurant","cafe"]
COLS=["id","names","basic_category","taxonomy","operating_status","confidence","bbox","brand","addresses","websites","phones","socials","sources"]
def work(j):
    p,g=j
    for k in range(4):
        try:
            t=pq.ParquetFile(p,filesystem=s3,pre_buffer=True).read_row_group(g,columns=COLS); break
        except Exception as e:
            if k==3: raise
            time.sleep(1+k)
    x=pc.struct_field(t["bbox"],"xmin"); y=pc.struct_field(t["bbox"],"ymin")
    m=pc.and_(pc.and_(pc.greater_equal(x,BOX[0]),pc.less_equal(x,BOX[1])),pc.and_(pc.greater_equal(y,BOX[2]),pc.less_equal(y,BOX[3])))
    t=t.filter(m); 
    if t.num_rows==0: return None,None
    slim=pa.table({"name":pc.struct_field(t["names"],"primary"),"cat":t["basic_category"],"tax":pc.struct_field(t["taxonomy"],"primary"),
        "status":t["operating_status"],"conf":t["confidence"],"x":pc.struct_field(t["bbox"],"xmin"),"y":pc.struct_field(t["bbox"],"ymin")})
    food=pc.is_in(t["basic_category"],value_set=pa.array(FOOD)); slim=slim.filter(pc.invert(pc.fill_null(food,False)))
    f=t.filter(food)
    f=pa.table({"id":f["id"],"name":pc.struct_field(f["names"],"primary"),"cat":f["basic_category"],"tax":pc.struct_field(f["taxonomy"],"primary"),
        "status":f["operating_status"],"conf":f["confidence"],"x":pc.struct_field(f["bbox"],"xmin"),"y":pc.struct_field(f["bbox"],"ymin"),
        "brand":pc.struct_field(pc.struct_field(f["brand"],"names"),"primary"),"addr":f["addresses"],"web":f["websites"],"phone":f["phones"],"social":f["socials"],"src":f["sources"]})
    return f,slim
wf=ws=None; nf=ns=done=0
with ThreadPoolExecutor(20) as ex:
    futs=[ex.submit(work,j) for j in jobs]
    for fu in as_completed(futs):
        f,s=fu.result(); done+=1
        if f is not None and f.num_rows:
            f=f.combine_chunks()
            if wf is None: wf=pq.ParquetWriter(OUT+"/food.parquet",f.schema,compression="zstd")
            wf.write_table(f.cast(wf.schema)); nf+=f.num_rows
        if s is not None and s.num_rows:
            s=s.combine_chunks()
            if ws is None: ws=pq.ParquetWriter(OUT+"/other.parquet",s.schema,compression="zstd")
            ws.write_table(s.cast(ws.schema)); ns+=s.num_rows
        if done%20==0 or done==len(jobs): print(done,"/",len(jobs),"food",nf,"other",ns,f"{time.time()-t0:.0f}s",flush=True)
wf.close(); ws.close(); print("done",nf,ns,f"{time.time()-t0:.0f}s")
