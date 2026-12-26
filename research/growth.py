import json,collections,statistics as st,datetime as D
M=json.load(open("made.json")); by=collections.defaultdict(dict); meta={}
for l in open("entries_track.jsonl"):
    e=json.loads(l); by[e["id"]][e["ts"]]=e["v"]; meta[e["id"]]=e
T=sorted({t for v in by.values() for t in v}); a,b=T[0],T[-1]; dt=(D.datetime.fromisoformat(b)-D.datetime.fromisoformat(a)).total_seconds()/3600
print(a,b,f"{dt:.2f}h"); g=collections.defaultdict(list)
for i,v in by.items():
    if a in v and b in v:
        m=meta[i]; age=(D.datetime.fromisoformat(b+"+00:00")-D.datetime.fromisoformat(m["p"])).total_seconds()/86400
        g[m["n"]].append(((v[b]-v[a])/dt,age,m,v[b]))
for n,L in g.items():
    print(f"\n{n}: {len(L)} videos, unchanged {sum(x[0]==0 for x in L)/len(L):.0%}, total gain {sum(x[0] for x in L):,.0f}/h")
    for lo,hi in((0,1),(1,3),(3,7),(7,15)):
        q=[x[0] for x in L if lo<=x[1]<hi]
        if q: print(f"   age {lo}-{hi}d n={len(q):>3} median {st.median(q):>7,.0f}/h  mean {st.mean(q):>8,.0f}/h")
    for x in sorted(L,key=lambda x:-x[0])[:5]: print(f"     {x[0]:>8,.0f}/h {x[1]:>4.1f}d {x[3]:>9,} {x[2]['ch'][:18]} [{M.get(x[2]['ch'],'?')}] {x[2]['t'][:62]}")
