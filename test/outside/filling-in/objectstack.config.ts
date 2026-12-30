import { defineStack } from '@objectstack/spec';
import hoterp from '../../kit/hoterp';

/**
 * The app as it is, with the job that fills in what an update left empty every three seconds and not every ten minutes, so that people work beside it. The other jobs keep their time.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs?.map((job) => (job.name === 'erp_fill_in_orders' ? { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } } : job)),
});
