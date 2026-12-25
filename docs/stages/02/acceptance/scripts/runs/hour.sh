#!/bin/bash
# after the full hour: the jobs of c9, and what waits for them
cd /home/user/acc; P="$(ls /usr/lib/postgresql/*/bin/psql|tail -1) -h localhost -p 5433 -U postgres"
$P c9 -c "select job_name,started_at,status,round(duration_ms) ms,left(error,90) error from sys_job_run order by started_at" > rec/c9-jobs.txt
$P c9 -c "select minimum,projected_quantity,usable_quantity,low from erp_reorder_level" >> rec/c9-jobs.txt 2>&1
tail -14 rec/c9-jobs.txt
