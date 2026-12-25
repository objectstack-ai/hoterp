import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Batch } from '../../objects/batch.object.js';

// One blocked batch of wood glue, of which nothing is left. The desks it was used for are followed from it once the workshop's past is in the demo company (../making/company.ts):
// what is posted there is written by the real actions, which refuse a blocked batch, so it is blocked after them.
export const blockedBatches: Seed[] = [
  defineSeed(Batch, {
    env: ['dev'],
    externalId: 'batch_number',
    records: [
      {
        batch_number: 'WG-196',
        item: 'GLU-WOOD',
        supplier_batch_number: 'OA-55196',
        made_on: cel`daysAgo(230)`,
        expires_on: cel`daysFromNow(40)`,
        blocked_since: cel`daysAgo(3) + duration("10h")`,
        blocked_because: 'The joints of two desks came open. The supplier is testing a sample of this batch.',
        blocked_by: 'Marcus Reyes',
      },
    ],
  }),
];
