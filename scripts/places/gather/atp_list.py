"""AllThePlaces (CC0): what is in one run's zip, read from the directory at its end without fetching the 3 GB.

  python atp_list.py DATA RUN [suffix]      RUN is a folder name on alltheplaces-data.openaddresses.io/runs, such as
  2026-12-19-13-33-01. Writes DATA/atp_files<suffix>.json. Take two runs a couple of weeks apart: a store missing from one
  because its scraper failed is in the other, and one dropped from the newer list has closed.
"""
import sys,json,struct,urllib.request
D,RUN=sys.argv[1:3]; SFX=sys.argv[3] if len(sys.argv)>3 else ""; U=f"https://alltheplaces-data.openaddresses.io/runs/{RUN}/output.zip"
N=int(urllib.request.urlopen(urllib.request.Request(U,method="HEAD",headers={"User-Agent":"open-data-reader/1.0"}),timeout=30).headers["Content-Length"])
def rng(a,b): return urllib.request.urlopen(urllib.request.Request(U,headers={"User-Agent":"open-data-reader/1.0","Range":f"bytes={a}-{b-1}"}),timeout=30).read()
tail=rng(N-66000,N); i=tail.rfind(b"PK\x05\x06"); n,size,off=struct.unpack("<HII",tail[i+10:i+20]); print("entries",n,"cd size",size,"offset",off)
j=tail.rfind(b"PK\x06\x06")
if j>=0: n,_,size,off=struct.unpack("<QQQQ",tail[j+24:j+56]); print("zip64",n,size,off)
cd=rng(off,off+size); p=0; L=[]
while p<len(cd) and cd[p:p+4]==b"PK\x01\x02":
    m,=struct.unpack("<H",cd[p+10:p+12]); cs,us,nl,xl,cl=struct.unpack("<IIHHH",cd[p+20:p+34]); ho,=struct.unpack("<I",cd[p+42:p+46]); name=cd[p+46:p+46+nl].decode(); x=cd[p+46+nl:p+46+nl+xl]
    q=0
    while q+4<=len(x):
        t,l=struct.unpack("<HH",x[q:q+4]); v=x[q+4:q+4+l]; q+=4+l
        if t==1:
            k=0
            if us==0xffffffff: us,=struct.unpack("<Q",v[k:k+8]); k+=8
            if cs==0xffffffff: cs,=struct.unpack("<Q",v[k:k+8]); k+=8
            if ho==0xffffffff: ho,=struct.unpack("<Q",v[k:k+8]); k+=8
    L.append((name,cs,us,m,ho)); p+=46+nl+xl+cl
json.dump(L,open(D+f"/atp_files{SFX}.json","w")); print(len(L),"files",round(sum(x[1] for x in L)/1e9,2),"GB; methods",{x[3] for x in L}); print([(x[0],x[1]//1000000) for x in sorted(L,key=lambda x:-x[1])[:25]])
