-- The checks of the volume, from the table in which the platform keeps its runs: how long each took, what it made, and how many of those were overdue at once.
select r.started_at::timestamp(0) as started, round(r.duration_ms) as ms, r.status,
 (select count(*) from erp_maintenance_job j where j.created_at between r.started_at and r.completed_at) as jobs_made,
 (select count(*) from erp_maintenance_job j where j.created_at between r.started_at and r.completed_at and j.due_on < r.started_at::date) as due_the_day_before
from sys_job_run r where r.job_name = 'erp_check_maintenance' order by r.started_at;
