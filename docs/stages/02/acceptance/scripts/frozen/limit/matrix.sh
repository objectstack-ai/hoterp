#!/bin/bash
# matrix.sh <serve script> <name> <vn3|vs3> <presses> : a server that runs since two minutes; at 19:10:00 the hour is signed and the jobs of every ten minutes start
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"
dn() { kill $(pgrep -f "run.js serve") 2>/dev/null; while pgrep -f "run.js serve" >/dev/null; do sleep 0.5; done; }
dn; $P -qc "drop database if exists vrun with (force)" 2>/dev/null; $P -qc "create database vrun owner objectstack template $3 strategy file_copy"; rm -f tmp/r24-vrun.json; cp out/tokens-$3.json out/tokens-vrun.json; export DRAFTS=/home/claude/acc/tmp/r24b-$3.json
$P vrun -qAtc "create extension if not exists pg_prewarm" -c "select count(pg_prewarm(oid)) from pg_class where relkind in ('r','i') and relname !~ 'sys_audit_log|sys_activity|__search' and pg_relation_size(oid) between 1 and 150000000" >/dev/null; $P -qc checkpoint; sync; [ $3 = vn3 ] && sleep 15
echo $(( ($(date -ud "2026-12-27 19:08:15" +%s)-$(date +%s))*1000 )) > tmp/clk24; (setsid ./$1 vrun 8150 > out/serve-8150.log 2>&1 &); until curl -sf localhost:8150/api/v1/health >/dev/null; do sleep 0.1; done; date +%s%3N > tmp/first24; echo "== $2, $3: $4"
(cd q24; PORT_=8150 DB=vrun node press24.mjs "$4" 2>&1 | tail -30); $P vrun -Atc "select 'job '||job_name||' '||to_char(started_at,'HH24:MI:SS')||' '||coalesce(round(duration_ms)::text,'still running')||' ms' from sys_job_run where job_name ~ 'costs|share_out' and started_at>'2026-12-27 19:00' order by started_at"; dn
