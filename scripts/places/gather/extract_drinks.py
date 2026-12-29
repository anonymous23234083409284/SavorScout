"""Overture places, a monthly release: US juice bars, tea shops, bars and breweries, with the same fields as food.parquet.

  python extract_drinks.py DATA      (OVERTURE_RELEASE names the release)
"""
import sys, time, os
from concurrent.futures import ThreadPoolExecutor, as_completed
import pyarrow as pa, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc
REL=os.environ.get("OVERTURE_RELEASE", "2026-12-16.0"); OUT=sys.argv[1]
s3=fs.S3FileSystem(anonymous=True,region="us-west-2",request_timeout=60,connect_timeout=20)
base=f"overturemaps-us-west-2/release/{REL}/theme=places/type=place/"
files=[f.path for f in s3.get_file_info(fs.FileSelector(base)) if f.path.endswith(".parquet")]
BOX=(-180,-64,17,72); t0=time.time()
def meta(p):
    f=pq.ParquetFile(p,filesystem=s3,pre_buffer=True); m=f.metadata; ix={m.schema.column(i).path:i for i in range(m.num_columns)}; out=[]
    for g in range(m.num_row_groups):
        rg=m.row_group(g); s={k:rg.column(ix[f"bbox.{k}"]).statistics for k in("xmin","xmax","ymin","ymax")}
        if s["xmin"].min<=BOX[1] and s["xmax"].max>=BOX[0] and s["ymin"].min<=BOX[3] and s["ymax"].max>=BOX[2]: out.append(g)
    return p,out
with ThreadPoolExecutor(16) as ex: metas=list(ex.map(meta,files))
jobs=[(p,g) for p,gs in metas for g in gs]; print(len(jobs),"row groups",f"{time.time()-t0:.0f}s",flush=True)
COLS=["id","names","basic_category","taxonomy","operating_status","confidence","bbox","brand","addresses","websites","phones","socials","sources"]
def work(j):
    p,g=j
    for k in range(4):
        try:
            f=pq.ParquetFile(p,filesystem=s3,pre_buffer=True)
            t=f.read_row_group(g,columns=["basic_category","bbox"]); break
        except Exception:
            if k==3: raise
            time.sleep(1+k)
    x=pc.struct_field(t["bbox"],"xmin"); y=pc.struct_field(t["bbox"],"ymin")
    m=pc.and_(pc.fill_null(pc.is_in(t["basic_category"],value_set=pa.array(["smoothie_juice_bar","non_alcoholic_beverage_venue","bar","brewery"])),False),pc.and_(pc.and_(pc.greater_equal(x,BOX[0]),pc.less_equal(x,BOX[1])),pc.and_(pc.greater_equal(y,BOX[2]),pc.less_equal(y,BOX[3]))))
    if not pc.any(m).as_py(): return None
    for k in range(4):
        try: t=f.read_row_group(g,columns=COLS); break
        except Exception:
            if k==3: raise
            time.sleep(1+k); f=pq.ParquetFile(p,filesystem=s3,pre_buffer=True)
    f=t.filter(m)
    return pa.table({"id":f["id"],"name":pc.struct_field(f["names"],"primary"),"cat":f["basic_category"],"tax":pc.struct_field(f["taxonomy"],"primary"),
        "status":f["operating_status"],"conf":f["confidence"],"x":pc.struct_field(f["bbox"],"xmin"),"y":pc.struct_field(f["bbox"],"ymin"),
        "brand":pc.struct_field(pc.struct_field(f["brand"],"names"),"primary"),"addr":f["addresses"],"web":f["websites"],"phone":f["phones"],"social":f["socials"],"src":f["sources"]})
w=None; n=done=0
with ThreadPoolExecutor(20) as ex:
    for fu in as_completed([ex.submit(work,j) for j in jobs]):
        f=fu.result(); done+=1
        if f is not None and f.num_rows:
            f=f.combine_chunks()
            if w is None: w=pq.ParquetWriter(OUT+"/drinks.parquet",f.schema,compression="zstd")
            w.write_table(f.cast(w.schema)); n+=f.num_rows
        if done%50==0 or done==len(jobs): print(done,"/",len(jobs),"drinks",n,f"{time.time()-t0:.0f}s",flush=True)
w.close(); print("done",n,f"{time.time()-t0:.0f}s")
