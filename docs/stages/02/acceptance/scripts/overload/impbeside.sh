#!/bin/bash
# With CROWD=crowd2.mjs PAUSE=10000 they pause about 10 s before every step.
# impbeside.sh <pq|old|af> <tag> <people> <seconds> : 5,000 items imported on the screen, pressed 20 s after <people> began. Port 8134
cd /home/user/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000; O=http://localhost:8134; ./fresh-$1.sh im_$2 8134; rm -f out/tokens-im_$2.json /tmp/imp-ready /tmp/imp-go; node setup-s2.mjs $O im_$2 | tail -1; export DB=im_$2
(cd s2; O=$O node -e "import('./or.mjs').then(()=>process.exit(0))"); rm -rf profiles/im$2; (B=$O FILE=/home/user/acc/csv/items5000.csv TAG="$1, $3 people beside it," T=600 ./uis.sh im$2 s2/imp5000.js > out/im-ui-$2.txt 2>&1 &)
for i in $(seq 60); do [ -f /tmp/imp-ready ] && break; sleep 1; done; (cd s2; O=$O node ${CROWD:-crowd.mjs} $3 $4 "$1" > ../out/im-crowd-$2.txt 2>&1 &); sleep 20; touch /tmp/imp-go
while ! grep -q "in the database\|ERR" out/im-ui-$2.txt; do sleep 1; done; cut -c1-260 out/im-ui-$2.txt; while pgrep -f "crowd2?.mjs $3 $4" >/dev/null; do sleep 1; done; grep -v "nothing answered" out/im-crowd-$2.txt; for p in $(pgrep -f "start --port 8134\$"); do kill $p; done
