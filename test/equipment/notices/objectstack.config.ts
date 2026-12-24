import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';

/**
 * The app as it is, with its maintenance check every three seconds, so that a test can wait for several servers to run it by themselves.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs?.map((job) => (job.name === 'erp_check_maintenance' ? { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } } : job)),
});
