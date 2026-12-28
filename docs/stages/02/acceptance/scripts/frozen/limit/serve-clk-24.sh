#!/bin/bash
# serve.sh <db> <port> : like Dockerfile + compose, without Docker
cd /home/user/acc/srv/fin
exec env -i PATH=/home/claude/acc/node24/package/bin:$PATH HOME=/home/user/acc/srv NODE_ENV=production OS_HOME=/home/user/acc/srv/home-$2 OS_ARTIFACT_PATH=${ART:-/home/user/acc/srv/fin/objectstack.json} OS_PORT=$2 \
 OS_DATABASE_URL=postgres://objectstack:x@localhost:5433/$1 OS_AUTH_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa OS_SECRET_KEY=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb \
 OS_BASE_URL=http://localhost:$2 CLOCK_FILE=/home/claude/acc/tmp/clk24 NODE_OPTIONS=--require=/home/claude/acc/clockfile.cjs OS_AUTH_RATE_LIMIT_MAX=1000 OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true ${EXTRA} /home/user/acc/fin/node_modules/.bin/os start --port $2
