import { defineReport } from '@objectstack/spec/ui';

/** Rule 173 for one job after the other, the newest first. Two tables without totals, for the reasons in parts-by-machine.report.ts. What names a machine and no job is only in those. */
const byJob = {
  type: 'tabular' as const,
  rows: ['maintenance_job', 'equipment', 'item', 'item_code', 'unit'],
  runtimeFilter: { maintenance_job: { $ne: null } },
  order: [{ by: 'maintenance_job', direction: 'desc' as const }, { by: 'item', direction: 'asc' as const }],
  dateRange: { dimension: 'movement_date', defaultRange: 'custom' as const, allowCustomRange: true },
  exportOptions: { formats: ['xlsx' as const, 'csv' as const] },
};
export const PartsTakenByJob = defineReport({
  name: 'erp_parts_taken_by_job',
  label: 'Parts Taken by Job',
  description: 'What was taken out of stock for each maintenance job. Some of it may have been brought back.',
  dataset: 'erp_parts_taken',
  values: ['taken'],
  ...byJob,
});
export const PartsBroughtBackByJob = defineReport({
  name: 'erp_parts_brought_back_by_job',
  label: 'Parts Brought Back by Job',
  description: 'What was taken for each maintenance job and came back unused.',
  dataset: 'erp_parts_brought_back',
  values: ['brought_back'],
  ...byJob,
});
