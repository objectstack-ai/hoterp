import type { TestDatabase } from '../kit/database';

/**
 * The runs of background jobs that failed, for *no job has failed*.
 *
 * These stories stop and start their server many times. A job of the platform that looks at sharing rules every five minutes says *degraded* when it falls on that, and runs again after the start. ⛔ It is
 * the only one that is let through, and only with that: a run of it that failed counts, and of our own jobs *degraded* does too.
 */
export const failedJobs = (database: Pick<TestDatabase, 'query'>) =>
  database.query<{ job_name: string; status: string; error: string }>(
    `select job_name, status, error from sys_job_run where status not in ('success', 'running') and not (job_name = 'sharing_unit_row_upkeep' and status = 'degraded')`,
  );
