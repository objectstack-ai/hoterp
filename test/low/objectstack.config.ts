import { defineStack } from '@objectstack/spec';
import hoterp from '../../objectstack.config';

/**
 * The app as it is, with its hourly checks every three seconds, so that a test can wait for one to run by itself. The job that fills in what is to bill
 * keeps its ten minutes: no test here waits for it, and on three servers it would take its share of a small machine from the checks.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs?.map((job) => (job.name === 'erp_fill_in_to_bill' ? job : { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } })),
});
