import json,re,time
from ytsearch import get
M={}
try: M=json.load(open("made.json"))
except Exception: pass
for l in open("raw_rss.jsonl"):
    r=json.loads(l); M.setdefault(r["name"],r["created"])
names={json.loads(l)["ch"] for l in open("entries_track.jsonl")}
cid={}
for l in open("raw_search.jsonl"):
    x=json.loads(l)
    if x.get("cid"): cid[x["ch"].strip()]=x["cid"]
t=time.time()
for n in names:
    if n in M or time.time()-t>85: continue
    c=cid.get(n.strip())
    if not c: continue
    try: M[n]=re.search(r"</author>\s*<published>([^<]+)",get("https://www.youtube.com/feeds/videos.xml?channel_id="+c))[1][:10]
    except Exception: time.sleep(5)
    time.sleep(1.2)
json.dump(M,open("made.json","w"),ensure_ascii=False); print("unknown",[n for n in names if n not in M])
