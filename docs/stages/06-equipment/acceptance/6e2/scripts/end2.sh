#!/bin/bash
# end2.sh <db> ... : what must hold in every database after everything: one unfinished job a plan, runs that never fall, run = value + carried over, the machine shows its newest reading.
for db in "$@"; do docker exec -i acc-db psql -v ON_ERROR_STOP=1 -U objectstack -d "$db" -At <<SQL
select '$db: '||(select count(*) from erp_maintenance_job)||' jobs, plans with two unfinished: '||(select count(*) from (select plan from erp_maintenance_job where plan is not null and status in ('open','in_progress') group by plan having count(*)>1) x)
 ||'; '||(select count(*) from erp_meter_reading)||' readings, run other than value plus carried over: '||(select count(*) from erp_meter_reading where run<>value+carried_over)
 ||', run below the reading before: '||(select count(*) from (select run-lag(run) over (partition by equipment order by read_on,entry) d from erp_meter_reading) x where d<0)
 ||', machines that do not show their newest reading: '||(select count(*) from erp_equipment e join lateral (select value,run,read_on from erp_meter_reading r where r.equipment=e.id order by read_on desc,entry desc limit 1) n on true where (e.meter_value,e.meter_run,e.meter_read_on) is distinct from (n.value,n.run,n.read_on));
SQL
done
