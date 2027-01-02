#!/bin/bash
# big.sh <db> <port> <rows> [wait s] : big.py on a fresh company (BUILD=real runs the job every 10 minutes)
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH; BUILD=${BUILD:-fast} bash m/serve.sh $1 $2 base >/dev/null; PORT_=$2 DB=$1 node m/onlymain.mjs >/dev/null; python3 m/big.py "$@" > out/$1.txt 2>&1; kill -- -$(cat tmp/$2.pid); echo "== $*"; cat out/$1.txt
