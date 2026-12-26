#!/bin/bash
# again.sh : the examples and the nights once more, on the main of that moment (ART names its build)
cd /home/claude/acc; export ART=/home/claude/acc/app2/dist/objectstack.json; T0=2026-12-26T04:00:30Z
s/serve.sh mplan 8101 $T0 & s/serve.sh mout 8102 & FT=1 s/serve.sh mdays 8103 $T0 & FT=1 s/serve.sh mweek 8104 $T0 & wait
for x in "8101 mplan" "8102 mout" "8103 mdays" "8104 mweek"; do node s/setup.mjs $x | tail -1 & done; wait; export TODAY=2026-12-26
(DB=mplan PORT_=8101 OUT=m-planning.txt timeout 500 node s/plan-ex.mjs > tmp/m1 2>&1) & (DB=mout PORT_=8102 OUT=m-outside.txt timeout 500 node s/out-ex.mjs > tmp/m2 2>&1; DB=mout PORT_=8102 OUT=m-reserving.txt timeout 200 node s/days-ex.mjs res > tmp/m4 2>&1) & (FT=1 DB=mdays PORT_=8103 OUT=m-over-days.txt timeout 500 node s/days-ex.mjs > tmp/m3 2>&1) & (FT=1 NIGHTS=7 DB=mweek PORT_=8104 timeout 700 node s/week.mjs > tmp/m5 2>&1) & wait; echo finished > tmp/m-done
