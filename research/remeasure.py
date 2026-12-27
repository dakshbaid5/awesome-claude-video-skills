"""Re-read views of the unbiased cohort (newest uploads, chosen without looking at views) via RSS."""
import json,re,time
from ytsearch import get
L=[json.loads(l) for l in open("cohort.jsonl")]; by={}
for x in L:
    if x.get("cid"): by.setdefault(x["cid"],[]).append(x)
out=open("cohort_day1.jsonl","w"); fail=0
for i,(c,xs) in enumerate(by.items()):
    try: r=get("https://www.youtube.com/feeds/videos.xml?channel_id="+c)
    except Exception: fail+=1; time.sleep(5); continue
    v={a:int(b) for a,b in re.findall(r"<yt:videoId>(.*?)</yt:videoId>.*?views=\"(\d+)\"",r,re.S)}
    for x in xs: out.write(json.dumps({**x,"v1":v.get(x["id"]),"t1":time.time()})+"\n")
    out.flush(); time.sleep(1.3)
print("channels",len(by),"failed",fail)
