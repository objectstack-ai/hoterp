#!/bin/bash
# ups.sh <port> : the updates from 0.3.0 (up5, up1_old) and straight from 0.2.0 (u20), each on a copy
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; p=$1; : > out/ups.log
go(){ BUILD=fast bash m/serve.sh $1 $p $2 >/dev/null; sleep 25; node m/same.mjs $2 $1 > out/same-$1.txt 2>&1; echo "$1 same: $(tail -2 out/same-$1.txt | cut -c1-300)" >> out/ups.log; FROM=$4 PORT_=$p DB=$1 timeout 900 node m/$3.mjs > out/f-$1.log 2>&1; echo "$1: $(tail -1 out/f-$1.log | cut -c1-200)" >> out/ups.log; kill -- -$(cat tmp/$p.pid); }
go up5n up5 upcheck5 up5; go up1n up1_old upcheck3 up1; go u20n u20 upcheck2 up20; echo end >> out/ups.log
