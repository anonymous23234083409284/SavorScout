"""Pull the road and path network around every page centre from Overture (OpenStreetMap data, ODbL).

  python roads_pull.py CHECK ROADS [AROUND_RAW]      after roads_list.py; writes ROADS/roads.parquet, then run roads_index.py ROADS

Every road a car can use within 3.4 miles, and every path and sidewalk within 1.35. A page with little close by lists places
up to 12 miles off: with AROUND_RAW, which fetch-nearby-places.py wrote on the last run, the roads go as far as each list does.
"""
import json,sys,time,os,threading,numpy as np,pyarrow as pa,pyarrow.compute as pc,pyarrow.parquet as pq,pyarrow.fs as fs
from concurrent.futures import ThreadPoolExecutor,as_completed
D,O=sys.argv[1],sys.argv[2]; t0=time.time()
P=[(c[1],c[2],3.4) for c in json.load(open(D+"/centres.json"))]; os.makedirs(O,exist_ok=True)
if len(sys.argv)>3:
    import pickle
    for v in pickle.load(open(sys.argv[3],"rb"))["pages"].values():
        far=max((m for _,m in v["c"]),default=0)
        if far>3.41: P.append((v["lat"],v["lng"],min(far+0.6,12.6)))
P=np.array(P); G=json.load(open(D+"/seg_groups.json")); CELL=0.01
def cells(R=None):
    s=set()
    for la,ln,far in P:
        d=(R or far)/69.0; e=d/np.cos(np.radians(la)); ys=np.arange(int(np.floor((la-d)/CELL)),int(np.floor((la+d)/CELL))+1); xs=np.arange(int(np.floor((ln-e)/CELL)),int(np.floor((ln+e)/CELL))+1)
        for y in ys:
            for x in xs: s.add(int(y)*100000+int(x))
    return np.array(sorted(s),dtype=np.int64)
A,B=cells(1.35),cells(); print("cells",len(A),len(B),flush=True)
b=np.array([g[3:7] for g in G],float); hit=np.zeros(len(G),bool)
for la,ln,far in P:
    d=far/69; e=d/np.cos(np.radians(la)); hit|=(b[:,0]<=ln+e)&(b[:,1]>=ln-e)&(b[:,2]<=la+d)&(b[:,3]>=la-d)
W=[G[i] for i in np.flatnonzero(hit)]; print("row groups",len(W),flush=True)
CL={k:i+1 for i,k in enumerate("motorway trunk primary secondary tertiary residential unclassified living_street service pedestrian footway steps path cycleway bridleway track".split())}
s3=fs.S3FileSystem(anonymous=True,region="us-west-2",connect_timeout=15,request_timeout=60); cols=["subtype","class","subclass","geometry","bbox","access_restrictions"]
def isin(c,S): i=np.searchsorted(S,c); i[i==len(S)]=0; return S[i]==c
def one(g):
    for a in range(5):
        try:
            with s3.open_input_file(g[0]) as h: t=pq.ParquetFile(h,pre_buffer=True).read_row_group(g[1],columns=cols); break
        except Exception as e:
            if a==4: raise
            time.sleep(2*(a+1))
    t=t.filter(pc.equal(t["subtype"],"road")); 
    if not t.num_rows: return None
    x=t["bbox"].combine_chunks(); x=x if isinstance(x,pa.StructArray) else x.chunk(0); f=lambda n: x.field(n).to_numpy(zero_copy_only=False).astype(float)
    cx=np.floor((f("xmin")+f("xmax"))/2/CELL).astype(np.int64); cy=np.floor((f("ymin")+f("ymax"))/2/CELL).astype(np.int64); c=cy*100000+cx
    k=np.array([CL.get(v,0) for v in t["class"].to_pylist()],dtype=np.int8); near=isin(c,A); far=isin(c,B)
    keep=(k>0)&(near|(far&(k<=8)))
    if not keep.any(): return None
    m=pa.array(keep); t=t.filter(m); k=k[keep]; near=near[keep]; n=t.num_rows; one_=np.zeros(n,np.int8); nf=np.zeros(n,bool); nc=np.zeros(n,bool)
    ar=t["access_restrictions"]; ix=np.flatnonzero(~ar.combine_chunks().is_null().to_numpy(zero_copy_only=False) if isinstance(ar,pa.ChunkedArray) else ~ar.is_null().to_numpy(zero_copy_only=False))
    if len(ix):
        for i,v in zip(ix,ar.take(pa.array(ix)).to_pylist()):
            for r in v or []:
                w=r.get("when") or {}; md=w.get("mode") or []; den=r.get("access_type")=="denied"
                if r.get("between") and (r["between"][1]-r["between"][0])<0.5: continue
                if den and w.get("heading")=="backward" and (not md or "vehicle" in md or "motor_vehicle" in md or "car" in md): one_[i]=1
                elif den and w.get("heading")=="forward" and (not md or "vehicle" in md or "motor_vehicle" in md or "car" in md): one_[i]=-1
                elif den and not w.get("heading") and not w.get("during") and not w.get("using") and not w.get("vehicle"):
                    if "foot" in md: nf[i]=True
                    if "motor_vehicle" in md or "vehicle" in md or "car" in md: nc[i]=True
                    if not md and not w.get("recognized"): nf[i]=nc[i]=True
    sub=t["subclass"].to_pylist(); link=np.array([v=="link" for v in sub]); sw=np.array([v in("sidewalk","crosswalk") for v in sub]); drv=np.array([v in("driveway","parking_aisle") for v in sub])
    return pa.table({"k":pa.array(k),"g":t["geometry"].combine_chunks() if isinstance(t["geometry"],pa.ChunkedArray) else t["geometry"],"one":pa.array(one_),"nofoot":pa.array(nf),"nocar":pa.array(nc),"link":pa.array(link),"side":pa.array(sw),"drv":pa.array(drv),"near":pa.array(near)})
sch=pa.schema([("k",pa.int8()),("g",pa.binary()),("one",pa.int8()),("nofoot",pa.bool_()),("nocar",pa.bool_()),("link",pa.bool_()),("side",pa.bool_()),("drv",pa.bool_()),("near",pa.bool_())])
wr=pq.ParquetWriter(O+"/roads.parquet",sch,compression="zstd"); done=rows=0; bad=[]
with ThreadPoolExecutor(28) as ex:
    fs_={ex.submit(one,g):g for g in W}
    for f in as_completed(fs_):
        done+=1
        try: t=f.result()
        except Exception as e: bad.append((fs_[f][0][-40:],fs_[f][1],repr(e)[:80])); continue
        finally: fs_[f]=fs_[f]
        if t is not None: wr.write_table(t.cast(sch)); rows+=t.num_rows
        if done%150==0: print(done,"of",len(W),"rows",rows,"bad",len(bad),f"{time.time()-t0:.0f}s",flush=True)
wr.close(); print("DONE",done,"rows",rows,"bad",bad[:5],len(bad),f"{time.time()-t0:.0f}s",flush=True)
