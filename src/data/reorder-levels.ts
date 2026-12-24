import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ReorderLevel } from '../objects/reorder-level.object.js';

/** What Maple Lane Furniture keeps at least: material for two weeks in the workshop, and something to show and sell in the shop. */
export const reorderLevels: Seed[] = [
  defineSeed(ReorderLevel, {
    env: ['dev'],
    externalId: ['item', 'warehouse'],
    records: [
      { item: 'BRD-OAK-18', warehouse: 'WORKSHOP', minimum: 30, target: 80 },
      { item: 'BRD-BIR-12', warehouse: 'WORKSHOP', minimum: 20, target: 60 },
      { item: 'EDG-OAK-22', warehouse: 'WORKSHOP', minimum: 100, target: 300 },
      { item: 'SCR-4X40', warehouse: 'WORKSHOP', minimum: 2000, target: 7200 },
      { item: 'HNG-35', warehouse: 'WORKSHOP', minimum: 100, target: 300 },
      { item: 'LEG-710', warehouse: 'WORKSHOP', minimum: 24, target: 80 },
      { item: 'OIL-NAT', warehouse: 'WORKSHOP', minimum: 15, target: 60 },
      { item: 'GLU-WOOD', warehouse: 'WORKSHOP', minimum: 12.5, target: 50 },
      { item: 'PCK-DESK', warehouse: 'WORKSHOP', minimum: 20, target: 60 },
      { item: 'DSK-120', warehouse: 'STORE', minimum: 2, target: 5 },
      { item: 'CHR-OAK', warehouse: 'STORE', minimum: 6, target: 16 },
      { item: 'SHF-5', warehouse: 'STORE', minimum: 2, target: 4 },
    ],
  }),
];
