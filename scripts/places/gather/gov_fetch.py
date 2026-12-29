"""Government food-inspection and licence files: who is on the books, last
inspected when, and who is marked out of business. Names, addresses, dates and
results only (no owners' names or mailing addresses are kept).

  python gov_fetch.py DATA
"""
import sys,json,time,csv,io,urllib.request,urllib.parse
from concurrent.futures import ThreadPoolExecutor
import pyarrow as pa,pyarrow.parquet as pq
D=sys.argv[1]
def get(u,t=120):
    for k in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"open-data-reader/1.0"}),timeout=t).read()
        except Exception:
            if k==4: raise
            time.sleep(2*(k+1))
def soc(dom,ds,sel,where=None,group=None,page=50000):
    out=[]; off=0
    while True:
        q={"$select":sel,"$limit":page,"$offset":off,"$order":group.split(",")[0] if group else ":id"}
        if where: q["$where"]=where
        if group: q["$group"]=group
        r=json.loads(get(f"https://{dom}/resource/{ds}.json?"+urllib.parse.urlencode(q))); out+=r
        if len(r)<page: return out
        off+=page
def f(x):
    try: return float(x)
    except Exception: return None
def pt(o,k):
    g=o.get(k) or {}
    if "coordinates" in g: return g["coordinates"][1],g["coordinates"][0]
    return f(g.get("latitude")),f(g.get("longitude"))
def nyc():
    r=soc("data.cityofnewyork.us","43nn-pn8j","camis,dba,building,street,zipcode,boro,latitude,longitude,max(inspection_date) as d,max(cuisine_description) as c",group="camis,dba,building,street,zipcode,boro,latitude,longitude")
    act={x["camis"]:x for x in soc("data.cityofnewyork.us","43nn-pn8j","camis,inspection_date,action","action like '%losed%'")}
    return [["nyc",x["camis"],x.get("dba"),f"{x.get('building','')} {x.get('street','')}".strip(),x.get("boro"),"NY",x.get("zipcode"),f(x.get("latitude")),f(x.get("longitude")),x["d"][:10],"active",None,x.get("c")] for x in r]
def chi():
    r=soc("data.cityofchicago.org","4ijn-s7e5","license_,dba_name,aka_name,address,zip,latitude,longitude,facility_type,inspection_date,results","inspection_date > '2019-01-01T00:00:00'")
    last={}
    for x in r:
        k=x.get("license_") or x.get("dba_name","")+x.get("address","")
        if k in("0",None): k=x.get("dba_name","")+x.get("address","")
        if k not in last or x["inspection_date"]>last[k]["inspection_date"]: last[k]=x
    return [["chicago",k,x.get("aka_name") or x.get("dba_name"),x.get("address"),"Chicago","IL",x.get("zip"),f(x.get("latitude")),f(x.get("longitude")),x["inspection_date"][:10],"closed" if x["results"]=="Out of Business" else "active" if x["results"] in("Pass","Pass w/ Conditions","Fail") else "unknown",None,x.get("facility_type")] for k,x in last.items()]
def nys():
    r=soc("health.data.ny.gov","cnih-y5dw","facility,facility_address,city,zip_code,county,date,description,location1,nys_health_operation_id")
    return [["nys",x.get("nys_health_operation_id"),x.get("facility"),x.get("facility_address"),x.get("city"),"NY",x.get("zip_code"),*pt(x,"location1"),(x.get("date") or "")[:10],"active",None,x.get("description")] for x in r]
def king():
    r=soc("data.kingcounty.gov","r878-4sxa","business_id,name,address,city,zip_code,max(inspection_date) as d,max(inspection_closed_business) as cl,max(seating_range) as s,max(classification) as c",group="business_id,name,address,city,zip_code")
    return [["king",x["business_id"],x.get("name"),x.get("address"),x.get("city"),"WA",x.get("zip_code"),None,None,(x.get("d") or "")[:10],"active",x.get("s"),x.get("c")] for x in r]
def austin():
    r=soc("datahub.austintexas.gov","ecmv-9xxi","facility_id,restaurant_name,address,zip_code,lat,lng,max(inspection_date) as d",group="facility_id,restaurant_name,address,zip_code,lat,lng")
    return [["austin",x["facility_id"],x.get("restaurant_name"),x.get("address"),"Austin","TX",x.get("zip_code"),f(x.get("lat")),f(x.get("lng")),(x.get("d") or "")[:10],"active",None,None] for x in r]
