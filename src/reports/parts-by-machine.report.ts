import { defineReport } from '@objectstack/spec/ui';

/** Rule 173. A table without totals: a summary would add pieces and litres, which the platform refuses. */
export const PartsByMachine = defineReport({
  name: 'erp_parts_by_machine',
  label: 'Parts Used by Machine',
  description: 'What was taken out of stock for each machine, less what was brought back.',
  type: 'tabular',
  dataset: 'erp_maintenance_parts',
  rows: ['equipment', 'item', 'item_code', 'unit'],
  values: ['used'],
  order: [{ by: 'equipment', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
