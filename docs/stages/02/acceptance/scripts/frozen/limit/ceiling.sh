#!/bin/bash
# ceiling.sh : the slowest moment twice more, with the higher limit
cd /home/claude/acc; export EXTRA=OS_SANDBOX_WALL_CEILING_MS=120000; for i in 1 2; do q24/matrix.sh serve-clk.sh "Node 22.24, OS_SANDBOX_WALL_CEILING_MS=120000" vn3 "wait=15 i500 seal i500 d500"; done > rec/r1/matrix-ceiling.txt 2>&1; echo ENDC >> rec/r1/matrix-ceiling.txt
