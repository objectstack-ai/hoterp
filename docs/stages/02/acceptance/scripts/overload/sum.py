import json,sys
D='/home/user/acc/out/'
for a in sys.argv[1:]:
    t,b=a.split(':'); L=[json.loads(l) for l in open(D+f'req-{t}.txt') if l.strip().endswith('}')]
    s=lambda x:sum(float(v)*k for v,k in zip(x.split(':'),(3600,60,1)))
    t0=min(s(r['at']) for r in L); L=[r for r in L if s(r['at'])-t0<330]
    ev=[]
    for r in L: x=s(r['at']); ev+=[(x,1),(x+r['ms']/1000,-1)]
    ev.sort(key=lambda e:(e[0],e[1])); n=pk=0; gap=0; last=t0
    for r in sorted(L,key=lambda r:s(r['at'])+r['ms']/1000):
        e=s(r['at'])+r['ms']/1000; gap=max(gap,e-last) if last-t0<300 else gap; last=e
    for _,d in ev: n+=d; pk=max(pk,n)
    A=sorted(r['ms'] for r in L if r['u'].startswith('/actions')); q=lambda p:A[int(len(A)*p)]/1000
    O=sorted(r['ms'] for r in L if not r['u'].startswith('/actions')); o=lambda p:O[int(len(O)*p)]/1000
    bad=[r for r in L if r['st']>=500 or r['st']==0]
    print(f"{t:3} {b:8} requests {len(L):5} buttons {len(A):4} median {q(.5):5.1f} p95 {q(.95):5.1f} longest {A[-1]/1000:6.1f} s | saves and reads median {o(.5):.2f} p95 {o(.95):.1f} | 5xx {len(bad):3} | peak open {pk} | longest time without any answer {gap:.1f} s")
