import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { StockMovementLine } from '../objects/stock-movement-line.object.js';
import { StockMovement } from '../objects/stock-movement.object.js';

// Five drafts of Maple Lane Furniture, to try posting on. In this order all of them post, also where nothing is in stock yet: goods come in
// yesterday and today, desks and chairs go to the shop, and one order is delivered from there. Posted the other way round, they show
// what HotERP refuses. Oil and glue are left out, because their lines need a batch.
//
// The drafts have ids of their own: their number is given when they are saved, and everything else on them is there to be changed.
// The line hook numbers the lines in the order they are written here.
const env: Seed['env'] = ['dev'];

const movements = defineSeed(StockMovement, {
  env,
  externalId: 'id',
  records: [
    {
      id: 'maple_lane_draft_screws',
      movement_type: 'receipt',
      reason: 'purchase',
      movement_date: cel`daysAgo(1)`,
      to_warehouse: 'WORKSHOP',
      supplier: 'S-1003',
      party_document_number: 'DN-48213',
      note: 'One box of the long screws was open. Counted, nothing is missing.',
    },
    {
      id: 'maple_lane_draft_boards',
      movement_type: 'receipt',
      reason: 'purchase',
      movement_date: cel`daysAgo(1)`,
      to_warehouse: 'WORKSHOP',
      supplier: 'S-1001',
      party_document_number: 'NW-20877',
    },
    {
      id: 'maple_lane_draft_finished',
      movement_type: 'receipt',
      reason: 'other',
      movement_date: cel`daysAgo(1)`,
      to_warehouse: 'WORKSHOP',
      note: 'Finished in the workshop this week.',
    },
    {
      id: 'maple_lane_draft_to_shop',
      movement_type: 'transfer',
      movement_date: cel`today()`,
      from_warehouse: 'WORKSHOP',
      to_warehouse: 'STORE',
      note: 'For the shop window.',
    },
    {
      id: 'maple_lane_draft_cafe',
      movement_type: 'issue',
      reason: 'sale',
      movement_date: cel`today()`,
      from_warehouse: 'STORE',
      customer: 'C-2004',
      party_document_number: 'PO-1182',
      note: 'Deliver before the café opens at 8.',
    },
  ],
});

const lines = defineSeed(StockMovementLine, {
  env,
  externalId: ['stock_movement', 'item'],
  records: [
    { stock_movement: 'maple_lane_draft_screws', item: 'SCR-4X40', quantity: 2, unit: 'XCT', unit_cost: 57.6 },
    { stock_movement: 'maple_lane_draft_screws', item: 'SCR-6X60', quantity: 5, unit: 'XBX', unit_cost: 6.2 },
    { stock_movement: 'maple_lane_draft_screws', item: 'DOW-8X40', quantity: 3, unit: 'XBG', unit_cost: 11.5 },
    { stock_movement: 'maple_lane_draft_boards', item: 'BRD-OAK-18', quantity: 1, unit: 'XPX', unit_cost: 3480 },
    { stock_movement: 'maple_lane_draft_boards', item: 'BRD-BIR-12', quantity: 24, unit: 'H87', unit_cost: 38.5 },
    { stock_movement: 'maple_lane_draft_boards', item: 'EDG-OAK-22', quantity: 137.5, unit: 'MTR', unit_cost: 0.85 },
    { stock_movement: 'maple_lane_draft_finished', item: 'DSK-120', quantity: 6, unit: 'H87' },
    { stock_movement: 'maple_lane_draft_finished', item: 'CHR-OAK', quantity: 16, unit: 'H87' },
    { stock_movement: 'maple_lane_draft_to_shop', item: 'DSK-120', quantity: 2, unit: 'H87' },
    { stock_movement: 'maple_lane_draft_to_shop', item: 'CHR-OAK', quantity: 10, unit: 'H87' },
    { stock_movement: 'maple_lane_draft_cafe', item: 'CHR-OAK', quantity: 8, unit: 'H87' },
  ],
});

/** Draft movements of Maple Lane Furniture, to try posting on. */
export const draftMovements: Seed[] = [movements, lines];
