#!/bin/bash
# speedshort.sh <name> : the short round of speed, alone on the machine: looks, the month and two closings, bills of 20 and 100 lines, a payment, the lists, and one run of the job. out/short-<name>-*.txt
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; Q="psql -h localhost -p 5433 -U postgres"; n=$1
quiet() { sleep $1; for i in $(seq 100); do r=$($Q sp -Atc "select count(*) from sys_job_run where status='running' and started_at>now()-interval '12 minutes'"); [ "$r" = 0 ] && break; sleep 5; done; }
BUILD=real bash m/serve.sh sp 8101 volv >/dev/null; $Q sp -qc "vacuum analyze"; quiet 60; git -C app rev-parse --short HEAD
PORT_=8101 DB=sp timeout 600 node m/speed4.mjs looks > out/short-$n-looks.txt 2>&1; PORT_=8101 DB=sp timeout 600 node m/speed4.mjs month > out/short-$n-month.txt 2>&1
PORT_=8101 DB=sp timeout 900 node m/speed.mjs s20 p20 s100 p100 pay lists > out/short-$n-bills.txt 2>&1; kill -- -$(cat tmp/8101.pid); sleep 3
# on a copy of its own, because the closings above refuse the added cost; here a job is always running, so quiet() would wait until it gives up
BUILD=fast bash m/serve.sh sj 8101 volv >/dev/null; for i in $(seq 60); do sleep 6; [ "$($Q sj -Atc "select count(*) from sys_job_run where job_name='erp_work_out_costs' and status='success' and started_at>now()-interval '30 seconds' and duration_ms<5000")" -ge 3 ] && break; done; ROUNDS=1 PORT_=8101 DB=sj timeout 900 node m/speed4.mjs job > out/short-$n-job.txt 2>&1; kill -- -$(cat tmp/8101.pid)
grep -hE "target|the run of the job|DIFF|STOPPED|Error" out/short-$n-*.txt | cut -c1-230
