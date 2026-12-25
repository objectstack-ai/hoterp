#!/bin/bash
# #319: a hundred changed lines in one save, on the screen, before (6a6c28e2) and after (8206a8eb), in turns
cd /home/user/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000
up() { curl -sf localhost:$3/api/v1/health >/dev/null || (setsid ./serve-$1.sh $2 $3 > out/serve-$3.log 2>&1 &); for i in $(seq 60); do curl -sf localhost:$3/api/v1/health >/dev/null && break; sleep 1; done; }
up r8 hb 8151; up mn ha 8152; for d in hb:8151 ha:8152; do O=http://localhost:${d#*:} DB=${d%:*} node s2/hundred-data.mjs; done
for k in so po; do for d in hb:8151 ha:8152; do w=$([ $k = so ] && echo sara || echo paul); echo "== $k $([ ${d%:*} = hb ] && echo before || echo after)"; DB=${d%:*} KIND=$k B=http://localhost:${d#*:} T=290 ./uis.sh hn$k-${d%:*}$w s2/hundred.js; done; done; echo END
