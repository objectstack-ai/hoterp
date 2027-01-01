#!/bin/bash
# speedall.sh : everything about speed after sealall.sh, one thing at a time, alone on the machine; out/sp-*.txt, out/ten-new*.txt
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; Q="psql -h localhost -p 5433 -U postgres"; rm -f out/speedall.end out/sp-*.txt out/ten-new*.txt
while [ ! -f out/sealall.end ]; do sleep 3; done
quiet() { sleep ${2:-150}; for i in $(seq 200); do r=$($Q $1 -Atc "select count(*) from sys_job_run where status='running' and started_at>now()-interval '12 minutes'"); [ "$r" = 0 ] && break; sleep 5; done; }
dn() { kill -- -$(cat tmp/$1.pid) 2>/dev/null; sleep 3; }
# the volume of 1,000,000 rows, every item valued
BUILD=real bash m/serve.sh sp 8101 volv >/dev/null; $Q sp -qc "vacuum analyze"; quiet sp 240
PORT_=8101 DB=sp timeout 900 node m/speed4.mjs looks > out/sp-looks.txt 2>&1; PORT_=8101 DB=sp timeout 900 node m/speed4.mjs month > out/sp-month.txt 2>&1
PORT_=8101 DB=sp timeout 1500 node m/speed.mjs > out/sp-bills.txt 2>&1; dn 8101
BUILD=fast bash m/serve.sh sp 8101 >/dev/null; quiet sp 60; PORT_=8101 DB=sp timeout 1500 node m/speed4.mjs job > out/sp-job.txt 2>&1; dn 8101
# ten years
$Q ten -Atc 'select 1' >/dev/null; $Q -qc 'drop database if exists tenn with (force)' -c 'create database tenn owner objectstack template ten strategy file_copy'; cp out/tokens-ten.json out/tokens-tenn.json; $Q tenn -qc 'delete from erp_accounts_closing' -c 'delete from erp_stock_closing'; BUILD=real bash m/serve.sh tenn 8101 >/dev/null; quiet tenn 240; PORT_=8101 DB=tenn timeout 1500 node m/ten.mjs > out/ten-new.txt 2>&1; PORT_=8101 DB=tenn timeout 600 node m/ten2.mjs > out/ten-new2.txt 2>&1; dn 8101; $Q -qc "drop database tenn with (force)"
echo end > out/speedall.end
