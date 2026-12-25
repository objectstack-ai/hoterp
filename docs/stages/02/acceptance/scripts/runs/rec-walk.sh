#!/bin/bash
# check 1 on c3: two weeks at Cove Joinery, each person with a browser of their own
cd /home/user/acc; export DB=c3 O=http://localhost:8142 B=http://localhost:8142 T=280; node s2/walk-data.mjs
st() { p=$1; s=$2; shift 2; echo "=== $s $* ($p)"; env STEP=$s "$@" ./uis.sh wa-$p s2/walk.js 2>&1; }
st sara sell; st paul low; st paul low2; st paul buyfor
st cody deliver DAY=-11 'QTY={"0":"4","1":"1","2":"1.5"}'; st cody receive FROM=IRON DAY=-9; st cody receive FROM=JOIN DAY=-9
st cody-phone deliver DAY=-8 'QTY={"0":"6"}'; st cody deliver DAY=-5
st sara back; st cody postback; st paul tosupplier; st martin postsupplier; st sara end; st cody clerkprints; st sara lists; st paul lists WHO=paul.wick; st cody-phone lists WHO=cody.marsh; st martin lists WHO=martin.voss
