#!/bin/bash
# func24.sh : the examples of stock, purchasing and sales on Node 24, on three new installations side by side; each answer is held against the one worked out by hand
# not here: the examples that wait for the hourly check (75, 82, 90, 94 and own G)
cd /home/claude/acc; export EXTRA=OS_AUTH_RATE_LIMIT_MAX=1000; R=/home/claude/acc/rec/r1/node24; mkdir -p $R; P="psql -h localhost -p 5433 -U postgres"
up() { $P -qc "drop database if exists $1 with (force)" -c "create database $1 owner objectstack template template0 lc_collate 'en_US.utf8' lc_ctype 'en_US.utf8'"; rm -f out/tokens-$1.json
 (setsid ./serve-fin-24.sh $1 $2 > out/serve-$2.log 2>&1 &); until curl -sf localhost:$2/api/v1/health >/dev/null; do sleep 1; done; node $3 http://localhost:$2 $1 | tail -1; }
up f24a 8160 setup-s2.mjs & up f24b 8161 setup-s2.mjs & up f24c 8162 s1/setup-ex.mjs & wait
for p in $(pgrep -f "run.js serve"); do e=$(readlink /proc/$p/exe); echo "$(tr '\0' '\n' < /proc/$p/environ | grep OS_PORT=) $e $($e --version)"; done > $R/versions.txt
nos() { grep -oE "^EX-02-[0-9]+" rec/r1/$1.txt | sed 's/EX-02-//' | sort -un | paste -sd,; }
A=$(nos e1-a) B=$(nos e2-a) C=$(nos e3-a) AJ=$(nos e1-j) BJ=$(nos e2-j) CJ=$(nos e3-j)
(cd s2; export O=http://localhost:8160 DB=f24a; PRE=N node e1.mjs $A > $R/e1-a.txt 2>&1; PRE=N node e2.mjs $B > $R/e2-a.txt 2>&1; PRE=N node e3.mjs $C > $R/e3-a.txt 2>&1; node leaks.mjs > $R/leaks.txt 2>&1; echo A) &
(cd s2; export O=http://localhost:8161 DB=f24b; node roles.mjs > $R/roles.txt 2>&1; ROUNDS=${ROUNDS:-10} node races.mjs > $R/races.txt 2>&1; echo B) &
(s1/all4.sh 8162 f24c st24 > $R/st.txt 2>&1; echo C) &
wait
# those that wait for the job that shares out free stock, every ten minutes
sleep $(( (600 - $(date +%s) % 600) % 600 + 65 ))
(cd s2; export O=http://localhost:8160 DB=f24a JOB=on JOBWAIT=60; PRE=1Q node own.mjs ABCDEFHIJKL > $R/own.txt 2>&1 & PRE=2Q node e1.mjs $AJ > $R/e1-j.txt 2>&1 & PRE=3Q node e2.mjs $BJ > $R/e2-j.txt 2>&1 & PRE=4Q node e3.mjs $CJ > $R/e3-j.txt 2>&1 & wait)
for d in f24a f24b f24c; do node s2/inv.mjs $d > $R/inv-$d.txt 2>&1; done; echo END24
