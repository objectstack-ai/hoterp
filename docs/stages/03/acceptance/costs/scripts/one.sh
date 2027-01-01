#!/bin/bash
# one.sh <db> <port> <script…> : one script on a fresh company
cd /home/claude/acc; BUILD=${B:-fast} bash ${SRV:-m/serve.sh} $1 $2 base >/dev/null; d=$1 p=$2; shift 2; PORT_=$p DB=$d timeout 3000 node ${DIR:-m}/$* >out/f-$d.log 2>&1; echo "$d: $(tail -1 out/f-$d.log | cut -c1-160)"; kill -- -$(cat tmp/$p.pid)
