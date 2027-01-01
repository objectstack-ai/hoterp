#!/bin/bash
# many.sh <at once> <first port> <names> : the companies of v2.mjs, each on a database of its own; the server is stopped afterwards
. /home/claude/acc/m/co.sh; cd /home/claude/acc; n=$1; p=$2; shift 2; W=$n
one(){ co v2.mjs c_$1 $2 "$1" ; }
co2(){ BUILD=${BUILD-fast} bash m/serve.sh "c_$1" $2 base >/dev/null && PORT_=$2 DB=c_$1 timeout 1500 node m/v2.mjs $1 >out/v2-$1.log 2>&1; kill -- -$(cat tmp/$2.pid); sleep 1; }
printf '%s\n' "$@" > tmp/queue; exec 9<tmp/queue
for i in $(seq $W); do ( while read -r x <&9; do co2 $x $((p+i)); echo "$x: $(tail -1 out/v2-$x.log | cut -c1-200)"; done ) & done; wait
