#!/bin/bash
# start634.sh <template> <HH:MM of the server's clock> <name> <order of the presses> : a fresh copy of the volume, a start, and the presses of after634.mjs from the first answer on
cd /home/claude/acc; P="psql -h localhost -p 5433 -U postgres"; [ -f tmp/8103.pid ] && kill -- -$(cat tmp/8103.pid) 2>/dev/null && sleep 4
$P -qc "drop database if exists run6 with (force)" -c "create database run6 owner objectstack template $1"; echo $(( ($(date -d "$(date +%F) $2" +%s)-$(date +%s))*1000 )) > tmp/clk; : > /tmp/pg.log
CLK=/home/claude/acc/tmp/clk ./serve.sh run6 8103 >/dev/null; date +%s%3N > /tmp/first; echo "clock at the first answer: $(date -d @$(( ($(date +%s%3N)+$(cat tmp/clk))/1000 )) +%T)"; cp out/tokens-vol2.json out/tokens-run6.json
OUT=/tmp/a634-$3.json PORT_=8103 DB=run6 timeout 280 node q/after634.mjs "$4"; node q/passes634.cjs /tmp/a634-$3.json | tee /tmp/a634-$3.txt
