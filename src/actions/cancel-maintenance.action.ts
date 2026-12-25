import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { COUNTS_ON, ENDS_STANDSTILL, JOB_BUTTON_REFUSALS, jobButtonBody, REFUSE_CLOSED, STANDSTILL_REFUSALS, TEXTS_BEFORE } from '../maintenance/job-buttons.js';
import { NOTICES } from '../maintenance/notices.js';
import { runsAgain } from '../maintenance/runs-again.js';
import { refusals } from '../posting/refusals.js';

/**
 * Whether the job was due is asked while it is still unfinished: *next due* is then that of the jobs before it. What it skipped is kept on the job, because the plan
 * counts on from it (rule 157).
 */
const CANCEL = `
pressedBy('erp_work_on_maintenance');
const title = await ctx.text('title', holes('job', 'machine'));
const message = await ctx.text('message', holes('subject', 'reason'));
return ctx.api.transaction(async () => {
  const { machine, job, plan, today } = await takeOwn();
  const { job_number } = job;
  if (plan && !callerMay('erp_manage_maintenance')) throw { code: 'CANCEL_NOT_ALLOWED', params: { job: job_number, plan: plan.name } };
  refuseClosed(job);
  if (isEmpty(input.reason)) throw { code: 'CANCEL_REASON_MISSING', params: { job: job_number } };

  const skipped = plan ? skips(plan, job, today, machine.meter_run) : { cancelled_when_due: false };
  await Jobs.update({
    id: job.id, status: 'cancelled', cancelled_on: today, ...skipped, cancellation_reason: input.reason, meter_unit: machine.meter_unit,
    overdue: false, overdue_since: null, machine_stands_still: false,
  });
  if (skipped.cancelled_when_due) await planCountsOn(plan); // otherwise nothing is skipped, and next due stays
  await endsWith(machine, today, today);
  const drafts = await ctx.api.object('erp_stock_movement').find({
    where: { maintenance_job: job.id, status: 'draft', movement_type: 'issue' }, orderBy: [{ field: 'movement_number', order: 'asc' }], fields: ['movement_number'], limit: 1000,
  });
  await tell([job.reported_by], {
    about: 'cancelled|' + job.id + '|' + Date.now(), maintenance_job: job.id,
    title: filled(title, { job: job_number, machine: machine.name }),
    message: filled(message, { subject: job.subject, reason: input.reason }),
  });
  return drafts.length ? { outcome: 'drafts', drafts: drafts.map(({ movement_number }) => movement_number).join(', ') } : {};
}, { require: true });
`;

/** Rules 157 and 166, and 170 for the machine. A job with a plan is for who holds `erp_manage_maintenance`: the body checks that. */
export const CancelMaintenance = defineAction({
  name: 'erp_cancel_maintenance',
  label: 'Cancel Job',
  objectName: 'erp_maintenance_job',
  icon: 'ban',
  type: 'script',
  order: 8,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.status in ['open', 'in_progress']`,
  description: 'For a planned job that is due it means: not this time. Its plan then counts on from today, or from the day it is due if that is later.',
  submitText: 'Cancel Job',
  params: [{ name: 'reason', label: 'Why', type: 'textarea', required: true }, ...runsAgain],
  successMessage: '{{ record.job_number }} is cancelled.',
  outcomeMessages: { drafts: '{{ record.job_number }} is cancelled. Parts were asked for it on these drafts: {{ result.drafts }}.' },
  refreshAfter: true,
  refusals: refusals(
    ...JOB_BUTTON_REFUSALS, 'CANCEL_NOT_ALLOWED', 'JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', 'CANCEL_REASON_MISSING', 'TIME_WITHOUT_ANSWER', 'RUNS_SINCE_MISSING',
    ...STANDSTILL_REFUSALS,
  ),
  // What whoever reported the fault is told (rule 174).
  texts: {
    title: { message: '{{machine}}: {{job}} is cancelled', params: ['machine', 'job'] },
    message: { message: '{{subject}}. Why it was cancelled: {{reason}}', params: ['subject', 'reason'] },
  },
  body: jobButtonBody(CANCEL, REFUSE_CLOSED, COUNTS_ON, ENDS_STANDSTILL, NOTICES, TEXTS_BEFORE),
});
