import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { COUNTS_ON, JOB_BUTTON_REFUSALS, jobButtonBody } from '../maintenance/job-buttons.js';
import { refusals } from '../posting/refusals.js';

/** The repair that Finish made of a step, and the standstill that it ended, stay as they are. */
const REOPEN = `
pressedBy('erp_manage_maintenance');
return ctx.api.transaction(async () => {
  const { machine, job, plan } = await takeOwn();
  const { job_number } = job;
  if (!['done', 'cancelled'].includes(job.status)) throw { code: 'JOB_NOT_CLOSED', params: { job: job_number } };
  const [later] = plan
    ? await Jobs.find({ where: { plan: plan.id, plan_job_number: { $gt: job.plan_job_number } }, orderBy: [{ field: 'plan_job_number', order: 'asc' }], limit: 1 })
    : [];
  if (later) throw { code: 'PLAN_HAS_LATER_JOB', params: { job: job_number, later: later.job_number, due_on: dayText(later.due_on) } };
  if (!machine.active) throw { code: 'MACHINE_INACTIVE', reason: 'reopen', params: { job: job_number, machine: machineOf(machine) } };

  await Jobs.update({
    id: job.id, status: job.started_at ? 'in_progress' : 'open', done_on: null, cancelled_on: null, cancelled_when_due: false, cancellation_reason: null,
    machine_stands_still: Boolean(machine.standing_still_since),
  });
  await planCountsOn(plan);
}, { require: true });
`;

/** Rule 167. */
export const ReopenMaintenance = defineAction({
  name: 'erp_reopen_maintenance',
  label: 'Reopen',
  objectName: 'erp_maintenance_job',
  icon: 'rotate-ccw',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_manage_maintenance'],
  visible: P`record.status in ['done', 'cancelled']`,
  confirmText: 'Reopen {{ record.job_number }}? When its plan is next due is worked out again.',
  successMessage: '{{ record.job_number }} can be changed again.',
  refreshAfter: true,
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'JOB_NOT_CLOSED', 'PLAN_HAS_LATER_JOB', 'MACHINE_INACTIVE'),
  body: jobButtonBody(REOPEN, COUNTS_ON),
});
