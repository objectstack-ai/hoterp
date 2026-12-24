import { defineReport } from '@objectstack/spec/ui';

/**
 * Rule 173. Two reports: src/datasets/maintenance-parts.dataset.ts says why. Each is a table, because it has no totals: those of a summary or a matrix would add
 * pieces to litres.
 */
const byMachine = {
  type: 'tabular' as const,
  rows: ['equipment', 'item', 'item_code', 'unit'],
  order: [{ by: 'equipment', direction: 'asc' as const }, { by: 'item', direction: 'asc' as const }],
  exportOptions: { formats: ['xlsx' as const, 'csv' as const] },
};
export const PartsTakenByMachine = defineReport({
  name: 'erp_parts_taken_by_machine',
  label: 'Parts Taken by Machine',
  description: 'What was taken out of stock for each machine. Some of it may have been brought back.',
  dataset: 'erp_parts_taken',
  values: ['taken'],
  ...byMachine,
});
export const PartsBroughtBackByMachine = defineReport({
  name: 'erp_parts_brought_back_by_machine',
  label: 'Parts Brought Back by Machine',
  description: 'What was taken for each machine and came back unused.',
  dataset: 'erp_parts_brought_back',
  values: ['brought_back'],
  ...byMachine,
});
