"""Snapshot views for contender niches (RSS). Repeated runs give real views/hour."""
import json,re,time,html,datetime as D
from ytsearch import get
G={}
for l in open("raw_search.jsonl"):
    x=json.loads(l); q=x["q"].lower()
    if not x.get("cid") or x["views"]<20000: continue
    n="countryballs" if "countryball" in q else "monster" if any(w in q for w in("your dad","your mom","tu papá","sua mãe","ton père","口裂け","grandma")) and re.search(r"dad|mom|mother|father|pap[áa]|m[ãa]e|m[èe]re|p[èe]re|母|お母|grandma|hermana|prima",x["t"],re.I) else "whatif" if "what if you" in q or "what if everyone" in q else "survival" if "surviv" in q or "bunker" in q else None
    if n: G.setdefault(n,{})[x["cid"]]=x["views"]
ts=D.datetime.now(D.timezone.utc).isoformat()[:19]; k=0
for n,c in G.items():
    for cid in sorted(c,key=lambda a:-c[a])[:22]:
        try: x=get("https://www.youtube.com/feeds/videos.xml?channel_id="+cid)
        except Exception as e: time.sleep(6); continue
        ch=re.search(r"<name>([^<]*)",x)[1]
        for e in re.findall(r"<entry>(.*?)</entry>",x,re.S):
            g=lambda p:(re.search(p,e,re.S) or [0,""])[1]
            if "/shorts/" in g(r'<link[^>]*href="([^"]*)'): continue
            open("entries_track.jsonl","a").write(json.dumps(dict(ts=ts,n=n,ch=ch,id=g(r"<yt:videoId>(.*?)<"),t=html.unescape(g(r"<title>(.*?)</title>")),p=g(r"<published>(.*?)<"),v=int(g(r'views="(\d+)') or 0)))+"\n"); k+=1
        time.sleep(1.5)
print(ts,{n:len(c) for n,c in G.items()},k)
