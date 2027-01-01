#!/bin/bash
# speedjob.sh <name> : only the job part of speedshort.sh
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; Q="psql -h localhost -p 5433 -U postgres"; n=$1
# on a copy of its own, because the closings above refuse the added cost; here a job is always running, so quiet() would wait until it gives up
BUILD=fast bash m/serve.sh sj 8101 volv >/dev/null; for i in $(seq 60); do sleep 6; [ "$($Q sj -Atc "select count(*) from sys_job_run where job_name='erp_work_out_costs' and status='success' and started_at>now()-interval '30 seconds' and duration_ms<5000")" -ge 3 ] && break; done; ROUNDS=1 PORT_=8101 DB=sj timeout 900 node m/speed4.mjs job > out/short-$n-job.txt 2>&1; kill -- -$(cat tmp/8101.pid)
grep -hE "target|the run of the job|DIFF|STOPPED|Error" out/short-$n-*.txt | cut -c1-230
