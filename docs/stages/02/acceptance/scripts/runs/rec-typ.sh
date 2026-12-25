#!/bin/bash
# each person with a browser of their own
export DB=c2 O=http://localhost:8141 B=http://localhost:8141 T=240
cd /home/user/acc; for t in E Q; do node s2/data-ui.mjs $t >/dev/null; r=$(node s2/typing-data.mjs $t); echo "$r"; SO=$(echo "$r" | awk 'NR==1{print $3}'); PO=$(echo "$r" | awk 'NR==1{print $4}'); for k in so:sara po:paul delivery:cody receipt:cody movement:cody count:cody; do KIND=${k%:*} TAG=$t SO=$SO PO=$PO ./uis.sh ty-${k#*:}$([ $t = Q ] && echo -phone) s2/typing.js 2>&1; done; done
