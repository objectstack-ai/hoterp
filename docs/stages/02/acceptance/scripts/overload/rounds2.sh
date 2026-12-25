#!/bin/bash
cd /home/user/acc
for x in "af h1" "old h2" "af h3" "old h4" "af h5" "old h6" "af h7" "af h8"; do ./round.sh $x >> rounds/out2.txt 2>&1; done
echo END2 >> rounds/log.txt
