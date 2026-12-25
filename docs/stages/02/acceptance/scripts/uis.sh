#!/bin/bash
# uis.sh <profile[-phone]> <script> : uilib + grid + script
cat /home/user/acc/uilib.js /home/user/acc/s2/grid.js "$2" > /tmp/ui-$$.js; timeout ${T:-300} node /home/user/acc/ui.cjs "$1" /tmp/ui-$$.js; rm /tmp/ui-$$.js
