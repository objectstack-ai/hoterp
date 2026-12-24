import { defineReport } from '@objectstack/spec/ui';

const byMachine = {
  type: 'summary' as const,
  rows: ['equipment', 'kind'],
  order: [{ by: 'equipment', direction: 'asc' as const }],
  // It opens without a period, as Stock on a Past Date does. Both ends have to be entered.
  dateRange: { dimension: 'done_on', defaultRange: 'custom' as const, allowCustomRange: true },
  exportOptions: { formats: ['xlsx' as const, 'csv' as const] },
};

/** For everybody. The cost has a report of its own, because one that names it is refused whole to who may not see it. */
export const MaintenanceByMachine = defineReport({
  name: 'erp_maintenance_by_machine',
  label: 'Work Done by Machine',
  description: 'The done jobs of each machine and the hours worked on them.',
  dataset: 'erp_maintenance_job',
  values: ['jobs', 'hours_worked'],
  runtimeFilter: { status: 'done' },
  ...byMachine,
});

/** Rule 168: a cost is entered on a job in any state, such as one that was cancelled after the firm had come. So this counts each job that has one. */
export const MaintenanceCostByMachine = defineReport({
  name: 'erp_maintenance_cost_by_machine',
  label: 'Cost of Outside Work by Machine',
  description: 'What outside firms charged, without tax. With a period, only for the jobs done in it.',
  dataset: 'erp_maintenance_cost',
  values: ['jobs_with_cost', 'outside_cost'],
  runtimeFilter: { outside_cost: { $ne: null } },
  ...byMachine,
});
