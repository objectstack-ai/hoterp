cd /home/claude/acc; go(){ PORT_=8185 DB=b133 node x/b133.mjs $1; kill -- -$(cat tmp/8185.pid); sleep 2; }
BUILD=fast bash m/serve.sh b133 8185 base >/dev/null; go 1; SCHED=false BUILD=fast bash m/serve.sh b133 8185 >/dev/null; sleep 3; go 2; BUILD=fast bash m/serve.sh b133 8185 >/dev/null; go 3
