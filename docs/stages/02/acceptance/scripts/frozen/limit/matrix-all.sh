#!/bin/bash
cd /home/claude/acc; while pgrep -f "^/bin/bash q24/n24-cause.sh|^bash -c while pgrep" >/dev/null; do sleep 1; done; q24/mkvn3-end.sh > out/mkvn3.log; grep -q READY out/mkvn3.log || exit; O=rec/r1/matrix.txt; : > $O
m() { q24/matrix.sh "$@" >> $O 2>&1; }; N2="serve-clk.sh" N4="serve-clk-24.sh"
m $N2 "Node 22.24" vs3 "wait=15 i500 seal i500 p500 d500"
export EXTRA=OS_SANDBOX_WALL_CEILING_MS=120000; m $N2 "Node 22.24, OS_SANDBOX_WALL_CEILING_MS=120000" vn3 "wait=15 i500 seal i500 i500"; unset EXTRA
m $N2 "Node 22.24" vn3 "wait=15 i500 seal p500 d500 i300"
m $N2 "Node 22.24" vn3 "wait=15 i500 seal d500 p500 i200"
m $N2 "Node 22.24" vn3 "wait=15 i500 seal i300 i200"
m $N4 "Node 24.24" vs3 "wait=15 i500 seal i500 p500 d500"
m $N4 "Node 24.24" vn3 "wait=15 i500 seal p500 d500 i300"
m $N2 "Node 22.24" vs3 "wait=15 i500 seal i500 p500 d500"
echo ENDM >> $O
