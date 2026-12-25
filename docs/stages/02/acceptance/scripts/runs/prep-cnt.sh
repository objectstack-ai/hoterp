#!/bin/bash
# prep.sh <commit> : builds that commit in fin/ (dist copied to srv/cnt). fresh.sh <db> <port> [from] : a database, empty or a copy of an old one, and a server on it
set -e; cd /home/user/acc/cnt; git checkout -q --detach $1; git log -1 --format="%H %s"
pnpm install --frozen-lockfile --prefer-offline 2>&1 | tail -2; pnpm build 2>&1 | tail -5; mkdir -p ../srv/cnt; cp dist/objectstack.json ../srv/cnt/; ls -l ../srv/cnt
