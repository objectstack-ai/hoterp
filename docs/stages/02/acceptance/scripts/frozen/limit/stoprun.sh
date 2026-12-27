#!/bin/bash
# stoprun.sh <serve script> <name> <share> <rounds> : a fresh copy, a server, stop.mjs
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"; kill $(pgrep -f "run.js serve") 2>/dev/null; sleep 3; $P -qc "drop database if exists vrun with (force)" -c "create database vrun owner objectstack template vn strategy file_copy"; rm -f tmp/r24-vrun.json; cp out/tokens-vn.json out/tokens-vrun.json; echo 0 > tmp/clk24
(setsid ./$1 vrun 8150 > out/serve-8150.log 2>&1 &); until curl -sf localhost:8150/api/v1/health >/dev/null; do sleep 0.3; done; sleep 20; cd q24; echo "==== $2"; PID=$(pgrep -f "run.js serve") PORT_=8150 DB=vrun node stop.mjs $3 $4 2>&1
