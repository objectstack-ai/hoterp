# Helpers of the acceptance. The commands of the README are taken from it as they stand there.
Q_ON_HAND="select i.code item, w.code warehouse, b.batch_number batch, s.on_hand, s.unit from erp_stock_balance s join erp_item i on i.id=s.item join erp_warehouse w on w.id=s.warehouse left join erp_batch b on b.id=s.batch order by 1,2,3"
Q_LEDGER="select id,ledger_date,item,warehouse,batch,quantity,unit,reason,source_document_number,posted_at from erp_stock_ledger order by id"
wait_for() { s=$(date +%s); until curl -sf http://localhost:8080/api/v1/health >/dev/null; do sleep 1; [ $(($(date +%s) - s)) -lt 240 ] || { docker compose logs app | tail -60; return 1; }; done; echo "it answers after $(($(date +%s) - s)) s"; }
block() { python3 - "$1" "$2" <<'P'
import re,sys,textwrap
for b in re.findall(r'^( *)```bash\n(.*?)^\1```$', open(sys.argv[1]).read(), re.S|re.M):
    if sys.argv[2] in b[1]: print(textwrap.dedent(b[1]), end='')
P
}
save() { docker compose exec -T db psql -U objectstack hoterp --csv -c "$Q_ON_HAND" > "$1/on-hand.csv"; docker compose exec -T db psql -U objectstack hoterp --csv -c "$Q_LEDGER" > "$1/ledger.csv"; cat "$1/on-hand.csv"; }
same() { docker compose exec -T db psql -U objectstack hoterp --csv -c "$Q_ON_HAND" | diff "$1/on-hand.csv" - && echo 'on hand is the same'; docker compose exec -T db psql -U objectstack hoterp --csv -c "$Q_LEDGER" | diff "$1/ledger.csv" - && echo 'the ledger is the same'; node "$T/files.cjs" http://localhost:8080 check "$T" | grep -v '^attachment rows'; }
run() { echo "--- as the README says:"; cat "$1"; echo "---"; bash -e "$1"; echo "exit $?"; }
codes() { docker compose exec -T db psql -U objectstack hoterp --csv -c "select i.code, b.item_code as on_the_balance, count(*) from erp_stock_balance b join erp_item i on i.id=b.item group by 1,2 order by 1"; }
version() { docker compose exec -T app node -e 'const m=JSON.parse(require("fs").readFileSync("/srv/app/objectstack.json")); console.log("HotERP", (m.manifest||m).version)'; }
