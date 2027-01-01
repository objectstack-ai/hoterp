#!/bin/bash
# two.sh <port> : the part of made.sh with two servers on one database, alone, and with more patience: one of two runs of the job may only find the other server at work, so four runs are awaited instead of two
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH JOBS=${JOBS:-4}; p=$1; P=$(grep -o "^E\['0[45]-[^']*'\]" m/v6.mjs | sed "s/E\['//;s/'\]//" | tr '\n' ' ')
BUILD=fast bash m/serve.sh two2 $p base >/dev/null; BUILD=fast bash m/serve.sh two2 $((p+1)) >/dev/null; PORT_=$p DB=two2 timeout 1800 node m/v6.mjs $P > out/f-two2.log 2>&1; echo "two servers: $(tail -1 out/f-two2.log)"; kill -- -$(cat tmp/$p.pid); kill -- -$(cat tmp/$((p+1)).pid)
