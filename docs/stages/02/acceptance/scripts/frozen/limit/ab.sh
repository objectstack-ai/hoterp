#!/bin/bash
# ab.sh <serve-x.sh> <db> <port> <from> <rounds> <file> : rounds of 500 lines on a server that is running, then what the costing job did meanwhile
cd /home/claude/acc/s2; export O=http://localhost:$3 DB=$2; echo "== $1 on $2 from $(date -u +%T)"; B=$(date -u '+%F %T')
SIZE=20 R=1 FROM=$4 node speed.mjs orders >/dev/null
for r in $(seq $5); do x=$(SIZE=500 R=1 FROM=$(($4+r*3000)) node speed.mjs orders); g() { echo "$x" | grep "^$1" | grep -o "[0-9]* *ms" | grep -o "[0-9]*"; }; echo "$(date -u +%T) round $r | confirm $(g 'Confirm a sales') | delivery $(g 'Post a delivery') | return $(g 'Post a return') | confirm again $(g 'Confirm again') | purchase order $(g 'Confirm a purchase') | receipt $(g 'Post a receipt')$(echo "$x" | grep 'NOT OK' | head -1)"; done
psql -h localhost -p 5433 -U postgres $2 -Atc "select 'job '||started_at::timestamp(0)||' '||status||' '||coalesce(duration_ms::int,0)||' ms' from sys_job_run where job_name='erp_work_out_costs' and coalesce(completed_at,now())>'$B' order by started_at"
