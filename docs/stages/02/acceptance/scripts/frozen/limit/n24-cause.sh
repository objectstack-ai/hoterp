#!/bin/bash
# n24-cause.sh <serve script> <name> <rows of the hour> <presses> : is it the signature or the jobs of every ten minutes?
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"
dn() { kill $(pgrep -f "run.js serve") 2>/dev/null; while pgrep -f "run.js serve" >/dev/null; do sleep 0.5; done; }
fresh() { dn; $P -qc "drop database if exists vrun with (force)" 2>/dev/null; $P -qc "create database vrun owner objectstack template vn strategy file_copy"; rm -f tmp/r24-vrun.json; cp out/tokens-vn.json out/tokens-vrun.json
 $P vrun -qAtc "create extension if not exists pg_prewarm" -c "select count(pg_prewarm(oid)) from pg_class where relkind in ('r','i') and relname !~ 'sys_audit_log|sys_activity|__search' and pg_relation_size(oid) between 1 and 150000000" >/dev/null; $P -qc checkpoint; sync; sleep 15; } # the copy is on the disk and in memory before anything is timed
go() { dn; [ -n "$3" ] && echo $(( ($(date -ud "2026-12-27 $3" +%s)-$(date +%s))*1000 )) > tmp/clk24; (setsid ./$SV vrun 8150 > out/serve-8150.log 2>&1 &); until curl -sf localhost:8150/api/v1/health >/dev/null; do sleep 0.1; done; date +%s%3N > tmp/first24; echo "-- $1"; (cd q24; PORT_=8150 DB=vrun node press24.mjs "$2" 2>&1 | tail -30); }
SV=$1; echo "==== $2, an hour of about $3 rows"
fresh; [ $3 -lt 58000 ] && $P vrun -qc "set session_replication_role=replica" -c "delete from sys_audit_log where id in (select id from sys_audit_log order by md5(id) offset $3)" -c "vacuum analyze sys_audit_log" -c checkpoint
go "a running server" "$4" 17:08:00
$P vrun -Atc "select 'job '||job_name||' '||to_char(started_at,'HH24:MI:SS')||' '||coalesce(round(duration_ms)::text,'running')||' ms' from sys_job_run where job_name ~ 'costs|share_out' order by started_at"
dn; echo "END $2"
