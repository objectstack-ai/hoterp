import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ReorderLevel } from '../../objects/reorder-level.object.js';

/**
 * Levels that show how orders count. White MDF is below its minimum, but the 20 panels on order bring it above. Of the upholstered chairs more are promised
 * to a hotel than are there. Nobody is their preferred supplier, so *Order* asks for one.
 */
export const runningLow: Seed[] = [
  defineSeed(ReorderLevel, {
    env: ['dev'],
    externalId: ['item', 'warehouse'],
    records: [
      { item: 'BRD-MDF-18', warehouse: 'WORKSHOP', minimum: 20, target: 40 },
      { item: 'CHR-UPH', warehouse: 'WORKSHOP', minimum: 2, target: 6 },
    ],
  }),
];
