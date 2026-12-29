"""Turn the website checks into one line of evidence per listing: confirmed, gone, closed, hours, price, bookings.

  python web_read.py CHECK WEB [WEB ...]
"""
import json,sys,re,glob,collections,time,pickle
from multiprocessing import Pool
import hours as H
from directories import copied
def tier(p):
    p=str(p or "").strip()
    if not p: return 0
    n=[float(x) for x in re.findall(r"\d+(?:\.\d+)?",p.replace(",",""))]
    if n:
        a=sum(n[:2])/len(n[:2]); return 1 if a<=13 else 2 if a<=30 else 3 if a<=65 else 4
    k=p.count("$"); return min(4,max(0,round(k/max(1,len(re.findall(r"\$+",p)))))) if k else 0
def holiday(w):
    """This was read in Christmas week 2026 (Thursday the 24th, Friday the 25th): a Thursday or Friday that is shut or
    cut short while the days around it are not is this week's timetable, not the usual one."""
    if not w: return w
    w=list(w); wed,thu,fri,sat=w[2],w[3],w[4],w[5]; ref=wed or w[1] or w[0]
    end=lambda d: d[-1][1] if d else 0
    if ref and sat:
        if fri is not None and (fri==[] or end(fri)<min(end(ref),end(sat))-45 or fri[0][0]>max(ref[0][0],sat[0][0])+45): w[4]=None
        if thu is not None and (thu==[] or end(thu)<min(end(ref),end(sat))-45): w[3]=None
    return w
def both(a,b):
    """Two readings of one week: keep what they agree on."""
    if not a or not b: return a or b
    out=[]
    for i,(x,y) in enumerate(zip(a,b)):
        if x is None or y is None: out.append(x if y is None else y); continue
        if x==y: out.append(x); continue
        if not x or not y: out.append((x or y) if i in(3,4) else None); continue
        z=[(max(p[0],q[0]),min(p[1],q[1])) for p in x for q in y if min(p[1],q[1])-max(p[0],q[0])>=60]; sp=lambda d: sum(q[1]-q[0] for q in d)
        out.append(sorted(z) if z and sp(z)>=0.6*max(sp(x),sp(y)) else None)
    return out if sum(d is not None for d in out)>=3 else None
def digits(s): return re.sub(r"\D","",str(s or ""))[-10:]
def job(a):
    base,k=a; info={}; per=collections.Counter()
    for ln in open(f"{base}/t{k}.jsonl",encoding="utf8"):
        t=json.loads(ln)
        for u,L in t["u"]:
            for x in L: info[x[0]]=x; 
        per[t["h"]]=sum(len(L) for u,L in t["u"])
    out={}
    for ln in open(f"{base}/r{k}.jsonl",encoding="utf8"):
        r=json.loads(ln)
        if r.get("st")==200 and copied(r.get("fu") or r.get("u")): continue      # somebody else's page about the place
        ids=r.get("ids") or []; ids=[i if isinstance(i,str) else i[0] for i in ids]; e=r.get("e")
        if e is not None or r.get("st")!=200:
            tag="gone" if e=="gone" else "miss" if (r.get("st") in(404,410) or e in(404,410,"404","410")) else ""
            for i in ids:
                o=out.setdefault(i,{}); 
                if tag: o[tag]=1
            continue
        n=per[r["h"]]; lds=r.get("ld") or []; nodes=[(q,H.ld(q)) for q in lds]; uniq=[]
        for q,w in nodes:
            if w and w not in uniq: uniq.append(w)
        tw,tn=H.text((r.get("tx") or "")+"\n"+(r.get("tx2") or "")); tw=holiday(tw) if tn==1 else None
        ok={x[0]:x for x in (r.get("ok") or [])}; low=((r.get("tx") or "")+" "+(r.get("tx2") or "")).lower()
        for i in ids:
            o=out.setdefault(i,{}); o["up"]=1; q=ok.get(i); inf=info.get(i)
            conf=bool(q and (q[1] or q[2])); mine=None
            if inf:
                for nd,w in nodes:
                    ad=nd.get("address"); ad=ad[0] if isinstance(ad,list) and ad else ad; sa=(ad.get("streetAddress") if isinstance(ad,dict) else ad) or ""; sa=" ".join(map(str,sa)) if isinstance(sa,list) else str(sa)
                    m=(inf[3] and re.match(rf"\s*{re.escape(inf[3])}\b",sa)) or (len(inf[2])==10 and digits(nd.get("telephone"))==inf[2])
                    if m:
                        conf=True
                        if w and mine is None: mine=(w,nd)
                        elif mine is None: mine=(None,nd)
            if conf: o["ok"]=1
            if n==1 or len(ids)==1:
                if r.get("closed") and n==1: o["closed"]=r["closed"][:160]
                if r.get("parked") or r.get("spam"): o["parked"]=1
            lw=mine[0] if mine and mine[0] else (uniq[0] if len(uniq)==1 and (n==1 or (len(ids)==1 and conf)) else None)
            tx=tw if (n==1 or (len(ids)==1 and conf)) else None
            w=both(holiday(lw),tx)
            if w and (conf or n==1): 
                p=o.get("w"); o["w"]=both(p,w) if p else w
            nd=mine[1] if mine else (lds[0] if len(lds)==1 else None)
            if nd:
                t=tier(nd.get("priceRange")); 
                if t: o["price"]=t
                if str(nd.get("acceptsReservations")).lower() in("true","yes") or str(nd.get("acceptsReservations")).startswith("http"): o["book"]=1
            if n==1 and re.search(r"reserve (?:a|your|now)|make a reservation|book a table|reservations? (?:recommended|accepted|required|encouraged)|opentable|resy",low): o["book"]=1
            if n==1 and re.search(r"walk[- ]?ins? (?:are )?(?:always )?welcome",low): o["walkin"]=1
    return out
if __name__=="__main__":
    D=sys.argv[1]; t=time.time(); A={}
    J=[(b,k) for b in sys.argv[2:] for k in range(8)]
    with Pool(8) as p:
        for o in p.imap_unordered(job,J): A.update(o)
    C=collections.Counter()
    for o in A.values():
        for k in o: C[k]+=1
    pickle.dump(A,open(D+"/web_evidence.pkl","wb")); print("listings",len(A),dict(C),f"{time.time()-t:.0f}s")
    import random; random.seed(1)
    for i in (lambda z: random.sample(z,min(14,len(z))))([i for i,o in A.items() if o.get("closed")]): print(A[i]["closed"][:150].replace("\n"," "))
