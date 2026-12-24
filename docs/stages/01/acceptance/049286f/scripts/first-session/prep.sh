#!/bin/bash
# prep.sh <commit> : builds that commit in fin/ (dist copied to srv/fin). fresh.sh <db> <port> [from] : a database, empty or a copy of an old one, and a server on it
set -e; cd /home/user/acc; [ -d fin ] || git clone -q /home/user/hoterp fin; git -C /home/user/hoterp fetch -q origin main; cd fin; git fetch -q /home/user/hoterp "refs/remotes/origin/main"; git checkout -q --detach ${1:-FETCH_HEAD}; git log -1 --format='%H %s'
pnpm install --frozen-lockfile --prefer-offline 2>&1 | tail -2; pnpm build 2>&1 | tail -5; mkdir -p ../srv/fin; cp dist/objectstack.json ../srv/fin/; ls -l ../srv/fin
