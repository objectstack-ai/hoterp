import { defineStack } from '@objectstack/spec';
import hoterp from '../../objectstack.config';

/**
 * The app as it is, with its hourly check every three seconds, so that a test can wait for it to run by itself.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs?.map((job) => ({ ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } })),
});
