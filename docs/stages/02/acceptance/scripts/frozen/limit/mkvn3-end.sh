#!/bin/bash
# mkvn3-end.sh : the end of mkvn3.sh, once the drafts are made
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"; until [ -f tmp/r24b-vn3.json ] && [ -f tmp/r24b-vs3.json ]; do sleep 1; pgrep -f prep24b.mjs >/dev/null || { [ -f tmp/r24b-vn3.json ] && [ -f tmp/r24b-vs3.json ] || { echo FAILED; exit; }; }; done; T0="2026-12-27 17:40"
for p in $(pgrep -f "run.js serve"); do tr '\0' '\n' < /proc/$p/environ | grep -qE "OS_PORT=815[34]" && kill $p; done; sleep 3
$P vn3 -qc "set session_replication_role=replica" -c "delete from sys_audit_log where created_at>='$T0'"
for d in vn3 vs3; do $P $d -qc "set session_replication_role=replica" -c "delete from sys_audit_checkpoint" -c "update sys_audit_log set created_at='2026-12-27 18:01'::timestamptz+(random()*interval '50 minutes')" -c "vacuum analyze" ; echo "$d $($P $d -Atc "select count(*)||' rows in the hour, '||(select count(*) from erp_item)||' items, '||(select count(*) from erp_stock_ledger)||' ledger rows' from sys_audit_log")"; done; echo READY
