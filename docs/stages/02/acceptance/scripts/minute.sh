#!/bin/bash
# minute.sh <fin|was> <db> <port> <runs> : the check of the reorder levels every minute by the real clock, from a copy of the build in which only its schedule is changed
cd /home/user/acc; node -e "const fs=require('fs'),a=JSON.parse(fs.readFileSync('srv/$1/objectstack.json')); a.jobs.find(x=>x.name==='erp_check_reorder_levels').schedule.expression='* * * * *'; fs.writeFileSync('srv/$1/minute.json',JSON.stringify(a))"
T0=$(date -u +'%F %T'); (EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000 ART=/home/user/acc/srv/$1/minute.json setsid ./serve-$1.sh $2 $3 > out/serve-$3.log 2>&1 &)
q(){ psql -h localhost -p 5433 -U postgres $2 -Atc "$1"; }; W="job_name='erp_check_reorder_levels' and started_at>'$T0' and started_at<now() and completed_at is not null"
for i in $(seq 280); do [ "$(q "select count(*) from sys_job_run where $W" $2)" -ge $4 ] && break; sleep 2; done; q "select '$1', to_char(started_at,'HH24:MI:SS'),status,round(duration_ms)||' ms' from sys_job_run where $W order by started_at" $2; pkill -f "start --port $3( |\$)"
