#!/bin/bash
# papers.sh <db> <port> : MUST 5 of the review: the papers of four examples, and the return of a service
cd /home/user/acc; export DB=$1 O=http://localhost:$2 B=http://localhost:$2 T=110
(cd s2; node papers.mjs 1); KEYS=65,122,F-mill,F-north NTH=1 ./uis.sh pa-paul s2/papers.js; KEYS=F-JPY,F-KWD,L ./uis.sh pa-sara s2/papers.js
(cd s2; node papers.mjs 2); KEYS=122 NTH=2 ./uis.sh pa-paul s2/papers.js; (cd s2; node papers.mjs 3); KEYS=122 NTH=3 ./uis.sh pa-paul s2/papers.js
