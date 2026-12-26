#!/bin/bash
# races.sh <db:port:part> ... : parts of race.mjs side by side, each on a server of its own
for x in "$@"; do IFS=: read db port part <<<"$x"; (DB=$db PORT_=$port TODAY=2026-12-26 OUT=06-$part.txt SEED=$((RANDOM*7919+40000000)) timeout 280 node /home/claude/acc/s/race.mjs $part > /home/claude/acc/tmp/r/$part 2>&1) & done; wait
