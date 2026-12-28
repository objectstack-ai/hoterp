#!/bin/bash
# n24.sh <serve script> <name of the Node> : the presses after a start, while an hour of the audit log is signed, and after two quiet minutes. The clock of the server is moved, so that the hour is due
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"
dn() { kill $(pgrep -f "run.js serve") 2>/dev/null; while pgrep -f "run.js serve" >/dev/null; do sleep 0.5; done; }
fresh() { dn; $P -qc "drop database if exists vrun with (force)" 2>/dev/null; $P -qc "create database vrun owner objectstack template vn strategy file_copy"; rm -f tmp/r24-vrun.json; cp out/tokens-vn.json out/tokens-vrun.json
 $P vrun -qAtc "create extension if not exists pg_prewarm" -c "select count(pg_prewarm(oid)) from pg_class where relkind in ('r','i') and relname !~ 'sys_audit_log|sys_activity|__search' and pg_relation_size(oid) between 1 and 150000000" >/dev/null; $P -qc checkpoint; sync; sleep 15; } # the copy is on the disk and in memory before anything is timed
go() { dn; [ -n "$3" ] && echo $(( ($(date -ud "2026-12-27 $3" +%s)-$(date +%s))*1000 )) > tmp/clk24; (setsid ./$SV vrun 8150 > out/serve-8150.log 2>&1 &); until curl -sf localhost:8150/api/v1/health >/dev/null; do sleep 0.1; done; date +%s%3N > tmp/first24; echo "-- $1"; (cd q24; PORT_=8150 DB=vrun node press24.mjs "$2" 2>&1 | tail -30); }
SV=$1; echo "==== $2"
fresh; go "a start, and the hour is due to be signed: 500 lines first" "i500 i500" 17:20:00
fresh; go "a start, and the hour is due to be signed: 20 lines" "p20 i20 p20 i20 p20 i20" 17:20:00
go "a start, the hour is signed already: 20 lines without inspection first" "p20*8"; go "the same: 20 inspected lines first" "i20*8"; go "the same: 500 inspected lines first" "i500 i500"
fresh; go "a server that runs for four minutes, two of them quiet, then the hour is signed: 20 lines" "wait=15 p20*3 i20*3 wait=170 i20 p20 seal p20 i20 p20 i20 p20 i20" 17:06:30
fresh; go "the same: 500 lines" "wait=15 i500 seal i500" 17:06:30
dn; echo "END $2"
