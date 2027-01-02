#!/bin/bash
# first5.sh <serve script> <db> <port> [times] : first.mjs after each of so many starts
cd /home/user/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000 O=http://localhost:$3 DB=$2
start(){ pkill -f "start --port $1( |\$)"; while pgrep -f "start --port $1( |\$)" >/dev/null; do sleep 1; done; (setsid ./$2 $DB $1 > out/serve-$1.log 2>&1 &); for i in $(seq 100); do curl -sf $O/api/v1/health >/dev/null && break; sleep 1; done; sleep 3; }
rm -f out/tokens-$2.json; start $3 $1; for k in $(seq ${4:-5}); do (cd s2; node first.mjs prepare); start $3 $1; (cd s2; node first.mjs press); done
