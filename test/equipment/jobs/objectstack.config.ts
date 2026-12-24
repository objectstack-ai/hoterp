import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';

/** The app with the maintenance check every two seconds instead of every hour, for what happens when it meets the buttons of a job. */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => (job.name === 'erp_check_maintenance' ? { ...job, schedule: { type: 'interval' as const, intervalMs: 2_000 } } : job)),
} as typeof hoterp);
