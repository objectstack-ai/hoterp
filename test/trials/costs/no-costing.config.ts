import { defineStack } from '@objectstack/spec';
import hoterp from '../../kit/hoterp';

/** The app without its jobs of costs and margins: they would work on the volume while it is being loaded. The server that is started later has them. */
export default defineStack({
  ...hoterp,
  // As in test/costs/objectstack.config.ts.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.filter(({ name }) => !/^erp_work_out_(costs|margins)/.test(name)),
} as typeof hoterp);
