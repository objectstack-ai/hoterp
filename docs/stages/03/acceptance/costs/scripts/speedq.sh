# speedq.sh : the whole of speed, alone on the machine, one thing after another
cd /home/claude/acc; . tmp/np; export PATH=/opt/node24/bin:$PATH; Q="psql -h localhost -p 5433 -U postgres"; NEW=28642d804632ec9e3bdc8073d0e90aeb7c0061d2 OLD=43384aa2bb093392c57fc5fc2c5951691a8be8b4; say(){ echo "$(date -u +%T) $*" >> out/speedq.log; }; : > out/speedq.log
job(){ say "job $1 $2 $(bash x/use.sh $1)"; bash x/speedjob.sh $2 >> out/speedq.log 2>&1; $Q -qc 'drop database if exists sj with (force)'; }
say ten looks; BUILD=real SCHED=false bash m/serve.sh ten 8101 >/dev/null; sleep 30; PORT_=8101 DB=ten timeout 600 node x/tenlooks.mjs > out/ten-new3.txt 2>&1; kill -- -$(cat tmp/8101.pid); sleep 3
say plan; bash x/planall.sh; $Q -qc 'drop database if exists plan with (force)'
job $NEW n1; job $OLD o1; job $NEW n2; job $OLD o2; job $NEW n3; job $OLD o3; bash x/use.sh $NEW
say vn; bash x/mkvn2.sh 8101 > out/mkvn.txt 2>&1; tail -2 out/mkvn.txt >> out/speedq.log
for p in b a c d; do say seal $p; bash m/seal.sh 8101 $p > out/seal-$p.txt 2>&1; done; for p in e f; do say seal $p; bash x/seal2.sh 8101 $p > out/seal-$p.txt 2>&1; done
say old seal; bash x/use.sh $OLD; bash m/seal.sh 8101 b > out/sealold-b.txt 2>&1; bash x/use.sh $NEW
say speed; BUILD=real bash m/serve.sh sp 8101 volv >/dev/null; $Q sp -qc "vacuum analyze"; sleep 240; for i in $(seq 60); do [ "$($Q sp -Atc "select count(*) from sys_job_run where status='running' and started_at>now()-interval '12 minutes'")" = 0 ] && break; sleep 5; done
PORT_=8101 DB=sp timeout 900 node m/speed4.mjs looks > out/sp-looks.txt 2>&1; PORT_=8101 DB=sp timeout 900 node m/speed4.mjs month > out/sp-month.txt 2>&1; PORT_=8101 DB=sp timeout 1500 node m/speed.mjs > out/sp-bills.txt 2>&1; kill -- -$(cat tmp/8101.pid); sleep 3; $Q -qc 'drop database if exists sp with (force)'
say crowd; bash m/crowdall.sh; say first valuing; bash m/fvrun.sh; kill -- -$(cat tmp/8101.pid); say end; echo end > out/speedq.end
