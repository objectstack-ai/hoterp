import { defineReport } from '@objectstack/spec/ui';

/**
 * Rule 173. What was taken and what was brought back are two rows: src/datasets/maintenance-parts.dataset.ts says why they are not one number. A table, because it
 * has no totals: those of a summary or a matrix would add what was brought back to what was taken, and pieces to litres.
 */
export const PartsByMachine = defineReport({
  name: 'erp_parts_by_machine',
  label: 'Parts Used by Machine',
  description: 'What was taken out of stock for each machine (issue), and what was brought back (receipt).',
  type: 'tabular',
  dataset: 'erp_maintenance_parts',
  rows: ['equipment', 'item', 'item_code', 'unit', 'movement_type'],
  values: ['quantity'],
  order: [{ by: 'equipment', direction: 'asc' }, { by: 'item', direction: 'asc' }, { by: 'movement_type', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
