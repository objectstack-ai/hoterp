#!/bin/bash
# check 8 on c6: open orders brought over as the manual page leads
cd /home/user/acc; export DB=c6 O=http://localhost:8145 B=http://localhost:8145 T=590
r() { echo "=== $1 $2"; KIND=$1 STEP=$2 ./uis.sh oo-$1 s2/oo.js 2>&1; }
r so orders; r po orders; r so lines; r po lines; node s2/oo-check.mjs lines; r so confirm; r po confirm; date -u; node s2/oo-check.mjs stock; sleep $(( (600 - $(date +%s) % 600) % 600 + 60 )); date -u; node s2/oo-check.mjs share
