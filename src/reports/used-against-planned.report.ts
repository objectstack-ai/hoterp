import { defineReport } from '@objectstack/spec/ui';

/** Used against planned, for finished work orders. Two reports, because materials have units and operations have minutes. Card 8 of stage 4 owns this file. */
const finished = { order_status: 'finished' };
const period = { dimension: 'finished_on', defaultRange: 'last_30_days' as const, allowCustomRange: true };
const exportOptions = { formats: ['xlsx' as const, 'csv' as const] };

export const MaterialsUsedAgainstPlanned = defineReport({
  name: 'erp_materials_used_against_planned',
  label: 'Materials: Used against Planned',
  description: 'What finished work orders have used of each material, and what was planned.',
  type: 'tabular',
  dataset: 'erp_work_order_material',
  rows: ['order_number', 'item', 'item_code', 'unit'],
  values: ['required', 'used', 'more'],
  runtimeFilter: finished,
  order: [{ by: 'order_number', direction: 'desc' }, { by: 'item_code', direction: 'asc' }],
  dateRange: period,
  exportOptions,
});

export const MinutesUsedAgainstPlanned = defineReport({
  name: 'erp_minutes_used_against_planned',
  label: 'Minutes: Reported against Planned',
  description: 'The minutes that finished work orders took at each operation, and what was planned.',
  type: 'tabular',
  dataset: 'erp_work_order_operation',
  rows: ['order_number', 'operation_number', 'operation', 'work_center'],
  values: ['planned_minutes', 'reported_minutes', 'more'],
  runtimeFilter: finished,
  order: [{ by: 'order_number', direction: 'desc' }, { by: 'operation_number', direction: 'asc' }],
  dateRange: period,
  exportOptions,
});
