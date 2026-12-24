import { defineDataset } from '@objectstack/spec/ui';

/** Movements in force that name a machine or a job: the reversed ones and the reversals are left out (rule 173). */
const inForce = { 'stock_movement.status': 'posted', 'stock_movement.reverses': null, 'stock_movement.equipment': { $ne: null } };
const ofType = (movement_type: 'issue' | 'receipt') => ({ ...inForce, 'stock_movement.movement_type': movement_type });
const quantity = { aggregate: 'sum' as const, field: 'base_quantity', format: '0,0.[00000]' };

/** Rule 173, *used*: what was taken out for a machine or a job less what was brought back, by item, in its base unit. For whoever may read stock movements. */
export const MaintenancePartsDataset = defineDataset({
  name: 'erp_maintenance_parts',
  label: 'Parts Used',
  object: 'erp_stock_movement_line',
  include: ['item', 'stock_movement'],
  dimensions: [
    { name: 'equipment', field: 'stock_movement.equipment', type: 'lookup', label: 'Machine', description: 'The machine the parts were for.', synonyms: ['equipment'] },
    { name: 'maintenance_job', field: 'stock_movement.maintenance_job', type: 'lookup', label: 'Job', description: 'The maintenance job the parts were for.', synonyms: ['work order'] },
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The part.', synonyms: ['spare part'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the part.', synonyms: ['article number'] },
    // Quantities are added per unit only, so whatever shows a quantity shows this too.
    { name: 'unit', field: 'item.base_unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    { name: 'movement_date', field: 'stock_movement.movement_date', type: 'date', label: 'Date', description: 'The day they were taken or brought back.', synonyms: ['day'] },
  ],
  measures: [
    { name: 'taken', ...quantity, filter: ofType('issue'), label: 'Taken', description: 'What was taken out of stock.', synonyms: ['issued'] },
    { name: 'brought_back', ...quantity, filter: ofType('receipt'), label: 'Brought Back', description: 'What was brought back unused.', synonyms: ['returned'] },
    {
      name: 'used', label: 'Used', description: 'What was taken out less what was brought back.', synonyms: ['consumed'], format: '0,0.[00000]',
      derived: { op: 'difference', of: ['taken', 'brought_back'] },
    },
  ],
});
