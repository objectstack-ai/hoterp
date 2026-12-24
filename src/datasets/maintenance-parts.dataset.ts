import { defineDataset } from '@objectstack/spec/ui';

/**
 * Rule 173, *used*: what was taken out for a machine or a job, and what was brought back, by item, in its base unit. For whoever may read stock movements.
 *
 * Whatever shows it shows the two side by side, by `movement_type`, and never their sum.
 * PLATFORM-GAP: a measure of a line cannot be limited by a field of its movement, because lines take their rights from the movement and are therefore not read by a
 * join. So the two cannot be two measures, nor one the difference of them (docs/stages/06-equipment/trials.md).
 */
export const MaintenancePartsDataset = defineDataset({
  name: 'erp_maintenance_parts',
  label: 'Parts Used',
  object: 'erp_stock_movement_line',
  include: ['item', 'stock_movement'],
  // Movements in force that name a machine or a job: the reversed ones and the reversals are left out.
  filter: { 'stock_movement.status': 'posted', 'stock_movement.reverses': null, 'stock_movement.equipment': { $ne: null } },
  dimensions: [
    { name: 'equipment', field: 'stock_movement.equipment', type: 'lookup', label: 'Machine', description: 'The machine the parts were for.', synonyms: ['equipment'] },
    { name: 'maintenance_job', field: 'stock_movement.maintenance_job', type: 'lookup', label: 'Job', description: 'The maintenance job the parts were for.', synonyms: ['work order'] },
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The part.', synonyms: ['spare part'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the part.', synonyms: ['article number'] },
    // Quantities are added per unit only, so whatever shows a quantity shows this too.
    { name: 'unit', field: 'item.base_unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    { name: 'movement_type', field: 'stock_movement.movement_type', type: 'string', label: 'Type', description: 'An issue took them out of stock, a receipt brought them back.', synonyms: ['taken or brought back'] },
    { name: 'movement_date', field: 'stock_movement.movement_date', type: 'date', label: 'Date', description: 'The day they were taken or brought back.', synonyms: ['day'] },
  ],
  measures: [
    {
      name: 'quantity', aggregate: 'sum', field: 'base_quantity', format: '0,0.[00000]', label: 'Quantity',
      description: 'Taken out of stock or brought back, depending on the type. Used is what was taken less what was brought back.', synonyms: ['parts used'],
    },
  ],
});
