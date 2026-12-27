#!/bin/bash
# serve.sh <db> <port> : like Dockerfile + compose, without Docker
cd /home/claude/acc/srv/fin
exec env -i NODE_USE_ENV_PROXY=0 PATH=$PATH HOME=/home/claude/acc/srv NODE_ENV=production ${CLK:+CLOCK_FILE=$CLK NODE_OPTIONS="--require=/home/claude/acc/clockfile.cjs"} OS_HOME=/home/claude/acc/srv/home-$2 OS_ARTIFACT_PATH=${ART:-/home/claude/acc/srv/fin/objectstack.json} OS_PORT=$2 \
 OS_DATABASE_URL=postgres://objectstack:x@localhost:5433/$1 OS_AUTH_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa OS_SECRET_KEY=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb \
 OS_BASE_URL=http://localhost:$2 OS_AUTOMATION_SCHEDULED_WORK_ENABLED=${SCHED:-true} OS_AUTH_RATE_LIMIT_MAX=1000 ${EXTRA} /home/claude/acc/fin/node_modules/.bin/os start --port $2
