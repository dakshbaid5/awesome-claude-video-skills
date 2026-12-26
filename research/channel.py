"""Public channel snapshot: subs, recent median views. usage: channel.py videoId_or_@handle ..."""
import sys,re,json,statistics as st
from concurrent.futures import ThreadPoolExecutor
from ytsearch import get,data,walk,num,txt
def snap(x):
    try:
        if not x.startswith(("@","UC")):
            h=get("https://www.youtube.com/watch?v="+x); x=re.search(r'"channelId":"(UC[\w-]{22})"',h).group(1)
        base="https://www.youtube.com/"+(x if x[0]=="@" else "channel/"+x)
        h=get(base+"/videos"); d=data(h)
        name=re.search(r'<meta property="og:title" content="([^"]*)',h); name=name.group(1) if name else x
        meta=" ".join(re.findall(r'"content":"([^"]*(?:subscribers|videos))"',h)[:3])
        vs=[]
        for v in walk(d,"lockupViewModel"):
            s=json.dumps(v,ensure_ascii=False)
            vw=re.search(r'"([\d.,]+[KMB]?) views"',s); ag=re.search(r'"(\d+ \w+ ago)"',s); t=next((txt(z) for z in walk(v,"title") if isinstance(z,dict)),"")
            if vw: vs.append((num(vw.group(1)),ag.group(1) if ag else "",t))
        for v in walk(d,"videoRenderer"): vs.append((num(txt(v.get("viewCountText"))),txt(v.get("publishedTimeText")),txt(v.get("title"))))
        sh=[num(txt(v.get("overlayMetadata",{}).get("secondaryText"))) for v in walk(data(get(base+"/shorts")),"shortsLockupViewModel")]
        a=get(base+"/about"); j=re.search(r"Joined ([A-Z][a-z]+ \d+, \d{4})",a); tv=re.search(r'"viewCountText":"([\d,]+) views',a); co=re.search(r'"country":"([^"]+)"',a)
        r=dict(name=name,meta=meta,joined=j and j.group(1),total=tv and tv.group(1),country=co and co.group(1),nlong=len(vs),med_long=st.median([v[0] for v in vs]) if vs else 0,oldest=vs[-1][1] if vs else "",nshort=len(sh),med_short=st.median(sh) if sh else 0,top=sorted(vs,reverse=True)[:3])
        return r
    except Exception as e: return dict(name=x,err=repr(e))
if __name__=="__main__":
    with ThreadPoolExecutor(3) as p:
        for r in p.map(snap,sys.argv[1:]):
            open("raw_channels.jsonl","a").write(json.dumps(r,ensure_ascii=False)+"\n")
            if "err" in r: print("ERR",r); continue
            print(f"\n{r['name']} | {r['meta']} | joined {r['joined']} | {r['country']} | total {r['total']}\n  long n={r['nlong']} median={r['med_long']:,.0f} (back to {r['oldest']}) | shorts n={r['nshort']} median={r['med_short']:,.0f}")
            for v in r["top"]: print("   ",f"{v[0]:,}",v[1],v[2][:80])
