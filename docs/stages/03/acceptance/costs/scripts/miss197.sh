#!/bin/bash
# miss197.sh <port> : EX-03-197, a statement 31 days later: the clock of server and script stands 31 days back first, then at today
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; CK=$PWD/tmp/clk-197; echo -2678400000 > $CK; CLK=1 CLOCK_FILE=$CK BUILD=fast bash m/serve.sh m7-197 $1 base >/dev/null; PORT_=$1 DB=m7-197 CLOCK_FILE=$CK NODE_OPTIONS="--require $PWD/m/clockfile.cjs" node x/miss7.mjs 197day
echo "{}" > out/tokens-m7-197.json; psql -h localhost -p 5433 -U postgres m7-197 -Atc "select count(*) from erp_statement"; BUILD=fast bash m/serve.sh m7-197 $1 >/dev/null; PORT_=$1 DB=m7-197 node x/miss7.mjs 197; kill -- -$(cat tmp/$1.pid)
