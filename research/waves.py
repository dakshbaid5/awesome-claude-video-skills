import json,re,collections,statistics as st,datetime as D
M=json.load(open("made.json")); by=collections.defaultdict(dict); meta={}
for l in open("entries_track.jsonl"):
    e=json.loads(l); by[e["id"]][e["ts"]]=e["v"]; meta[e["id"]]=e
T=sorted({t for v in by.values() for t in v}); a,b=T[0],T[-1]; dt=(D.datetime.fromisoformat(b)-D.datetime.fromisoformat(a)).total_seconds()/3600
B=D.datetime.fromisoformat(b+"+00:00"); R=[]
for i,v in by.items():
    if a in v and b in v:
        m=meta[i]; R.append(((v[b]-v[a])/dt,v[b],(B-D.datetime.fromisoformat(m["p"])).total_seconds()/86400,m,M.get(m["ch"],"")>="2026-10-01"))
W={"secret training":r"train|entren|trein|entraîn","hidden identity (pretending normal)":r"pretend|fingi|secretly|undercover|en secret|secreto","school/bully/teacher":r"school|bully|teacher|student|escuela|estudiante|student","powers/genetics/IQ":r"power|genetic|\biq\b|poder|magic|superhuman","reborn/born as":r"reborn|born|naci|nasc|né ","monster parent":r"(dad|mom|mother|father|pap[áa]|mam[áa]|m[ãa]e|pai|m[èe]re|p[èe]re|hermana|sister)\b","raised by":r"raised|criad","SCP":r"scp","shelter/hideout":r"bunker|shelter|inside a|hid|winter|frozen","countryballs":r"countryball|🇺🇸|usa\b|country"}
print(f"{'wave':<36}{'n':>4}{'ch':>4}{'newch':>6}{'med views':>11}{'med v/h':>9}{'mean v/h':>10}   (videos 1-10 days old)")
for n,r in W.items():
    q=[x for x in R if re.search(r,x[3]["t"],re.I) and 1<=x[2]<=10]
    if q: print(f"{n:<36}{len(q):>4}{len({x[3]['ch'] for x in q}):>4}{len({x[3]['ch'] for x in q if x[4]}):>6}{st.median(x[1] for x in q):>11,.0f}{st.median(x[0] for x in q):>9,.0f}{st.mean(x[0] for x in q):>10,.0f}")
print("\nNEW channels only, by niche, 1-10d")
for n in("countryballs","whatif","survival","monster"):
    q=[x for x in R if x[4] and x[3]["n"]==n and 1<=x[2]<=10]
    if q: print(f"{n:<14} n={len(q)} med views {st.median(x[1] for x in q):,.0f} med {st.median(x[0] for x in q):,.0f}/h mean {st.mean(x[0] for x in q):,.0f}/h")
print("\nFastest from NEW channels")
for x in sorted([x for x in R if x[4]],key=lambda x:-x[0])[:22]: print(f"{x[0]:>8,.0f}/h {x[2]:>4.1f}d {x[1]:>9,} {x[3]['ch'][:18]:<18} {x[3]['t'][:80]}")
