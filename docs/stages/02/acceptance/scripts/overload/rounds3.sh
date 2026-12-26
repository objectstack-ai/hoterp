#!/bin/bash
cd /home/user/acc
for x in "pq k1" "old k2" "pq k3" "old k4" "pq k5" "old k6" "pq k7" "pq k8"; do ./round.sh $x >> rounds/out3.txt 2>&1; done
echo END3 >> rounds/log.txt
