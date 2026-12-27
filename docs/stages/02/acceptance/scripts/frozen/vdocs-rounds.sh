#!/bin/bash
# vdocs-rounds.sh : waits until the costs of every item are worked out, then rounds of 500 lines on that server, then two with the job made busy again
cd /home/claude/acc/s2; export O=http://localhost:8140 DB=vdocs; q(){ psql -h localhost -p 5433 -U postgres vdocs -Atc "$1"; }
for i in $(seq 200); do [ "$(q "select count(*) from erp_item_cost where valued_through is null")" = 0 ] && [ "$(q "select count(*) from sys_job_run where job_name='erp_work_out_costs' and status='running'")" = 0 ] && ! pgrep -f "node menus.cjs" >/dev/null && break; sleep 10; done
echo "every item is valued at $(date -u +%T)"; q "select started_at::timestamp(0),status,duration_ms::int from sys_job_run where job_name='erp_work_out_costs' order by 1 desc limit 5"
SIZE=20 R=1 FROM=1000 node speed.mjs orders >/dev/null
for r in $(seq ${ROUNDS:-8}); do echo "== round $r from $(date -u +%T)"; SIZE=500 R=1 FROM=$((100000+r*5000)) node speed.mjs orders | grep "target [0-9]\|NOT"; echo "to $(date -u +%T)"; done
q "select 'job '||started_at::timestamp(0),status,duration_ms::int from sys_job_run where job_name='erp_work_out_costs' order by 1 desc limit 6"
q "select 'posted '||k,made::timestamp(0) from (select 'receipt' k,created_at made from erp_purchase_receipt where kind='receipt' union all select 'delivery',created_at from erp_delivery where kind='delivery') x where made>now()-interval '40 min' order by 2"
