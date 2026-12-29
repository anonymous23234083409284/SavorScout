"""Where each part of the road map is, so roads_pull.py reads only the parts near our pages.

  python roads_list.py CHECK      writes CHECK/seg_groups.json
"""
import pyarrow.fs as fs,pyarrow.parquet as pq,time,sys,json,os
from concurrent.futures import ThreadPoolExecutor
t0=time.time(); s3=fs.S3FileSystem(anonymous=True,region="us-west-2"); b=f"overturemaps-us-west-2/release/{os.environ.get('OVERTURE_RELEASE','2026-12-16.0')}/theme=transportation/type=segment/"
F=[f for f in s3.get_file_info(fs.FileSelector(b)) if f.path.endswith(".parquet")]; print("files",len(F),round(sum(f.size for f in F)/1e9,1),"GB")
def foot(x):
    m=pq.ParquetFile(s3.open_input_file(x.path)).metadata; out=[]
    ci={m.schema.column(i).path:i for i in range(m.num_columns)}
    for r in range(m.num_row_groups):
        g=m.row_group(r); st=lambda p: g.column(ci[p]).statistics
        out.append([x.path,r,g.num_rows,st("bbox.xmin").min,st("bbox.xmax").max,st("bbox.ymin").min,st("bbox.ymax").max,{k:g.column(i).total_compressed_size for k,i in ci.items()}])
    return out
with ThreadPoolExecutor(24) as ex: G=[g for o in ex.map(foot,F) for g in o]
print("row groups",len(G),f"{time.time()-t0:.0f}s"); json.dump(G,open(sys.argv[1]+"/seg_groups.json","w"))
