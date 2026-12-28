#!/bin/bash
# rounds.sh <serve-x.sh> <db> <port> <from> <rounds> : one build alone on the machine; after every round of 500 lines the server's memory. RESTART=1: after the last round the server starts again and does two more
cd /home/claude/acc; export O=http://localhost:$3 DB=$2 EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000
up() { (setsid ./$1 $2 $3 >> out/serve-$3.log 2>&1 &); for i in $(seq 90); do curl -sf localhost:$3/api/v1/health >/dev/null && break; sleep 1; done; sleep 20; }
mem() { local m=0; for p in $(pgrep -f "start --port $3$"); do m=$((m+$(ps -o rss= -p $p))); done; echo $((m/1024)); }
dn() { for p in $(pgrep -f "start --port $3$"); do kill $p; done; while pgrep -f "start --port $3$" >/dev/null; do sleep 1; done; }
F=$4; go() { for r in $(seq $1); do F=$((F+3000)); x=$(cd s2; SIZE=500 R=1 FROM=$F node speed.mjs orders); g() { echo "$x" | grep "^$1" | grep -o "[0-9]* *ms" | grep -o "[0-9]*"; }; echo "$(date -u +%T) round $r | confirm $(g 'Confirm a sales') | delivery $(g 'Post a delivery') | return $(g 'Post a return') | receipt $(g 'Post a receipt') | server $(mem x x $P3) MB | database $(psql -h localhost -p 5433 -U postgres $DB -Atc "select pg_size_pretty(pg_database_size('$DB'))")$(echo "$x" | grep 'NOT OK' | head -1)"; done; }
P3=$3; echo "== $1 on $2"; up "$@"; (cd s2; SIZE=20 R=1 FROM=$F node speed.mjs orders >/dev/null); echo "after the start and 20 lines: server $(mem x x $3) MB"; go $5
[ -n "$RESTART" ] && { dn "$@"; up "$@"; (cd s2; F=$((F+1500)); SIZE=20 R=1 FROM=$F node speed.mjs orders >/dev/null); echo "== started again: server $(mem x x $3) MB"; go 2; }; dn "$@"
