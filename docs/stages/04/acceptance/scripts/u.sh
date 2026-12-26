#!/bin/bash
# u.sh <profile> <script.js> : runs a script of the screens with the shared helpers
cat uilib.js grid.js ${EXTRA_JS:-} $2 > out/.run-$1-$$.js; node ui.cjs $1 out/.run-$1-$$.js; rm out/.run-$1-$$.js
