#!/bin/bash
# serve.sh <db> <port> [template db] : the built app (BUILD=fast: jobs every 5 seconds) on a database of its own
A=/home/claude/acc; P="psql -h localhost -p 5433 -U postgres"; export PATH=/opt/node24/bin:$PATH
[ -f $A/tmp/$2.pid ] && kill -- -$(cat $A/tmp/$2.pid) 2>/dev/null && sleep 2
if [ -n "$3" ]; then $P -qc "drop database if exists \"$1\" with (force)" -c "create database \"$1\" owner objectstack template \"$3\"" 2>/dev/null; cp $A/out/tokens-$3.json $A/out/tokens-$1.json
else $P -Atc "select 1 from pg_database where datname='$1'" | grep -q 1 || $P -qc "create database \"$1\" owner objectstack template template0 lc_collate 'en_US.utf8' lc_ctype 'en_US.utf8'"; fi
S=$A/srv/$2; rm -rf $S; mkdir -p $S; cd $S; [ "$BUILD" = fast ] && cp $A/fast.json objectstack.json || cp $A/app/dist/objectstack.json .
setsid env -i PATH=$PATH HOME=$S NODE_ENV=production ${CLK:+CLOCK_FILE=$CLOCK_FILE NODE_OPTIONS="--require $A/m/clockfile.cjs"} OS_HOME=$S/home OS_ARTIFACT_PATH=$S/objectstack.json OS_PORT=$2 OS_DATABASE_URL=postgres://objectstack:x@127.0.0.1:5433/$1 \
 OS_AUTH_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa OS_SECRET_KEY=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb OS_LOCALIZATION_CURRENCY=USD OS_BASE_URL=http://localhost:$2 \
 OS_AUTOMATION_SCHEDULED_WORK_ENABLED=${SCHED:-true} OS_AUTH_RATE_LIMIT_MAX=1000 $A/app/node_modules/.bin/os start --port $2 >$A/tmp/$2.log 2>&1 & echo $! > $A/tmp/$2.pid
for i in $(seq 120); do curl -sf localhost:$2/api/v1/health >/dev/null && echo "$1 on $2 answers" && exit 0; sleep 1; done; echo no answer; tail -20 $A/tmp/$2.log; exit 1
