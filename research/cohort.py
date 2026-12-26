"""Unbiased cohort: newest uploads per niche (sorted by date). Later: cohort_check re-measures."""
import json,time
from ytsearch import search
Q={"whatif":["what if you animation","what if you were reborn"],"survival":["i survived 1 year animated","zombie apocalypse 100 days animation"],"countryballs":["countryballs animation"],"brainrot_chars":["italian brainrot","brainrot animation"],"ragdoll":["roblox ragdoll"],"explained":["every type explained"],"fruit_ai":["ai fruit drama"],"cat_ai":["ai cat story"],"steal_egg":["steal an egg roblox"]}
t=time.time()
for n,qs in Q.items():
    for q in qs:
        try: r=search(q,"CAISBAgCEAE=")
        except Exception as e: print("ERR",q,e); time.sleep(20); continue
        for x in r:
            if x["kind"]=="video": open("cohort.jsonl","a").write(json.dumps(dict(x,niche=n,t0=t))+"\n")
        print(n,q,len(r),[ (x["views"],x["age"]) for x in r[:4]],flush=True)
        time.sleep(7)
