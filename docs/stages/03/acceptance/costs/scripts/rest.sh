#!/bin/bash
# rest.sh : what all.sh does after the companies of v2, three servers at once
cd /home/claude/acc; . m/co.sh; . tmp/np; export PATH=/opt/node24/bin:$PATH R796=1; : > out/rest.log
( for x in v1 v3 v4; do bash m/one.sh $x 8161 $x.mjs; done >> out/rest.log 2>&1; bash m/one.sh ag 8161 agent4.mjs >> out/rest.log 2>&1; bash m/one.sh e70 8161 ex70.mjs >> out/rest.log 2>&1 ) &
( bash m/reg.sh r1 8171 e1.mjs e2.mjs e3.mjs own.mjs >>out/rest.log 2>&1; bash m/reg.sh r2 8171 e4.mjs e5.mjs roles.mjs >>out/rest.log 2>&1 ) &
( bash m/wk.sh wce 8153 computer en; bash m/wk.sh wcz 8153 computer zh; bash m/wk.sh wpz 8153 phone zh; bash m/wk.sh wpe 8153 phone en ) >> out/rest.log 2>&1 & wait; echo end >> out/rest.log
