#!/bin/bash
# w.sh <day> <who[-phone]> <step> : one step of the two weeks, on that day (-13 to 0). LOC=zh-CN for Chinese
echo $(($1*86400000)) > co.off; sleep .5; WHO=${2%%-*} ZONE=America/New_York B=http://localhost:8136 DB=co STEP=$3 EXTRA_JS=walk-lib.js ./u.sh co${LOC:+$LOC}-$2 ${W:-walk.js} | tee -a out/03-two-weeks.txt
