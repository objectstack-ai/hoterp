#!/bin/bash
# serve.sh <db> <port> ["<time>Z"] : a server of the clean checkout on a database of its own in the PostgreSQL 17 container. Its clock starts at the
# time given and jumps when ft/now-<db> is written (year.cjs). With SHIFT=1 the clock only has a fixed offset (shift.cjs), for measuring.
A=/home/claude/acc; psql -h localhost -p 5433 -U postgres -d postgres -Atc "select 1 from pg_database where datname='$1'" | grep -q 1 || psql -q -h localhost -p 5433 -U postgres -c "create database \"$1\" owner objectstack template template0 lc_collate 'en_US.utf8' lc_ctype 'en_US.utf8'"
[ -f $A/tmp/$2.pid ] && kill -- -$(cat $A/tmp/$2.pid) 2>/dev/null && sleep 1
mkdir -p $A/srv/$2 && cd $A/srv/$2 && cp $A/app/dist/objectstack.json . 
if [ -n "$3" ]; then if [ -n "$SHIFT" ]; then X=(NODE_OPTIONS="--require $A/ft/shift.cjs" SHIFT_TO="$3"); else echo "$3" > $A/ft/now-$1; X=(NODE_OPTIONS="--require $A/ft/year.cjs" YEAR=$1); fi; fi
setsid env -i PATH=$PATH HOME=$A/srv/$2 TZ=UTC NODE_ENV=production OS_HOME=$A/srv/$2/home OS_ARTIFACT_PATH=$A/srv/$2/objectstack.json OS_PORT=$2 OS_DATABASE_URL=postgres://objectstack:acc@127.0.0.1:5433/$1 \
 OS_AUTH_SECRET=5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d5c9d OS_SECRET_KEY=7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e7a1e OS_BASE_URL=http://localhost:$2 \
 OS_AUTOMATION_SCHEDULED_WORK_ENABLED=${SCHED:-true} OS_AUTH_RATE_LIMIT_MAX=1000 "${X[@]}" $A/app/node_modules/.bin/os start --port $2 >>$A/tmp/$2.log 2>&1 & echo $! > $A/tmp/$2.pid
for i in $(seq 90); do curl -sf localhost:$2/api/v1/health >/dev/null && exit 0; sleep 1; done; echo no answer; tail -20 $A/tmp/$2.log; exit 1
