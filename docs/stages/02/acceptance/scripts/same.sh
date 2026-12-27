#!/bin/bash
# four scripts, an example begun every 4 s (own: 8 s) in each. $1 port $2 database $3 tag
cd /home/user/acc/s2; export NODE_OPTIONS=--import=/home/user/acc/s2/wrap.mjs REQLOG=/home/user/acc/out/req-$3.txt O=http://localhost:$1 DB=$2 JOB=on JOBWAIT=60 HOUR=on; i=0; for f in own e1 e2 e3; do i=$((i+1)); (PRE=${i}$3 setsid node $f.mjs > ../out/z-$3-$f.txt 2>&1 &); done
