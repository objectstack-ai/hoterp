#!/bin/bash
# crowdround.sh <fin|old> <tag> [people] [seconds] : one round of forty people on a database of its own, then what must hold after it
cd /home/user/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000; T=$2; F=fresh.sh; [ $1 != fin ] && F=fresh-$1.sh; rm -f out/tokens-$T.json
echo "== $T on $1, $(date -u +%T)"; ./$F $T 8133; node setup-s2.mjs http://localhost:8133 $T | sort | uniq -c
export O=http://localhost:8133 DB=$T
(cd s2 && node -e "import('./or.mjs').then(() => process.exit(0))" && sleep 5 && node crowd2.mjs ${3:-40} ${4:-135} $T)
echo "-- inv"; node s2/inv.mjs $T; echo "-- refused2"; node s2/refused2.mjs $T
cp out/serve-8133.log rounds/serve-$T.log; pkill -f 'start --port 8133( |$)'; while pgrep -f 'start --port 8133( |$)' >/dev/null; do sleep 1; done
