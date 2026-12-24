import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Batch } from '../objects/batch.object.js';

// Oil and glue at Maple Lane Furniture. The days are counted from the day the development server first loads them: one batch expires
// within 30 days, and what is left of one has expired. Each number is there once, so that a line can name a batch by its number alone.
const batch = (batch_number: string, item: string, supplier_batch_number: string, madeDaysAgo: number, expiresInDays: number) => ({
  batch_number,
  item,
  supplier_batch_number,
  made_on: cel`daysAgo(${madeDaysAgo})`,
  expires_on: cel`daysFromNow(${expiresInDays})`,
});

export const batches: Seed[] = [
  defineSeed(Batch, {
    env: ['dev'],
    externalId: 'batch_number',
    records: [
      batch('HN-4471', 'OIL-NAT', '4471-B', 190, 175),
      batch('HN-4502', 'OIL-NAT', '4502-A', 45, 320),
      batch('HW-3310', 'OIL-WHT', '3310-C', 347, 18),
      batch('HW-3388', 'OIL-WHT', '3388-A', 50, 315),
      batch('WG-208', 'GLU-WOOD', 'OA-55208', 186, -6),
      batch('WG-215', 'GLU-WOOD', 'OA-55215', 52, 128),
      batch('CA-77', 'GLU-CONT', 'OA-61077', 120, 245),
      batch('CA-81', 'GLU-CONT', 'OA-61081', 48, 317),
    ],
  }),
];
