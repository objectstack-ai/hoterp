import { defineStack } from '@objectstack/spec';
import hoterp from '../../kit/hoterp';

/** The app without its two costing jobs: they would work on the volume while it is being loaded. The server that is started later has them. */
export default defineStack({
  ...hoterp,
  // As in test/costs/objectstack.config.ts.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.filter(({ name }) => !name.startsWith('erp_work_out_costs')),
} as typeof hoterp);
