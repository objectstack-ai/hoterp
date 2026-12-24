#!/bin/bash
# serve.sh <db> <port> : like Dockerfile + compose, without Docker
cd /home/user/acc/srv/app
exec env -i PATH=$PATH HOME=/home/user/acc/srv NODE_ENV=production OS_HOME=/home/user/acc/srv/home-$2 OS_ARTIFACT_PATH=${ART:-/home/user/acc/srv/app/objectstack.json} OS_PORT=$2 \
 OS_DATABASE_URL=postgres://objectstack:x@localhost:5433/$1 OS_AUTH_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa OS_SECRET_KEY=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb \
 OS_BASE_URL=http://localhost:$2 OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true ${EXTRA} /home/user/acc/hoterp/node_modules/.bin/os start --port $2