def mont():
    r=soc("data.montgomerycountymd.gov","dkrp-gr48","registration_number,business_name,address,city,zip,business_subtype,inspection_start_date,status,location"); last={}
    for x in r:
        k=x.get("registration_number")
        if k not in last or (x.get("inspection_start_date") or "")>(last[k].get("inspection_start_date") or ""): last[k]=x
    return [["montgomery",k,x.get("business_name"),x.get("address"),x.get("city"),"MD",x.get("zip"),*pt(x,"location"),(x.get("inspection_start_date") or "")[:10],"active",None,x.get("business_subtype")] for k,x in last.items()]
def pg():
    r=soc("data.princegeorgescountymd.gov","umjn-t2iz","establishment_id,name,address_line_1,city,zip,category,inspection_date,inspection_results,geocoded_column_1"); last={}
    for x in r:
        k=x.get("establishment_id")
        if k not in last or (x.get("inspection_date") or "")>(last[k].get("inspection_date") or ""): last[k]=x
    return [["pg",k,x.get("name"),x.get("address_line_1"),x.get("city"),"MD",x.get("zip"),*pt(x,"geocoded_column_1"),(x.get("inspection_date") or "")[:10],"active",None,x.get("category")] for k,x in last.items()]
def dela():
    r=soc("data.delaware.gov","384s-wygj","restname,restaddress,restcity,restzip,max(insp_date) as d",group="restname,restaddress,restcity,restzip")
    return [["delaware",None,x.get("restname"),x.get("restaddress"),x.get("restcity"),"DE",x.get("restzip"),None,None,(x.get("d") or "")[:10],"active",None,None] for x in r]
def boston():
    r=list(csv.DictReader(io.StringIO(get("https://data.boston.gov/datastore/dump/f1e13724-284d-478c-b8bc-ef042aa5b70b?format=csv").decode("utf8"))))
    return [["boston",x.get("_id"),x.get("dbaname") or x.get("businessname"),x.get("address"),x.get("city"),"MA",x.get("zip"),f(x.get("latitude")),f(x.get("longitude")),"2026-12-26","active" if x.get("licstatus")=="Active" else "unknown",None,x.get("descript")] for x in r]
def florida():
    out=[]
    for i in range(1,8):
        try: t=get(f"https://www2.myfloridalicense.com/sto/file_download/extracts/hrfood{i}.csv").decode("latin1")
        except Exception as e: print("fl",i,repr(e)[:80]); continue
        for x in csv.DictReader(io.StringIO(t)):
            d=x.get("Last Inspection Date") or ""; d=f"{d[6:]}-{d[:2]}-{d[3:5]}" if len(d)==10 else ""
            out.append(["florida",x.get("License Number"),x.get("Business Name"),x.get("Location Street Address"),x.get("Location City"),"FL",(x.get("Location Zip Code") or "")[:5],None,None,d,"active" if x.get("Primary Status Code")=="20" else "status"+str(x.get("Primary Status Code")),x.get("Number of Seats or Rental Units"),x.get("Rank Code")])
    return out
rows=[]; t0=time.time()
def run(fn):
    try: r=fn(); print(fn.__name__,len(r),f"{time.time()-t0:.0f}s",flush=True); return r
    except Exception as e: print(fn.__name__,"FAILED",repr(e)[:200],flush=True); return []
import os
from concurrent.futures import wait
ex=ThreadPoolExecutor(10); fs=[ex.submit(run,f) for f in [nyc,chi,nys,king,austin,pg,dela,boston,florida]+([mont] if "--mont" in sys.argv else [])]
done,late=wait(fs,timeout=50)
for f_ in fs:
    if f_ in done: rows+=f_.result()
print("left out, too slow:",len(late))
cols=["src","id","name","st","city","reg","zip","lat","lng","date","status","seats","kind"]
pq.write_table(pa.table({c:[None if r[i] is None else (r[i] if c in("lat","lng") else str(r[i])) for r in rows] for i,c in enumerate(cols)}),D+"/gov.parquet",compression="zstd"); print("rows",len(rows),f"{time.time()-t0:.0f}s")
sys.stdout.flush(); os._exit(0)
