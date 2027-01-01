#!/bin/bash
# circle-sums.sh <db> <orders> : a company of circle.sh, by sums: every ledger row has a value, every item's kept quantity and value is that of its ledgers, what each order used is what it made with 60.00 of work, and nothing of the whole is lost
Q="psql -h localhost -p 5433 -U postgres $1 -At"
$Q -F ' ' -c "select 'rows without a value',count(*) from erp_stock_ledger l where not exists(select 1 from erp_value_ledger v where v.stock_ledger=l.id)" \
 -c "select 'items whose kept figures are not those of the ledgers',count(*) from erp_item_cost c where abs(c.value-(select sum(amount) from erp_value_ledger v where v.item=c.item))>0.005 or c.quantity<>(select sum(quantity) from erp_stock_ledger l where l.item=c.item)" \
 -c "select 'items',count(*),'not up to date',count(*) filter (where valued_through is null or runs_ended>0 or orders_from is not null) from erp_item_cost" \
 -c "with o as (select l.source_record r,sum(v.amount) filter (where l.quantity<0) used,sum(v.amount) filter (where l.quantity>0) made from erp_value_ledger v join erp_stock_ledger l on l.id=v.stock_ledger where l.source_object='erp_production_report' group by 1) select 'orders',count(*),'whose product is not worth what was used and 60.00 of work',count(*) filter (where abs(made+used-60)>0.02),'largest difference',max(abs(made+used-60)) from o" \
 -c "select 'made in all less used in all',sum(v.amount),'work',$2*60 from erp_value_ledger v join erp_stock_ledger l on l.id=v.stock_ledger where l.source_object='erp_production_report'"
