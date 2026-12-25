#!/bin/bash
cd /home/user/acc
for x in "rep m1" "old m2" "rep m3" "fin m4" "rep m5" "old m6"; do ./round.sh $x >> rounds/out.txt 2>&1; done
echo END >> rounds/log.txt
