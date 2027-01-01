. /home/claude/acc/tmp/np; cd /home/claude/acc; BUILD=fast bash m/serve.sh $1 $2 base >/dev/null; PORT_=$2 DB=$1 timeout 500 node m/walk4.cjs $3 $4 >out/w4-$1.log 2>&1; kill -- -$(cat tmp/$2.pid)
