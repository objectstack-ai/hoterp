import { defineStack } from '@objectstack/spec';
import hoterp from '../kit/hoterp';

/** Published, they look every minute or every ten. What runs only at an hour of the night, or every hour, stays as it is and does not run in this test. */
const OFTEN = [
  'erp_share_out_free_stock', 'erp_fill_in_orders', 'erp_fill_in_to_bill', 'erp_work_out_costs', 'erp_ask_for_nightly_plan', 'erp_work_planning_run', 'erp_work_on_exports', 'erp_clear_exports',
];
const missing = OFTEN.filter((name) => !hoterp.jobs!.some((job) => job.name === name));
if (missing.length) throw new Error(`The app has no such job any more: ${missing.join(', ')}`);

/** The app as it is published, with eight jobs that look every three seconds (docs/company-test/design.md, *Jobs*). */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => (OFTEN.includes(job.name) ? { ...job, schedule: { type: 'interval', intervalMs: 3_000 } } : job)),
} as typeof hoterp);
