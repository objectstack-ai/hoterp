#!/bin/bash
# the examples once more on main 0dd21cdc (database g1). Those that need the hourly check run apart, on g3 with the clock set ahead
cd /home/user/acc/s2; export O=http://localhost:8140 DB=g1; strip() { tr ',' '\n' < /tmp/$1.job | grep -vxE "75|82|90|94" | paste -sd,; }
(for f in e1 e2 e3; do PRE=N node $f.mjs $(cat /tmp/$f.no) > ../rec2/$f-a.txt 2>&1; done; echo done > ../rec2/a.done) &
sleep $(( (600 - $(date +%s) % 600) % 600 + 65 )); export JOB=on JOBWAIT=60
(PRE=1Q node own.mjs ABCDEFHIJKL > ../rec2/own.txt 2>&1 &); for f in e1 e2 e3; do (PRE=${f}Q node $f.mjs $(strip $f) > ../rec2/$f-j.txt 2>&1 &); done
