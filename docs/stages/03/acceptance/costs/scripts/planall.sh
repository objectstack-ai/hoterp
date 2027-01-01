#!/bin/bash
# planall.sh : Plan on items that go into 7,500 products; a volume of its own
cd /home/claude/acc; export PATH=/opt/node24/bin:$PATH PORT_=8161 DB=plan; rm -f out/planall.end; Q="psql -h localhost -p 5433 -U postgres"
$Q -qc "drop database if exists plan with (force)"; rm -f pl/out/once-plan.json pl/out/tokens-plan.json; export TODAY=$(date -u +%F)
{ bash pl/m/serve.sh plan 8161; node pl/m/setup.mjs 8161 plan; timeout 900 node pl/m/vol-all-made.mjs; $Q plan -qc "vacuum analyze"; timeout 400 node pl/m/runplan.mjs; for i in 1 2 3; do timeout 300 node pl/m/speed4.mjs plan; done; timeout 300 node pl/m/orderbig.mjs; } > out/sp-plan.log 2>&1
kill -- -$(cat pl/tmp/8161.pid); echo end > out/planall.end
