#!/bin/bash
# host.sh <db> <port> ["<time>Z"] : the same server without a container, as the first acceptance of stage 1 ran it
. /home/user/acc/hoterp/.env; H=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' hoterp-db-1)
[ -f /tmp/host-$2.pid ] && kill -- -$(cat /tmp/host-$2.pid) 2>/dev/null; sleep 1; cd /home/user/acc/srv/app
setsid env -i PATH=$PATH HOME=/home/user/acc/srv NODE_ENV=production OS_HOME=/home/user/acc/srv/home-$2 OS_ARTIFACT_PATH=/home/user/acc/srv/app/objectstack.json OS_PORT=$2 OS_DATABASE_URL=postgres://objectstack:$POSTGRES_PASSWORD@$H:5432/$1 OS_AUTH_SECRET=$OS_AUTH_SECRET OS_SECRET_KEY=$OS_SECRET_KEY OS_BASE_URL=http://localhost:$2 OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true OS_AUTH_RATE_LIMIT_MAX=1000 ${3:+NODE_OPTIONS="--require /home/user/acc/ft/shift.cjs" SHIFT_TO="$3"} /home/user/acc/hoterp/node_modules/.bin/os start --port $2 >>/tmp/host-$2.log 2>&1 & echo $! > /tmp/host-$2.pid
for i in $(seq 90); do curl -sf localhost:$2/api/v1/health >/dev/null && exit 0; sleep 1; done; exit 1
