#!/bin/bash
# end.sh <db> ... : check 13. Reads each database: on hand beside the sum of the ledger, plans with two unfinished jobs, standstills that overlap.
for db in "$@"; do docker exec -i hoterp-db-1 psql -v ON_ERROR_STOP=1 -U objectstack -d "$db" -At <<SQL
with b as (select item, warehouse, coalesce(batch,'') k, sum(on_hand) q from erp_stock_balance group by 1,2,3),
 l as (select item, warehouse, coalesce(batch,'') k, sum(quantity) q from erp_stock_ledger group by 1,2,3)
select '$db: '||count(*)||' balances and ledger sums, '||count(*) filter (where coalesce(b.q,0)<>coalesce(l.q,0))||' differ' from b full join l using (item, warehouse, k);
select '$db: '||(select count(*) from erp_maintenance_job)||' jobs; plans with two unfinished jobs: '
 ||(select count(*) from (select plan from erp_maintenance_job where plan is not null and status not in ('done','cancelled') group by plan having count(*)>1) x)
 ||'; machines with two standstills going on: '
 ||(select count(*) from (select equipment from erp_equipment_standstill where ended_at is null group by equipment having count(*)>1) x)
 ||'; overlapping standstills: '
 ||(select count(*) from erp_equipment_standstill a join erp_equipment_standstill b on a.equipment=b.equipment and a.id<b.id
    and a.started_at<coalesce(b.ended_at,'infinity') and b.started_at<coalesce(a.ended_at,'infinity'))
 ||' among '||(select count(*) from erp_equipment_standstill);
SQL
done
