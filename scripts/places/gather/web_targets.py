"""The websites to read: one line per site, with the listings that name it, in shards for web_check.py.

  python web_targets.py CHECK WEB SHARDS [web_evidence.pkl of an earlier check, whose listings are not read again]

Leaves out the sites that carry thousands of restaurants (reviews, ordering, social media, the big chains): those pages
say nothing about whether one door is open, or the chain's own store list says it already. Leaves out the pages somebody
else made about a restaurant too (directories.py).
"""
import duckdb,sys,json,re,pickle
from directories import copied
O,OUT,N=sys.argv[1],sys.argv[2],int(sys.argv[3]); W=pickle.load(open(sys.argv[4],"rb")) if len(sys.argv)>4 else {}; c=duckdb.connect(O+"/work.duckdb",read_only=True)
SKIP=re.compile(r"(^|\.)(facebook|instagram|yelp|grubhub|doordash|ubereats|opentable|google|goo|tiktok|twitter|x|groupon|mapquest|yellowpages|linktr|toasttab|order|yahoo|clover|bit|resy|menupix|chamberofcommerce|allmenus|restaurant|city-data|youtube|eventbrite|bizapedia|skytab|cortera|tripadvisor|seamless|slicelife|beyondmenu|menufy|chownow|square|squareup|olo|foursquare|linkedin|pinterest|tockify|exploretock|postmates|caviar|zomato|manta|superpages|loc8nearme|restaurantji|wanderlog|apple|bing|wikipedia|booking|expedia|hotels|marriott|hilton|hyatt|ihg|disney|go|amazon|walmart|costco|target|kroger|subway|tacobell|wendys|pizzahut|jimmyjohns|jerseymikes|burgerking|wingstop|baskinrobbins|kfc|dairyqueen|mcdonalds|littlecaesars|fiveguys|olivegarden|wafflehouse|charleys|whataburger|starbucks|dunkindonuts|dominos|papajohns|sonicdrivein|popeyes|arbys|crackerbarrel|7-eleven|circlek)\.(com|net|ee|online|gl|ly|app|co|us|site|link|tv|page|store|me|io|biz|menu)$")
rows=c.execute("select id,name,web,phone,h,s,st,zip,dmin,conf from f where web is not null").fetchall(); hosts={}; had=0
for i,n,w,p,h,s,st,z,d,cf in rows:
    if i in W: had+=1; continue
    u=w.strip(); u=u if re.match(r"(?i)^https?://",u) else "http://"+u; m=re.match(r"(?i)^https?://([^/?#:]+)",u)
    if not m: continue
    ho=re.sub(r"^www\d?\.","",m.group(1).lower())
    if SKIP.search(ho) or "." not in ho or copied(u): continue
    u=re.sub(r"([?&])(utm_[^=&]+|y_source|fbclid|gclid)=[^&#]*","",u).rstrip("?&"); e=hosts.setdefault(ho,{"h":ho,"d":9e9,"u":{}}); e["d"]=min(e["d"],d)
    e["u"].setdefault(u,[]).append([i,n,re.sub(r"\D","",p or "")[-10:],h,re.sub(r"^\s*\d+[A-Za-z]?(-\d+)?\s+","",(st or "").lower())[:40],z])
L=sorted(hosts.values(),key=lambda e:e["d"]); fs=[open(f"{OUT}/t{k}.jsonl","w",encoding="utf8") for k in range(N)]
for k,e in enumerate(L): fs[k%N].write(json.dumps({"h":e["h"],"d":round(e["d"],2),"u":sorted(e["u"].items(),key=lambda x:-len(x[1]))[:40]},ensure_ascii=False)+"\n")
print("rows",len(rows),"already read",had,"sites to read",len(L))
