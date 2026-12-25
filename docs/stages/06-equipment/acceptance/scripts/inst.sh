#!/bin/bash
# inst.sh <db> <port> ["<utc time>"] : an installation of its own from the image that `docker compose build` made, on the same PostgreSQL, with the
# settings of docker-compose.yml. With a time the clock of the server is set (libfaketime).
. /home/user/acc/hoterp/.env
docker exec hoterp-db-1 psql -U objectstack -d hoterp -Atc "select 1 from pg_database where datname='$1'" | grep -q 1 || docker exec hoterp-db-1 createdb -U objectstack $1
docker rm -f acc-${NAME:-$1} >/dev/null 2>&1
F=(); [ -n "$3" ] && F=(-v /home/user/acc/ft:/ft:ro -e LD_PRELOAD=/ft/libfaketimeMT.so.1 -e "FAKETIME=@$3" -e FAKETIME_DONT_FAKE_MONOTONIC=1 -e TZ=UTC)
[ -n "$SHIFT" ] && F=(-v /home/user/acc/ft:/ft:ro -e "NODE_OPTIONS=--require /ft/shift.cjs" -e "SHIFT_TO=$SHIFT")
[ -n "$YEAR" ] && F=(-v /home/user/acc/ft:/ft:ro -e "NODE_OPTIONS=--require /ft/year.cjs" -e "YEAR=$YEAR" -e TZ=UTC)
docker run -d --name acc-${NAME:-$1} --network hoterp_default -p $2:8080 "${F[@]}" \
 -e OS_DATABASE_URL=postgres://objectstack:$POSTGRES_PASSWORD@db:5432/$1 -e OS_AUTH_SECRET=$OS_AUTH_SECRET -e OS_SECRET_KEY=$OS_SECRET_KEY \
 -e OS_BASE_URL=http://localhost:$2 -e OS_AUTOMATION_SCHEDULED_WORK_ENABLED=${SCHED:-true} -e OS_AUTH_RATE_LIMIT_MAX=1000 -v acc-up-$1:/srv/app/.objectstack/data/uploads hoterp-app >/dev/null
for i in $(seq 90); do curl -sf localhost:$2/api/v1/health >/dev/null && exit 0; sleep 1; done; echo no answer; exit 1
