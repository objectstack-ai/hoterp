import type { Seed } from '@objectstack/spec/data';
import { billsOfMaterials } from '../../src/data/making/bills';

/** The bills of the demo company as they were in the two months of the story: no operation had a plan, and one that is reported only because of its plan was not reported. */
export const billsThen: Seed[] = billsOfMaterials.map((seed) => (
  seed.object === 'erp_bill_of_materials_operation' ? { ...seed, records: seed.records.map(({ plan, ...operation }) => (plan ? { ...operation, reported: false } : operation)) } : seed
));
