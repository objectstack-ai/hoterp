#!/bin/bash
# forty people who take one step after another, 120 s, on each build. Waits for the end of the rounds
cd /home/user/acc; until grep -q END rounds/log.txt; do sleep 2; done; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000
one() { F=fresh-$1.sh; [ $1 = fin ] && F=fresh.sh; ./$F cr_$2 8133; rm -f out/tokens-cr_$2.json; node setup-s2.mjs http://localhost:8133 cr_$2 | tail -1; (cd s2; export O=http://localhost:8133 DB=cr_$2; node -e "import('./or.mjs').then(()=>process.exit(0))"; sleep 5; date -u +"%T $1"; node crowd.mjs 40 120 "$1"); node s2/refused2.mjs cr_$2; sleep 3; for p in $(pgrep -f "start --port 8133\$"); do kill $p; done; }
one old a; one rep b; one fin c; one rep d; one old e; echo ENDC
