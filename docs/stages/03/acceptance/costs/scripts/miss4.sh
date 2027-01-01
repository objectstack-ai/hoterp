#!/bin/bash
# miss4.sh <port> : miss4.mjs, first two days back and then today
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; CK=$PWD/tmp/clk-miss4; echo -172800000 > $CK; CLK=1 CLOCK_FILE=$CK BUILD=fast bash m/serve.sh ms4 $1 base >/dev/null; PORT_=$1 DB=ms4 CLOCK_FILE=$CK NODE_OPTIONS="--require $PWD/m/clockfile.cjs" node x/miss4.mjs day
BUILD=fast bash m/serve.sh ms4 $1 >/dev/null; PORT_=$1 DB=ms4 node x/miss4.mjs now; kill -- -$(cat tmp/$1.pid)
