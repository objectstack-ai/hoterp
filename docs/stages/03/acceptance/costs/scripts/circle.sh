#!/bin/bash
# circle.sh <port> <orders> <products> : products that are in stock and have their cost; then the finished orders that make them all from each other
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH MAINWH; d=ci$2-$3; Q="psql -h localhost -p 5433 -U postgres $d -At"
psql -h localhost -p 5433 -U postgres -qc "drop database if exists \"$d\" with (force)" -c "create database \"$d\" owner objectstack template base" 2>/dev/null; cp out/tokens-base.json out/tokens-$d.json
DB=$d PHASE=items node x/circle.ts $2 $3 10 -1 || exit 1; MAINWH=$($Q -c "select id from erp_warehouse limit 1"); BUILD=fast bash m/serve.sh $d $1 >/dev/null
for i in $(seq 60); do sleep 3; [ "$($Q -c "select count(*) from erp_item_cost where valued_through is not null")" -ge "$3" ] && break; done; sleep 5
echo "== before the orders"; PORT_=$1 DB=$d SELL=1 MS=12000 node x/circle-see.mjs p0
DB=$d PHASE=orders node x/circle.ts $2 $3 10 -1; T=$(date +%s); while [ $(($(date +%s)-T)) -lt ${SECS:-240} ]; do sleep 5; w=$($Q -c "select count(*) from erp_work_order_cost where looked_at is not null and in_progress is null"); [ "$w" -ge "$2" ] && break; done
echo "== after the orders, $(($(date +%s)-T)) s: $w of $2 orders worked out"; sleep 20; PORT_=$1 DB=$d node x/circle-see.mjs p0
echo "== 4 more sold"; PORT_=$1 DB=$d SELL=1 MS=40000 node x/circle-see.mjs p0
PORT_=$1 DB=$d MS=60000 node x/beside.mjs; $Q -F' ' -c "select started_at::time(0),round(duration_ms/1000.0,1),status,left(error,60) from sys_job_run where job_name='erp_work_out_costs' and started_at>to_timestamp($T-5) and (duration_ms is null or duration_ms>2000 or status<>'success') order by 1"
[ -z "$KEEP" ] && kill -- -$(cat tmp/$1.pid)
