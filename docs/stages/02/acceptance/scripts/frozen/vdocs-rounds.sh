#!/bin/bash
# vdocs-rounds.sh <rounds> : waits until the costs of every item are worked out and no run has anything left to do, then rounds of 500 lines on that server. Gives up when that takes over 50 minutes
cd /home/claude/acc/s2; export O=http://localhost:8140 DB=vdocs; q(){ psql -h localhost -p 5433 -U postgres vdocs -Atc "$1"; }
done_(){ [ "$(q "select count(*) from erp_item_cost where valued_through is null")" = 0 ] && [ "$(q "select status='success' and duration_ms<60000 from sys_job_run where job_name='erp_work_out_costs' order by started_at desc limit 1")" = t ]; }
for i in $(seq 300); do done_ && break; sleep 10; done; done_ || { echo "NOT DONE at $(date -u +%T): nothing is measured"; exit 1; }
echo "every item is valued at $(date -u +%T)"; q "select started_at::timestamp(0),status,duration_ms::int from sys_job_run where job_name='erp_work_out_costs' and started_at>='2026-12-27 13:10' order by 1"
SIZE=20 R=1 FROM=1000 node speed.mjs orders >/dev/null
for r in $(seq ${1:-8}); do echo "== round $r from $(date -u +%T)"; SIZE=500 R=1 FROM=$((200000+r*5000)) node speed.mjs orders | grep "target [0-9]\|NOT"; echo "to $(date -u +%T)"; done
q "select 'job '||started_at::timestamp(0),status,duration_ms::int from sys_job_run where job_name='erp_work_out_costs' order by started_at desc limit 5"
q "select 'posted '||k,made::timestamp(0) from (select 'receipt' k,created_at made from erp_purchase_receipt where kind='receipt' union all select 'delivery',created_at from erp_delivery where kind='delivery') x where made>now()-interval '30 min' order by 2"
