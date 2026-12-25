#!/bin/bash
# the outputs of the counted runs, into the repository
cd /home/user/acc; O=/home/user/hoterp/docs/stages/02/acceptance/output; mkdir -p $O; c(){ local o=$O/$1; shift; : > $o; for f in "$@"; do [ $# -gt 1 ] && echo "######## $f" >> $o; cat rec/$f >> $o; done; sed -i 's/[ \t]*$//' $o; }
c 01-two-weeks.txt walk.txt; c 02-typing.txt typing.txt typing-so-phone.txt; c 03-existing-examples.txt e1-a.txt e2-a.txt e3-a.txt; c 03-existing-examples-by-the-hour.txt e1-j.txt e2-j2.txt e2-j3.txt e3-j.txt; c 03-new-examples.txt own.txt own-g.txt
c 04-roles.txt roles.txt; c 04-prices.txt leaks.txt; c 05-many-at-once.txt races.txt; c 06-speed.txt speed-1.txt; c 06-more-than-1000-orders.txt thousand.txt thousand-po.txt c9-jobs.txt; c 07-update.txt update-same.txt update-inv.txt; c 08-import.txt import.txt; c 09-agent.txt agent.txt; c 10-restore.txt restore.txt; c 10-stage-1-short.txt stage1-short.txt; c 11-refusals-in-chinese.txt say-zh.txt; c 11-every-screen.txt lang-zh-sara.txt lang-zh-paul.txt lang-zh-cody.txt lang-en-martin.txt; c 12-ledger-and-orders.txt inv-end.txt
grep -rlE "@[a-z]+\.com|Bearer |postgres://" $O
