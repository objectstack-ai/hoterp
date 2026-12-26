import { defineStack } from '@objectstack/spec';
import hoterp from '../kit/hoterp';

/** The app with its costing job every three seconds instead of every ten minutes. */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => (job.name === 'erp_work_out_costs' ? { ...job, schedule: { type: 'interval', intervalMs: 3_000 } } : job)),
} as typeof hoterp);
