import { defineStack } from '@objectstack/spec';
import hoterp from '../kit/hoterp';

/**
 * The app as it is, with its hourly checks every three seconds, so that a test can wait for them to run by themselves. The jobs of planning, which run every few minutes, keep their time: they would
 * only take the processor from the checks. Their tests have a config of their own in test/planning. The jobs that fill in what an upgrade left empty and those of costs and margins keep theirs too: no test here waits for them.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
const KEEP_THEIR_TIME = ['erp_ask_for_nightly_plan', 'erp_work_planning_run', 'erp_fill_in_to_bill', 'erp_fill_in_orders', 'erp_repair_lines', 'erp_work_out_costs', 'erp_work_out_costs_again', 'erp_work_out_margins', 'erp_work_out_margins_again'];

export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs?.map((job) => (KEEP_THEIR_TIME.includes(job.name) ? job : { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } })),
});
