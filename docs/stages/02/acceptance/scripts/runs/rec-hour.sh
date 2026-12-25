#!/bin/bash
# the examples that wait for the hourly check, on main 0dd21cdc, one after another, the server's clock set ahead each time
cd /home/user/acc/s2; export O=http://localhost:8141 DB=g3 HOUR=clock SERVE=serve-mn.sh
node e2.mjs 75,82,90,94 > ../rec2/e2-hour.txt 2>&1; node own.mjs G > ../rec2/own-g.txt 2>&1; echo done >> ../rec2/hour.done
