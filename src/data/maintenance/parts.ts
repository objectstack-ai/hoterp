import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ItemUnit } from '../../objects/item-unit.object.js';
import { StockMovementLine } from '../../objects/stock-movement-line.object.js';
import { StockMovement } from '../../objects/stock-movement.object.js';

// The spare parts of Maple Lane Furniture are items of plans.ts. Here are the units they are bought in, a delivery of them, and one that is taken for a machine
// without a job. Both movements are drafts, to try posting on, in this order. What the jobs used comes with the story of the company (company.ts).
const env: Seed['env'] = ['dev'];
const [PIECE, US_GALLON, BOX, CARTON] = ['H87', 'GLL', 'XBX', 'XCT'];

const units = defineSeed(ItemUnit, {
  env,
  externalId: ['item', 'unit'],
  records: [
    { item: 'FLT-DUST', unit: BOX, base_units_per_unit: 4 },
    { item: 'LUB-CHAIN', unit: CARTON, base_units_per_unit: 12 },
    { item: 'LUB-GEAR', unit: US_GALLON, base_units_per_unit: 3.78541 },
  ],
});

const movements = defineSeed(StockMovement, {
  env,
  externalId: 'id',
  records: [
    {
      id: 'maple_lane_draft_spare_parts',
      movement_type: 'receipt',
      reason: 'purchase',
      movement_date: cel`daysAgo(1)`,
      to_warehouse: 'WORKSHOP',
      supplier: 'S-1003',
      party_document_number: 'DN-48251',
      note: 'Spare parts for the machines.',
    },
    {
      id: 'maple_lane_draft_chain_spray',
      movement_type: 'issue',
      reason: 'own_use',
      movement_date: cel`today()`,
      from_warehouse: 'WORKSHOP',
      equipment: 'LIFT-1',
      note: 'The chain squeaked.',
    },
  ],
});

const lines = defineSeed(StockMovementLine, {
  env,
  externalId: ['stock_movement', 'item'],
  records: [
    { stock_movement: 'maple_lane_draft_spare_parts', item: 'BLD-300', quantity: 2, unit: PIECE, unit_cost: 64.5 },
    { stock_movement: 'maple_lane_draft_spare_parts', item: 'BLT-V13', quantity: 6, unit: PIECE, unit_cost: 11.8 },
    { stock_movement: 'maple_lane_draft_spare_parts', item: 'FLT-AIR', quantity: 3, unit: PIECE, unit_cost: 18.4 },
    { stock_movement: 'maple_lane_draft_spare_parts', item: 'FLT-DUST', quantity: 2, unit: BOX, unit_cost: 96 },
    { stock_movement: 'maple_lane_draft_spare_parts', item: 'LUB-CHAIN', quantity: 1, unit: CARTON, unit_cost: 82.8 },
    { stock_movement: 'maple_lane_draft_spare_parts', item: 'LUB-GEAR', quantity: 2, unit: US_GALLON, unit_cost: 46 },
    { stock_movement: 'maple_lane_draft_chain_spray', item: 'LUB-CHAIN', quantity: 1, unit: PIECE },
  ],
});

/** Spare parts of the machines: their units, a delivery and what one machine took. */
export const maintenanceParts: Seed[] = [units, movements, lines];
