cd /home/claude/acc
./w.sh -4 petra version
OP=BALM ./w.sh -4 carl-phone issue
OP=BALM/10 F='{"Good":6,"Minutes":45,"Batch Number":"B-1"}' ./w.sh -4 fay report
F='{"product":"TRAY","q":"10"}' ./w.sh -4 petra neworder
OP=TRAY/10/1 F='{"Good":5,"Minutes":50}' ./w.sh -3 fay report
./w.sh -3 petra change
LOC=zh-CN OP=BALM/10 F='{"合格":4,"分钟数":30}' ./w.sh -3 finn-phone report
sleep 1; TODAY=$(date -u -d '-3 days' +%F) O=http://localhost:8136 DB=co node rest-sale.mjs BALM B-1 2 | tee -a out/03-two-weeks.txt
OP=LINSEED/L-3 ./w.sh -2 petra trail
LOC=zh-CN OP=BALM/B-1/in ./w.sh -2 cody trail
OP=TRAY ./w.sh -2 petra finish
OP=BALM ./w.sh -2 petra finish
OP=TRAY ./w.sh -1 petra print
LOC=zh-CN OP=TRAY ./w.sh -1 petra print
./w.sh -1 petra copy
