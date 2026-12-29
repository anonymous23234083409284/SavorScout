"""Flat, tile-sorted arrays of the road network, for fast lookups around a point.

  python roads_index.py ROADS
"""
import sys,time,numpy as np,pyarrow.parquet as pq,json,os
R=sys.argv[1]; t0=time.time(); f=pq.ParquetFile(R+"/roads.parquet"); T=0.05
P=[];L=[];K=[];F=[];C=[]
from concurrent.futures import ThreadPoolExecutor
def one(i):
    t=f_local(i); g=t["g"].combine_chunks(); g=g.chunk(0) if hasattr(g,"chunk") else g; n=len(g)
    off=np.frombuffer(g.buffers()[1],dtype=np.int32)[g.offset:g.offset+n+1].astype(np.int64); buf=np.frombuffer(g.buffers()[2],dtype=np.uint8)
    ln=np.diff(off); npt=(ln-9)//16; ok=(ln>=41)&(buf[off[:-1]+1]==2)
    s=off[:-1][ok]; npt=npt[ok]; m=int(npt.sum()); start=np.repeat(s+9,npt); idx=np.arange(m)-np.repeat(np.cumsum(npt)-npt,npt); b=start+idx*16
    raw=buf[(b[:,None]+np.arange(16)[None,:])].reshape(-1).tobytes(); xy=np.frombuffer(raw,dtype="<f8").reshape(-1,2); q=np.rint(xy*1e7).astype(np.int32)
    fl=np.zeros(n,np.uint8)
    for bit,c in enumerate(["nofoot","nocar","link","side","drv"]): fl|=(t[c].combine_chunks().to_numpy(zero_copy_only=False).astype(np.uint8)<<bit)
    o=t["one"].combine_chunks().to_numpy(zero_copy_only=False); fl|=((o==1).astype(np.uint8)<<5)|((o==-1).astype(np.uint8)<<6)
    first=np.cumsum(npt)-npt; mid=first+npt//2; c=(np.floor(q[mid,1]/1e7/T).astype(np.int64)*100000+np.floor(q[mid,0]/1e7/T).astype(np.int64))
    return q,npt.astype(np.int32),t["k"].combine_chunks().to_numpy(zero_copy_only=False)[ok].astype(np.int8),fl[ok],c
import threading; loc=threading.local()
def f_local(i):
    if not hasattr(loc,"f"): loc.f=pq.ParquetFile(R+"/roads.parquet")
    return loc.f.read_row_group(i)
with ThreadPoolExecutor(6) as ex:
    for q,n,k,fl,c in ex.map(one,range(f.num_row_groups)): P.append(q);L.append(n);K.append(k);F.append(fl);C.append(c)
print("read",f"{time.time()-t0:.0f}s",flush=True)
P=np.concatenate(P);L=np.concatenate(L);K=np.concatenate(K);F=np.concatenate(F);C=np.concatenate(C); print("segments",len(L),"points",len(P),f"{time.time()-t0:.0f}s",flush=True)
o=np.argsort(C,kind="stable"); st=np.cumsum(L.astype(np.int64))-L; L2=L[o]; off=np.r_[0,np.cumsum(L2.astype(np.int64))]
out=np.lib.format.open_memmap(R+"/pts.npy",mode="w+",dtype=np.int32,shape=P.shape); B=2_000_000
for a in range(0,len(o),B):
    oo=o[a:a+B]; l=L[oo].astype(np.int64); ix=np.repeat(st[oo],l)+np.arange(l.sum())-np.repeat(np.cumsum(l)-l,l); out[off[a]:off[a]+len(ix)]=P[ix]
out.flush(); np.save(R+"/off.npy",off); np.save(R+"/k.npy",K[o]); np.save(R+"/fl.npy",F[o]); C2=C[o]; u,s=np.unique(C2,return_index=True); np.save(R+"/tiles.npy",np.c_[u,s,np.r_[s[1:],len(C2)]]); print("tiles",len(u),f"{time.time()-t0:.0f}s")
