#!/bin/bash
# par.sh <script> <n> <out> [db port] : a script of examples in n shares at the same time
n=$2; for i in $(seq 0 $((n-1))); do PRE=$(printf "\x$(printf %x $((71+i)))") SHARD=$i/$n node $1.mjs > out/.$3-$i & done; wait; cat $(for i in $(seq 0 $((n-1))); do echo out/.$3-$i; done) > out/$3.txt; echo "$3: ok $(grep -c '^  ok ' out/$3.txt), DIFF $(grep -c '^  DIFF' out/$3.txt)"; grep -E '^EX|^NEW|^  DIFF' -A1 out/$3.txt | grep -B1 -A1 DIFF
