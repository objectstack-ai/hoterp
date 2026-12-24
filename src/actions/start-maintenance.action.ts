import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 4: rule 163. */
export const StartMaintenance = defineAction({
  name: 'erp_start_maintenance',
  label: 'Start',
  objectName: 'erp_maintenance_job',
  icon: 'play',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.status == 'open'`,
  description: 'A job that nobody has yet becomes yours.',
  submitText: 'Start',
  params: [
    {
      name: 'stands_still', label: 'The Machine Stands Still for the Work', type: 'boolean', defaultValue: false,
      visible: P`record.machine_stands_still != true`, helpText: 'Yes begins a standstill now.',
    },
  ],
  successMessage: '{{ record.job_number }} is in progress.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Starts an open maintenance job: it is in progress from then on. A job that nobody is assigned to is assigned to the caller.',
  },
  ...notBuiltYet(['erp_work_on_maintenance']),
});
