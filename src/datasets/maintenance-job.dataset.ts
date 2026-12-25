import { defineDataset } from '@objectstack/spec/ui';

const dimensions = [
  { name: 'equipment', field: 'equipment', type: 'lookup' as const, label: 'Machine', description: 'The machine the job is for.', synonyms: ['equipment'] },
  { name: 'equipment_code', field: 'equipment.code', type: 'string' as const, label: 'Code', description: 'The code of the machine.', synonyms: ['machine code'] },
  { name: 'kind', field: 'kind', type: 'string' as const, label: 'Kind', description: 'Maintenance or repair.', synonyms: ['type'] },
  { name: 'status', field: 'status', type: 'string' as const, label: 'Status', description: 'Open, in progress, done or cancelled.', synonyms: ['state'] },
  { name: 'done_on', field: 'done_on', type: 'date' as const, label: 'Done On', description: 'The day the work was done.', synonyms: ['finished'] },
];

export const MaintenanceJobDataset = defineDataset({
  name: 'erp_maintenance_job',
  label: 'Maintenance Jobs',
  object: 'erp_maintenance_job',
  include: ['equipment'],
  dimensions,
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field beside the number of the job.
    { name: 'jobs', aggregate: 'count', field: 'subject', label: 'Jobs', description: 'How many jobs.', synonyms: ['work orders'] },
    { name: 'hours_worked', aggregate: 'sum', field: 'hours_worked', format: '0,0.00', label: 'Hours Worked', description: 'The hours entered on the jobs.', synonyms: ['labour'] },
  ],
});

/** What outside work cost. A dataset of its own: one that names a field somebody may not see is refused to them whole. */
export const MaintenanceCostDataset = defineDataset({
  name: 'erp_maintenance_cost',
  label: 'Cost of Outside Work',
  object: 'erp_maintenance_job',
  include: ['equipment'],
  dimensions,
  measures: [
    { name: 'jobs_with_cost', aggregate: 'count', field: 'outside_cost', label: 'Jobs', description: 'How many jobs have such a cost.', synonyms: ['work orders'] },
    { name: 'outside_cost', aggregate: 'sum', field: 'outside_cost', format: '0,0.00', label: 'Cost of Outside Work', description: 'What outside firms charged, without tax.', synonyms: ['repair cost'] },
  ],
});
