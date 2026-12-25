import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { start } from '../logic/maintenance/start.js';
import { JOB_BUTTON_REFUSALS, STANDSTILL_REFUSALS } from '../maintenance/refusals.js';
import { refusals } from '../posting/refusals.js';

/** Rule 163. */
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
    { name: 'stands_still', label: 'The Machine Stands Still for the Work', type: 'boolean', defaultValue: false, helpText: 'Begins a standstill now, unless it stands still already.' },
  ],
  successMessage: '{{ record.job_number }} is in progress.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Starts an open maintenance job: it is in progress from then on. A job that nobody is assigned to is assigned to the caller.',
  },
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'JOB_ALREADY_STARTED', 'JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', ...STANDSTILL_REFUSALS),
  handler: start,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
