#!/bin/bash
# late.sh <db> <port> <rows> <add|none> : late.mjs; when it asks for a night, the server goes on with a build whose nightly run comes every 20 s
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; rm -f tmp/night-$1; BUILD=fast bash m/serve.sh $1 $2 base >/dev/null
PORT_=$2 DB=$1 timeout ${LT:-1500} node m/late.mjs $3 $4 > out/late-$1.log 2>&1 & j=$!
while kill -0 $j 2>/dev/null; do if [ -f tmp/night-$1 ]; then sed 's#cp $A/fast.json#cp $A/tmp/fast-night.json#' m/serve.sh > tmp/serve-night-$1.sh; BUILD=fast bash tmp/serve-night-$1.sh $1 $2 >/dev/null; rm -f tmp/night-$1; fi; sleep 1; done; kill -- -$(cat tmp/$2.pid)
