#!/bin/bash
# seal.sh <port> <part a|b|c|d> : postings after a start, while a busy hour of the audit log is signed, and after two quiet minutes. The server's clock is moved, so that the hour is due. Database vn, copied anew for each part
A=/home/claude/acc; cd $A; N=$1; P="psql -h localhost -p 5433 -U postgres"; export PATH=/opt/node24/bin:$PATH; V=vr$2; CK=$A/tmp/clk24; DAY=${DAY:-$(cat tmp/vn-day)}
dn() { [ -f tmp/$N.pid ] && kill -- -$(cat tmp/$N.pid) 2>/dev/null; sleep 4; }
fresh() { dn; $P -qc "drop database if exists $V with (force)" 2>/dev/null; $P -qc "create database $V owner objectstack template vn strategy file_copy"; rm -f tmp/r24-$V.json; cp out/tokens-vn.json out/tokens-$V.json
 $P $V -qAtc "create extension if not exists pg_prewarm" -c "select count(pg_prewarm(oid)) from pg_class where relkind in ('r','i') and relname !~ 'sys_audit_log|sys_activity|__search' and pg_relation_size(oid) between 1 and 150000000" >/dev/null; $P -qc checkpoint; sync; sleep 10; }
go() { dn; [ -n "$3" ] && echo $(( ($(date -ud "$DAY $3" +%s)-$(date +%s))*1000 )) > $CK; S=$A/srv/$N; rm -rf $S; mkdir -p $S; cp $A/app/dist/objectstack.json $S/; (cd $S; setsid env -i PATH=$PATH HOME=$S NODE_ENV=production CLOCK_FILE=$CK NODE_OPTIONS="--require $A/m/clockfile.cjs" OS_HOME=$S/home OS_ARTIFACT_PATH=$S/objectstack.json OS_PORT=$N OS_DATABASE_URL=postgres://objectstack:x@127.0.0.1:5433/$V \
 OS_AUTH_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa OS_SECRET_KEY=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb OS_BASE_URL=http://localhost:$N OS_AUTOMATION_SCHEDULED_WORK_ENABLED=true OS_AUTH_RATE_LIMIT_MAX=1000 $A/app/node_modules/.bin/os start --port $N >$A/tmp/$N.log 2>&1 & echo $! > $A/tmp/$N.pid)
 until curl -sf localhost:$N/api/v1/health >/dev/null; do sleep 0.1; done; date +%s%3N > tmp/first24; echo "-- $1"; (cd q24; PORT_=$N DB=$V DRAFTS=$A/tmp/r24.json node press24.mjs "$2" 2>&1 | cut -c1-300 | tail -30); }
case $2 in
a) fresh; go "a start, and the hour is due to be signed: 500 lines first" "i500 i500 i500" 17:20:00;;
b) fresh; go "a start, and the hour is due to be signed: 20 lines" "p20 i20 p20 i20 p20 i20 p20 i20" 17:20:00; sleep 90; go "a start, the hour is signed already: 20 lines without inspection first" "p20*7"; go "the same: 20 inspected lines first" "i20*7"; go "the same: 500 inspected lines first" "i500 i500";;
c) fresh; go "a server that runs for four minutes, two of them quiet, then the hour is signed: 20 lines" "wait=15 p20*3 i20*3 wait=170 i20 p20 seal p20 i20 p20 i20 wait=225 p20 i20 wait=240 p20 i20 wait=255 p20 i20 wait=270 p20 i20" 17:06:30;;
d) fresh; go "the same: 500 lines" "wait=15 i500 seal i500 i500 i500" 17:06:30;;
esac; dn; $P -qc "drop database if exists $V with (force)"; echo "END $2"
