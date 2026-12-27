#!/bin/bash
# all4.sh <port> <db> <outdir> : check 4, every example and rule on one installation
export O=http://localhost:$1 DB=$2; D=/home/user/acc/out/$3; mkdir -p $D; cd /home/user/acc/s1
for f in ${FS:-roles old old2 old3 old4 new new2 rules more roles2 exact ex74}; do s=$(date +%s); timeout 900 node $f.mjs > $D/$f.txt 2>&1; echo "$f exit $? $(($(date +%s)-s))s ok=$(grep -c '  ok  ' $D/$f.txt) DIFF=$(grep -c '  DIFF' $D/$f.txt)"; done; echo ALLDONE
