#!/bin/bash
# miss7.sh <at once> <first port> <cases> : each case of miss7.mjs on a company of its own
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; W=$1; p=$2; shift 2; printf '%s\n' "$@" > tmp/m7q; exec 9<tmp/m7q
for i in $(seq $W); do ( while read -r x <&9; do BUILD=fast bash m/serve.sh m7-$x $((p+i)) base >/dev/null && PORT_=$((p+i)) DB=m7-$x timeout 1500 node x/miss7.mjs $x > out/m7-$x.log 2>&1; kill -- -$(cat tmp/$((p+i)).pid); sleep 1; done ) & done; wait
