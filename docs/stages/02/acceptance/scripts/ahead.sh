#!/bin/bash
# ahead.sh <db> <port> : needs the package faketime. starts the server again with its clock 35 s before the next full hour (by the clock it had), and returns when the hourly check has run
cd /home/user/acc; mkdir -p out; F=out/ahead-$1; off=$(cat $F 2>/dev/null || echo 0); now=$(( $(date +%s) + off )); next=$(( (now/3600+1)*3600 )); off=$(( off + next - 35 - now )); echo $off > $F
q() { psql -h localhost -p 5433 -U postgres $1 -Atc "select count(*) from sys_job_run where job_name='erp_check_reorder_levels' and status='success' and completed_at is not null"; }
n=$(q $1); pkill -f "start --port $2( |\$)"; sleep 1
sed 's#exec env -i#exec env -i LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="+'$off's" FAKETIME_DONT_FAKE_MONOTONIC=1 TZ=UTC#' ${SERVE:-serve-fin.sh} > /tmp/serve-ahead-$1.sh; chmod +x /tmp/serve-ahead-$1.sh
(setsid /tmp/serve-ahead-$1.sh $1 $2 >> out/serve-$2.log 2>&1 &); for i in $(seq 900); do sleep 1; [ "$(q $1)" -gt $n ] && break; done; [ "$(q $1)" -gt $n ] || { echo "no run"; exit 1; }; sleep 2; echo "checked at $(date -u -d @$(( $(date +%s)+off )) +%T) by the server's clock"
