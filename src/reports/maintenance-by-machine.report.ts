import { defineReport } from '@objectstack/spec/ui';

/** For everybody. The cost has a report of its own, because one that names it is refused whole to who may not see it. */
export const MaintenanceByMachine = defineReport({
  name: 'erp_maintenance_by_machine',
  label: 'Work Done by Machine',
  description: 'The done jobs of each machine and the hours worked on them.',
  type: 'summary',
  dataset: 'erp_maintenance_job',
  rows: ['equipment', 'kind'],
  values: ['jobs', 'hours_worked'],
  runtimeFilter: { status: 'done' },
  order: [{ by: 'equipment', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});

export const MaintenanceCostByMachine = defineReport({
  name: 'erp_maintenance_cost_by_machine',
  label: 'Cost of Outside Work by Machine',
  description: 'What outside firms charged for the done jobs of each machine, without tax.',
  type: 'summary',
  dataset: 'erp_maintenance_cost',
  rows: ['equipment', 'kind'],
  values: ['outside_cost'],
  runtimeFilter: { status: 'done' },
  order: [{ by: 'equipment', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
