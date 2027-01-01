#!/bin/bash
# mo.sh <port> <orders> <products> <materials> [share] : such a company from the first start of the server on, until all orders are worked out or SECS (default 560) are over
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; d=mo$2-$3-${5:-0}; Q="psql -h localhost -p 5433 -U postgres $d -At"
psql -h localhost -p 5433 -U postgres -qc "drop database if exists \"$d\" with (force)" -c "create database \"$d\" owner objectstack template base" 2>/dev/null; cp out/tokens-base.json out/tokens-$d.json
DB=$d node x/manyorders.ts $2 $3 $4 $5 || exit 1; BUILD=fast bash m/serve.sh $d $1 >/dev/null; T=$(date +%s)
while [ $(($(date +%s)-T)) -lt ${SECS:-560} ]; do sleep 5; w=$($Q -c "select count(*) from erp_work_order_cost where looked_at is not null and in_progress is null"); [ "$w" -ge "$2" ] && break; done
echo "$d: $w of $2 worked out after $(($(date +%s)-T)) s; items valued $($Q -c "select count(*) from erp_item_cost where valued_through is not null") of $(($3+$4))"; $Q -F' ' -c "select started_at::time(0),round(duration_ms/1000.0,1),status,left(error,80) from sys_job_run where job_name='erp_work_out_costs' and started_at>to_timestamp($T-60) and (duration_ms is null or duration_ms>3000 or status<>'success') order by 1"
