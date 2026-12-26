"""Latest 15 uploads per channel from the public RSS feed. usage: rss.py UC... """
import sys,re,time,json,html,statistics as st,datetime as D
from ytsearch import get
now=D.datetime.now(D.timezone.utc)
for c in sys.argv[1:]:
    try: x=get("https://www.youtube.com/feeds/videos.xml?channel_id="+c)
    except Exception as e: print("ERR",c,e); time.sleep(10); continue
    nm=re.search(r"<name>([^<]*)",x).group(1); born=re.search(r"</author>\s*<published>([^<]+)",x)
    v=[(html.unescape(t),D.datetime.fromisoformat(p),int(n),"/shorts/" in l) for t,l,p,n in re.findall(r"<entry>.*?<title>([^<]*)</title>\s*<link[^>]*href=\"([^\"]*)\".*?<published>([^<]*)</published>.*?views=\"(\d+)\"",x,re.S)]
    if not v: print(nm,"no videos"); continue
    vw=[a[2] for a in v]; span=(now-min(a[1] for a in v)).days
    r=dict(cid=c,name=nm,created=born and born.group(1)[:10],n=len(v),span_days=span,median=st.median(vw),max=max(vw),min=min(vw),shorts=sum(a[3] for a in v))
    open("raw_rss.jsonl","a").write(json.dumps(r)+"\n")
    print(f"{nm[:24]:<24}| made {r['created']} | {len(v)} vids in {span}d ({r['shorts']} shorts) | median {r['median']:>10,.0f} | min {min(vw):,} max {max(vw):,} | {max(v,key=lambda a:a[2])[0][:70]}")
    time.sleep(3)
