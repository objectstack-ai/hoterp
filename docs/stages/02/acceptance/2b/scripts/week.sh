#!/bin/bash
# week.sh : the week on a fresh installation, each person with a browser of their own. Needs what ../../scripts/README.md sets up in /home/user/acc
cd /home/user/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000; rm -f out/tokens-${1:-wk}.json; export DB=${1:-wk} P=${2:-8087}; export O=http://localhost:$P B=http://localhost:$P T=90
./fresh.sh $DB $P && node setup-s2.mjs $O $DB && node s2/week-data.mjs && node s2/clamp.mjs
st() { p=$1; s=$2; w=$3; shift 3; echo; echo "=== $s: $w $* $([[ $p == *phone ]] && echo '(phone)')"; env STEP=$s WHO=$w "$@" ./uis.sh k-$DB-$p s2/week.js 2>&1; }
zh="ZH=1 LOC=zh-CN"; rm -rf profiles/k-$DB-*; ./uis.sh k-$DB-warm s2/warm.js
st evan evan evan.park
st cody-phone clerk cody.marsh $zh
st cleo low cleo.finch
st sara sales sara.lane $zh
st evan second evan.park
st pia overview pia.moss $zh
st paul setitem paul.wick
st paul reject paul.wick
st evan bell evan.park
st paul orderall paul.wick
st pia-phone orderall pia.moss $zh FROM=Hill TICK=Sanding,Clamp
st paul confirm paul.wick
st evan2 second evan.park
st paul byhand paul.wick
st paul close paul.wick
st paul print paul.wick
st evan look evan.park
echo; echo "=== import: evan.park"; ./uis.sh k-$DB-evan s2/import.js; echo; echo "=== picker: paul.wick"; ./uis.sh k-$DB-paul s2/picker.js; node s2/rqinv.mjs $DB; node s2/inv.mjs $DB
