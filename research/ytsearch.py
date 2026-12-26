"""Collect public YouTube search results. usage: ytsearch.py SP_FILTER query..."""
import sys,re,json,urllib.request,urllib.parse,time,os,datetime
UA={"User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36","Accept-Language":"en-US,en;q=0.9","Cookie":"SOCS=CAI"}
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read().decode("utf8","ignore")
def data(h):
    m=re.search(r"ytInitialData\s*=\s*(\{.*?\});</script>",h,re.S); return json.loads(m.group(1)) if m else {}
def walk(o,k):
    if isinstance(o,dict):
        for a,b in o.items():
            if a==k: yield b
            else: yield from walk(b,k)
    elif isinstance(o,list):
        for b in o: yield from walk(b,k)
def num(s):
    m=re.search(r"([\d.,]+)\s*([KMB]|thousand|million|billion)?",s or "",re.I)
    if not m: return 0
    try: v=float(m.group(1).replace(",",""))
    except: return 0
    return int(v*{"k":1e3,"t":1e3,"m":1e6,"b":1e9}.get((m.group(2) or " ")[0].lower(),1))
def txt(o):
    if not o: return ""
    return o.get("simpleText") or "".join(r.get("text","") for r in o.get("runs",[])) or o.get("content","")
def search(q,sp):
    d=data(get("https://www.youtube.com/results?"+urllib.parse.urlencode({"search_query":q,"sp":sp,"gl":"US","hl":"en"})))
    out=[]
    for v in walk(d,"videoRenderer"):
        out.append(dict(id=v.get("videoId"),t=txt(v.get("title")),views=num(txt(v.get("viewCountText"))),age=txt(v.get("publishedTimeText")),len=txt(v.get("lengthText")),ch=txt(v.get("ownerText")),kind="video",cid=next(walk(v.get("ownerText",{}),"browseId"),"")))
    for v in walk(d,"shortsLockupViewModel"):
        om=v.get("overlayMetadata",{})
        vid=next(walk(v,"videoId"),None)
        out.append(dict(id=vid,t=txt(om.get("primaryText")),views=num((re.search(r"([\d.,]+\s*(?:thousand|million|billion|K|M|B)?) views",v.get("accessibilityText","")) or [0,""])[1]),age="",len="",ch="",kind="short"))
    return out
if __name__=="__main__":
    sp=sys.argv[1]
    for q in sys.argv[2:]:
        try: r=search(q,sp)
        except Exception as e: print("ERR",q,e); continue
        with open("raw_search.jsonl","a") as f:
            for x in r: f.write(json.dumps(dict(x,q=q,sp=sp,ts=datetime.datetime.now(datetime.timezone.utc).isoformat()[:16]))+"\n")
        r.sort(key=lambda x:-x["views"])
        print(f"\n## {q} ({len(r)})")
        for x in r[:9]: print(f"{x['views']:>12,} | {x['kind'][0]} | {x['age']:<13}| {x['len']:<7}| {x['ch'][:22]:<22}| {x['t'][:75]} | {x['id']}")
        time.sleep(8)
