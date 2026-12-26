import json,sys
s=lambda x:sum(float(v)*k for v,k in zip(x.split(':'),(3600,60,1)))
for t in sys.argv[1:]:
    L=[json.loads(l) for l in open(f'/home/user/acc/out/req-{t}.txt') if l.strip().endswith('}')]
    t0=min(s(r['at']) for r in L); E=sorted(s(r['at'])+r['ms']/1000 for r in L); g=sorted(((b-a,a,b) for a,b in zip(E,E[1:]) if a-t0<300),reverse=True)[:3]
    for d,a,b in g:
        op=[r for r in L if s(r['at'])<b and s(r['at'])+r['ms']/1000>a+.01]; before=[r for r in op if s(r['at'])<=a]
        print(t,f"gap {d:.1f} s from {a-t0:.0f} s to {b-t0:.0f} s; open when it began {len(before)}, begun inside {len(op)-len(before)}", [(r['at'],r['ms'],r['u'][:50]) for r in op[:4]])
