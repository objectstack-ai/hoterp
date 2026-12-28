#!/bin/bash
# mkvn3.sh : two databases with drafts for matrix.sh. vn3 is the volume, vs3 a company of 1,000 items without it. In both the audit log lies in one hour, 18:00 to 19:00, not signed yet
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"; exec 2>&1
up() { (setsid ./serve-fin-24-nojobs.sh $1 $2 > out/serve-$2.log 2>&1 &); until curl -sf localhost:$2/api/v1/health >/dev/null; do sleep 0.5; done; }
$P -qc "drop database if exists vn3 with (force)" -c "drop database if exists vs3 with (force)" -c "create database vn3 owner objectstack template vn strategy file_copy" -c "create database vs3 owner objectstack template template0 lc_collate 'en_US.utf8' lc_ctype 'en_US.utf8'"
export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000; cp out/tokens-vn.json out/tokens-vn3.json; rm -f out/tokens-vs3.json; T0=$(date -u '+%F %T'); up vn3 8153 & up vs3 8154 & wait
cd q24; (PORT_=8153 DB=vn3 node prep24b.mjs) & (node setup.mjs 8154 vs3; PORT_=8154 DB=vs3 SMALL=1 node prep24b.mjs) & wait; cd ..
for p in $(pgrep -f "run.js serve"); do tr '\0' '\n' < /proc/$p/environ | grep -qE "OS_PORT=815[34]" && kill $p; done; sleep 3
$P vn3 -qc "set session_replication_role=replica" -c "delete from sys_audit_log where created_at>='$T0'"
for d in vn3 vs3; do $P $d -qc "set session_replication_role=replica" -c "delete from sys_audit_checkpoint" -c "update sys_audit_log set created_at='2026-12-27 18:01'::timestamptz+(random()*interval '50 minutes')" -c "vacuum analyze" ; echo "$d $($P $d -Atc "select count(*)||' rows in the hour, '||(select count(*) from erp_item)||' items, '||(select count(*) from erp_stock_ledger)||' ledger rows' from sys_audit_log")"; done; echo READY
