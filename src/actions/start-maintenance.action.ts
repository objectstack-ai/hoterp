import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BEGINS_STANDSTILL, JOB_BUTTON_REFUSALS, jobButtonBody, REFUSE_CLOSED, STANDSTILL_REFUSALS } from '../maintenance/job-buttons.js';
import { refusals } from '../posting/refusals.js';

const START = `
pressedBy('erp_work_on_maintenance');
return ctx.api.transaction(async () => {
  const { machine, job } = await takeOwn();
  refuseClosed(job);
  if (job.status !== 'open') throw { code: 'JOB_ALREADY_STARTED', params: { job: job.job_number } };
  const now = new Date().toISOString();
  const standstill = input.stands_still ? await standsStillFrom(machine, { since: now, cause: 'maintenance' }) : null;
  await Jobs.update({ id: job.id, status: 'in_progress', started_at: now, assigned_to: job.assigned_to || ctx.user.id });
  if (standstill) await standstill.ofJob(job.id);
}, { require: true });
`;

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
  body: jobButtonBody(START, REFUSE_CLOSED, BEGINS_STANDSTILL),
});
