#!/bin/bash
# made.sh <port> : everything about what a product and outside work cost, one after the other; lines go to out/made.log
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; p=$1; : > out/made.log; P=$(grep -o "^E\['0[45]-[^']*'\]" m/v6.mjs | sed "s/E\['//;s/'\]//" | tr '\n' ' ')
{ bash m/one.sh m6 $p v6.mjs $P; bash m/one.sh m5 $p v5.mjs R,S,T,U; for x in Q 55a 55b 60; do bash m/one.sh m5$x $p v5.mjs $x; done; for w in x y z; do bash m/v7.sh $p $w; done; bash m/one.sh m8 $p v8.mjs; bash m/one.sh mf $p found.mjs
BUILD=fast bash m/serve.sh two $p base >/dev/null; BUILD=fast bash m/serve.sh two $((p+1)) >/dev/null; PORT_=$p DB=two timeout 900 node m/v6.mjs $P > out/f-two.log 2>&1; echo "two servers: $(tail -1 out/f-two.log)"; kill -- -$(cat tmp/$p.pid); kill -- -$(cat tmp/$((p+1)).pid); echo end; } >> out/made.log 2>&1
