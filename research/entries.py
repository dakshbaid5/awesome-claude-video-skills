import json,re,time,html
from ytsearch import get
ids=open("cids6.txt").read().split(); out=open("entries_monster.jsonl","w")
for c in ids:
    try: x=get("https://www.youtube.com/feeds/videos.xml?channel_id="+c)
    except Exception as e: print("ERR",c); time.sleep(8); continue
    ch=re.search(r"<name>([^<]*)",x)[1]; made=re.search(r"</author>\s*<published>([^<]+)",x)[1][:10]
    for e in re.findall(r"<entry>(.*?)</entry>",x,re.S):
        g=lambda p:(re.search(p,e,re.S) or [0,""])[1]
        out.write(json.dumps(dict(ch=ch,made=made,t=html.unescape(g(r"<title>(.*?)</title>")),p=g(r"<published>(.*?)<"),v=int(g(r'views="(\d+)')or 0),likes=int(g(r'count="(\d+)')or 0),short="/shorts/" in g(r'<link[^>]*href="([^"]*)'),d=html.unescape(g(r"<media:description>(.*?)</media:desc")),id=g(r"<yt:videoId>(.*?)<")))+"\n"); out.flush()
    time.sleep(1.5)
