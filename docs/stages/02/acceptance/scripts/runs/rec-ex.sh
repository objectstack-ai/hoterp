#!/bin/bash
# the counted run of the examples on c1: those without the job one after another, then those that wait for it, begun after a tick
cd /home/user/acc/s2; export O=http://localhost:8140 DB=c1; for f in e1 e2 e3; do PRE=N node $f.mjs $(cat /tmp/$f.no) > ../rec/$f-a.txt 2>&1; done
tick() { sleep $(( (600 - $(date +%s) % 600) % 600 + 65 )); }; export JOB=on JOBWAIT=60 HOUR=on
tick; (PRE=1Q node own.mjs > ../rec/own.txt 2>&1 &); tick; (PRE=2Q node e1.mjs $(cat /tmp/e1.job) > ../rec/e1-j.txt 2>&1 &); (PRE=3Q node e2.mjs $(cat /tmp/e2.job) > ../rec/e2-j.txt 2>&1 &); tick; (PRE=4Q node e3.mjs $(cat /tmp/e3.job) > ../rec/e3-j.txt 2>&1 &)
