# reg.sh <db> <port> <script…> : scripts one after another on one company
cd /home/claude/acc; d=$1 p=$2; shift 2; BUILD=fast bash m/serve.sh $d $p base >/dev/null; for x in "$@"; do PORT_=$p DB=$d timeout 900 node m/$x >out/r-${x// /_}.log 2>&1; echo "$x: $(tail -1 out/r-${x// /_}.log | cut -c1-160)"; done; kill -- -$(cat tmp/$p.pid)
