import { defineStack } from '@objectstack/spec';
import hoterp from '../../../../objectstack.config';

const JOBS = ['erp_share_out_free_stock', 'erp_check_reorder_levels'];

/** The app with the jobs of rules 43 and 24 every three seconds: as jobs of a running server, which is not what a button gives (`many-orders.ts`). */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => (JOBS.includes(job.name) ? { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } } : job)),
} as typeof hoterp);
