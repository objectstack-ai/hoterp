import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { cancel } from '../logic/maintenance/cancel.js';
import { JOB_BUTTON_REFUSALS, STANDSTILL_REFUSALS } from '../maintenance/refusals.js';
import { runsAgain } from '../maintenance/runs-again.js';
import { refusals } from '../posting/refusals.js';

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
  handler: cancel,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
