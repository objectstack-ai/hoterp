#!/bin/bash
# fourround.sh <fin|old> <tag> [seconds] : the four scripts at once on a database of its own, stopped after 350 s, then what must hold after it
cd /home/user/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000; T=$2; F=fresh.sh; [ $1 = old ] && F=fresh-old.sh; rm -f out/tokens-$T.json out/req-$T.txt out/z-$T-*
echo "== $T on $1, $(date -u +%T)"; ./$F $T 8133; node setup-s2.mjs http://localhost:8133 $T | sort | uniq -c
(cd s2 && O=http://localhost:8133 DB=$T node -e "import('./or.mjs').then(() => process.exit(0))"); sleep 5
bash same.sh 8133 $T $T; sleep ${3:-350}; for f in own e1 e2 e3; do pkill -f "^node $f.mjs\$"; done; sleep 35
python3 -I s2/sum.py $T:$1; echo "-- inv"; node s2/inv.mjs $T | grep -v '^  ok'; echo "-- refused2"; node s2/refused2.mjs $T; echo "-- refused"; node s2/refused.mjs $T $T
echo "-- answers by status"; python3 -I -c "
import json,collections,sys
print(dict(collections.Counter(json.loads(l)['st'] for l in open('/home/user/acc/out/req-$T.txt') if l.strip().endswith('}'))))"
psql -h localhost -p 5433 -U postgres $T -Atc "select job_name,status,count(*),max(round(duration_ms)),max(left(error,120)) from sys_job_run group by 1,2 order by 1"
cp out/serve-8133.log rounds/serve-$T.log; pkill -f 'start --port 8133( |$)'; while pgrep -f 'start --port 8133( |$)' >/dev/null; do sleep 1; done
