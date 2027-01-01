#!/bin/bash
# stopped.sh <port> <story|mix> [seed] : the same company worked out in one run and in runs that are stopped after 1, 2, 3, 5, 10 and 20 turns; every item cost, every order's cost with what it is expected to cost, and every value row compared
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH FAST=/home/claude/acc/tmp/lim-ctl.json BUILD=fast SEED=${3:-7}; p=$1; n=sp$2$3; P="psql -h localhost -p 5433 -U postgres -q"; stop(){ kill -- -$(cat tmp/$p.pid); sleep 2; }
bash x/sv.sh $n $p base >/dev/null; PORT_=$p DB=$n node x/stopped.mjs make $2 || { stop; exit 1; }; stop
for t in 999999 1 2 3 5 10 20; do bash x/sv.sh $n-$t $p $n >/dev/null; OUT=tmp/$n-$t.json PORT_=$p DB=$n-$t timeout 600 node x/stopped.mjs run $t; stop; done
python3 - $n <<'P'
import json,sys
n=sys.argv[1]; a=json.load(open(f'tmp/{n}-999999.json'))
print('in one run: orders',len(a['orders']),'items',len(a['items']),'value rows',len(a['rows']))
if 'story' in n: print('the orders: number, state, material, work, total, made, in progress, expected material, expected work, quantity'); [print('  ',*o) for o in a['orders']]
for t in (1,2,3,5,10,20):
  try: b=json.load(open(f'tmp/{n}-{t}.json'))
  except OSError: print(t,'no answer'); continue
  for w in ('items','orders','rows'):
    d=[(x,y) for x,y in zip(a[w],b[w]) if x!=y]; same=not d and len(a[w])==len(b[w]); print('ok  ' if same else 'DIFF',f'{t} turns a run, {w}:','the same' if same else f'{len(d)} differ, {len(a[w])} and {len(b[w])}')
    for x,y in d[:6]: print('      one run',x,'| stopped',y)
P
