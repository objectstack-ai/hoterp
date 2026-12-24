import { defineReport } from '@objectstack/spec/ui';

/** Rule 173. What was taken and what was brought back stand side by side: src/datasets/maintenance-parts.dataset.ts says why they are not one number. */
export const PartsByMachine = defineReport({
  name: 'erp_parts_by_machine',
  label: 'Parts Used by Machine',
  description: 'What was taken out of stock for each machine (issue), and what was brought back (receipt).',
  type: 'matrix',
  dataset: 'erp_maintenance_parts',
  rows: ['equipment', 'item', 'item_code', 'unit'],
  columns: ['movement_type'],
  values: ['quantity'],
  order: [{ by: 'equipment', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
