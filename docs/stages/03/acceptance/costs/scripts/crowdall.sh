#!/bin/bash
# crowdall.sh : forty people at once, without a pause and with pauses, then whether costs, margins, the closing and the export agree; in a new company, and on the volume of 1,000,000 ledger rows
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; rm -f out/crowdall.end out/crowd-*.txt; Q="psql -h localhost -p 5433 -U postgres"
r() { local db=$1 t=$2; BUILD=real bash m/serve.sh $db 8101 $t >/dev/null; [ "$($Q $db -Atc "select count(*) from sys_user where email like 'crowd%'")" -lt 40 ] && node m/crowdpeople.mjs 8101 $db; sleep 120
 PORT_=8101 DB=$db timeout 400 node m/crowd.mjs > out/crowd-$db-1.txt 2>&1; PORT_=8101 DB=$db MS=60000 PAUSE=20000 timeout 400 node m/crowd.mjs > out/crowd-$db-2.txt 2>&1
 grep -c ' 500 \| 50[0-9] ' tmp/8101.log > out/crowd-$db-500.txt
 BUILD=fast bash m/serve.sh $db 8101 >/dev/null; PORT_=8101 DB=$db timeout 900 node m/crowdcost.mjs > out/crowd-$db-3.txt 2>&1; kill -- -$(cat tmp/8101.pid); sleep 3; }
r cr base; $Q -qc "drop database if exists sj with (force)"; r crv volv; echo end > out/crowdall.end
