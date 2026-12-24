cd /home/user/acc; rm -f out/keeper-state.json; export O=http://localhost:8083 DB=fclock
for x in "one 15 16" "two 16 17" "three 17 18"; do set -- $x; bash clock.sh "2027-01-08 $2:59:10" >/dev/null 2>&1; echo "=== $1, the server's clock starts at 2027-01-08 $2:59:10 UTC"; HOUR="2027-01-08 $3:00:00+00" TODAY=2027-01-08 node keeper.mjs $1; done
psql -h localhost -p 5433 -U postgres -qc "drop database if exists fzone with (force)" -c "create database fzone owner objectstack template template0 lc_collate 'en_US.utf8' lc_ctype 'en_US.utf8'"; rm -f out/tokens-fzone.json; export O=http://localhost:8086 DB=fzone
bash zone.sh "2027-01-07 03:30:00"; echo "=== No zone in Settings, none in the environment"; node setup-zone.mjs $O fzone; TODAY=2027-01-06 node zone.mjs
bash zone.sh "2027-01-07 03:30:00" "OS_LOCALIZATION_TIMEZONE=America/New_York"; echo; echo "=== No zone in Settings, OS_LOCALIZATION_TIMEZONE=America/New_York in the environment"; TODAY=2027-01-06 node zone.mjs
