#!/bin/bash
# clock.sh "<utc time>" : (re)start the installation "clock" at that time
[ -f /home/user/acc/out/fclock.pid ] && kill -- -$(cat /home/user/acc/out/fclock.pid) 2>/dev/null; sleep 1
sed 's#exec env -i#exec env -i LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="@'"$1"'" FAKETIME_DONT_FAKE_MONOTONIC=1 TZ=UTC#' /home/user/acc/serve-fin.sh > /tmp/serve-fclock.sh; chmod +x /tmp/serve-fclock.sh
EXTRA="OS_AUTH_RATE_LIMIT_MAX=1000" setsid /tmp/serve-fclock.sh fclock 8083 >>/home/user/acc/out/serve-8083.log 2>&1 & echo $! > /home/user/acc/out/fclock.pid
for i in $(seq 60); do curl -sf localhost:8083/api/v1/health && break; sleep 1; done; echo
