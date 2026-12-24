#!/bin/bash
# zone.sh "<utc time>" "<extra env>" : a clean installation "zone" on 8086 whose server's clock starts at that time
cd /home/user/acc; [ -f out/zone.pid ] && kill -- -$(cat out/zone.pid) 2>/dev/null; sleep 1
sed 's#exec env -i#exec env -i LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="@'"$1"'" FAKETIME_DONT_FAKE_MONOTONIC=1 TZ=UTC#' serve.sh > /tmp/serve-zone.sh; chmod +x /tmp/serve-zone.sh
EXTRA="OS_AUTH_RATE_LIMIT_MAX=1000 $2" setsid /tmp/serve-zone.sh zone 8086 >>out/serve-8086.log 2>&1 & echo $! > out/zone.pid
for i in $(seq 60); do curl -sf localhost:8086/api/v1/health >/dev/null && break; sleep 1; done
