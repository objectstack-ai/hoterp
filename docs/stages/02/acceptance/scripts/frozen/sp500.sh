#!/bin/bash
# sp500.sh <serve-x.sh> <db> <port> <from> : one build alone on the machine: starts it, one warm-up of 20 lines, then two rounds of 500 lines
cd /home/claude/acc; (setsid ./$1 $2 $3 > out/serve-$3.log 2>&1 &); for i in $(seq 90); do curl -sf localhost:$3/api/v1/health >/dev/null && break; sleep 1; done; sleep 20
cd s2; export O=http://localhost:$3 DB=$2; SIZE=20 R=1 FROM=$4 node speed.mjs orders >/dev/null; echo "== $1 $(date -u +%T) load $(cut -d' ' -f1 /proc/loadavg)"; SIZE=500 R=${R:-2} FROM=$(($4+30000)) node speed.mjs orders | grep "target [0-9]\|NOT"; kill $(pgrep -f "start --port $3$"); sleep 3
