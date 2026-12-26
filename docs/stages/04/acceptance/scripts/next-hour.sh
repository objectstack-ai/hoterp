#!/bin/bash
# next-hour.sh : starts the server on 8141 again with its clock 45 seconds before its next full hour, and waits until that hour's check has run
cd /home/claude/acc; pkill -f 'start --port 8141$'; sleep 1; node -e "const f='hr.off',fs=require('fs');let o=0;try{o=+fs.readFileSync(f,'utf8')||0}catch{};const n=Date.now()+o;const t=Math.ceil((n+60000)/36e5)*36e5-45000;fs.writeFileSync(f,String(t-Date.now()));"
(CLK=/home/claude/acc/hr.off setsid ./serve-fin.sh hr 8141 >>out/serve-8141.log 2>&1 &); for i in $(seq 90); do curl -sf localhost:8141/api/v1/health >/dev/null && break; sleep 1; done; sleep $((${1:-85}-i))
