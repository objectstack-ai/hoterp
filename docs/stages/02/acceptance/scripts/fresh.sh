#!/bin/bash
# fresh.sh <db> <port> [from] : a database in the order of en_US, empty or with what an older one holds, and a server of the final build on it
cd /home/user/acc; H="-h localhost -p 5433 -U postgres"; P="psql $H -q"; pkill -f "start --port $2( |\$)" ; sleep 1; $P -c "drop database if exists $1 with (force)" 2>/dev/null; $P -c "create database $1 owner objectstack template template0 lc_collate 'en_US.utf8' lc_ctype 'en_US.utf8'"
[ -n "$3" ] && pg_dump $H $3 | $P $1 >/dev/null
s=$(date +%s); (setsid ./serve-fin.sh $1 $2 >out/serve-$2.log 2>&1 &); for i in $(seq 280); do curl -sf localhost:$2/api/v1/health >/dev/null && break; sleep 1; done; echo "$1 on $2 answers after $(($(date +%s)-s)) s, $($P $1 -Atc "select datcollate from pg_database where datname='$1'")"
