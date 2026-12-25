import json,sys,collections
D='/home/user/acc/out/'; R=collections.defaultdict(lambda:collections.defaultdict(list))
for a in sys.argv[1:]:
    t,b=a.split(':')
    L=[json.loads(l) for l in open(D+f'req-{t}.txt') if l.strip().endswith('}')]
    s=lambda x:sum(float(v)*k for v,k in zip(x.split(':'),(3600,60,1))); t0=min(s(r['at']) for r in L)
    for r in L:
        if s(r['at'])-t0<330 and r['u'].startswith('/actions/'): R[r['u'].split('/')[3]][b].append((r['ms']/1000,r['st']))
bs=[]; [bs.append(a.split(':')[1]) for a in sys.argv[1:] if a.split(':')[1] not in bs]
print(f"{'button':28}"+''.join(f"{b:>34}" for b in bs)+'   (number, median s, p95 s, refused)')
for u in sorted(R,key=lambda u:-sum(len(v) for v in R[u].values())):
    o=f'{u:28}'
    for b in bs:
        v=R[u][b]; m=sorted(x for x,_ in v); o+=f"{len(v):>10} {m[len(m)//2]:7.1f} {m[int(len(m)*.95)]:7.1f} {sum(st>=500 for _,st in v):7}" if v else ' '*34
    print(o)
