import { defineDataset } from '@objectstack/spec/ui';

/**
 * Rule 173: what was taken out for a machine or a job, and what was brought back, by item, in its base unit. For whoever may read stock movements. *Used* is the
 * first less the second.
 *
 * PLATFORM-GAP: a measure of a line cannot be limited by a field of its movement, because lines take their rights from the movement and are therefore not read by a
 * join (objectstack-ai/objectstack#33878). A whole dataset can. So these are two datasets, and one of both would add what was brought back to what was taken.
 */
const parts = (type: 'issue' | 'receipt') => ({
  object: 'erp_stock_movement_line',
  include: ['item', 'stock_movement'],
  // Movements in force that name a machine or a job: the reversed ones and the reversals are left out.
  filter: { 'stock_movement.movement_type': type, 'stock_movement.status': 'posted', 'stock_movement.reverses': null, 'stock_movement.equipment': { $ne: null } },
  dimensions: [
    { name: 'equipment', field: 'stock_movement.equipment', type: 'lookup' as const, label: 'Machine', description: 'The machine the parts were for.', synonyms: ['equipment'] },
    { name: 'maintenance_job', field: 'stock_movement.maintenance_job', type: 'lookup' as const, label: 'Job', description: 'The maintenance job the parts were for.', synonyms: ['work order'] },
    { name: 'item', field: 'item', type: 'lookup' as const, label: 'Item', description: 'The part.', synonyms: ['spare part'] },
    { name: 'item_code', field: 'item.code', type: 'string' as const, label: 'Item Code', description: 'The code of the part.', synonyms: ['article number'] },
    // Quantities are added per unit only, so whatever shows a quantity shows this too.
    { name: 'unit', field: 'item.base_unit', type: 'string' as const, label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    // Of the line itself, or a report could not be narrowed to a period: src/objects/stock-movement-line.object.ts.
    { name: 'movement_date', field: 'machine_date', type: 'date' as const, label: 'Date', description: 'The day of the movement.', synonyms: ['day'] },
  ],
});
const quantity = { aggregate: 'sum' as const, field: 'base_quantity', format: '0,0.[00000]' };

export const PartsTakenDataset = defineDataset({
  name: 'erp_parts_taken',
  label: 'Parts Taken',
  ...parts('issue'),
  measures: [
    {
      ...quantity, name: 'taken', label: 'Taken',
      description: 'Taken out of stock for a machine or a job. What was used is this less what was brought back.', synonyms: ['parts taken', 'parts used'],
    },
  ],
});
export const PartsBroughtBackDataset = defineDataset({
  name: 'erp_parts_brought_back',
  label: 'Parts Brought Back',
  ...parts('receipt'),
  measures: [
    {
      ...quantity, name: 'brought_back', label: 'Brought Back',
      description: 'Taken for a machine or a job and brought back unused. What was used is what was taken less this.', synonyms: ['parts returned'],
    },
  ],
});
