import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { finish } from '../logic/maintenance/finish.js';
import { JOB_BUTTON_REFUSALS, READING_REFUSALS, STANDSTILL_REFUSALS } from '../maintenance/refusals.js';
import { runsAgain } from '../maintenance/runs-again.js';
import { refusals } from '../posting/refusals.js';

/** Rules 164 and 165, and 170 for the machine. ⛔ The function does not name the cost: whoever may not see it would get 404. */
export const FinishMaintenance = defineAction({
  name: 'erp_finish_maintenance',
  label: 'Finish',
  objectName: 'erp_maintenance_job',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.status in ['open', 'in_progress']`,
  description: 'Every step needs a result first.',
  submitText: 'Finish',
  params: [
    { name: 'done_on', label: 'Done On', type: 'date', helpText: 'Leave empty for today.' },
    { field: 'work_done', defaultFromRow: true, helpText: 'A repair needs it.' },
    { field: 'hours_worked', defaultFromRow: true },
    { name: 'reading', label: 'Meter Shows', type: 'number', helpText: 'Only for a machine with a meter. A plan that goes by the meter needs it.' },
    ...runsAgain,
  ],
  successMessage: '{{ record.job_number }} is done.',
  outcomeMessages: { repair: '{{ record.job_number }} is done. {{ result.repair }} is a new repair for the steps that are not OK.' },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a maintenance job. Every step of the job needs a result first, and a note where it was put right or is not OK. A repair needs the work done. The job of a plan that goes by the meter needs what the meter shows. Steps that are not OK make a new repair, which the answer names.',
  },
  refusals: refusals(
    ...JOB_BUTTON_REFUSALS, 'JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', 'DATE_IN_FUTURE', 'DONE_TOO_EARLY', 'JOB_INCOMPLETE', 'TIME_WITHOUT_ANSWER', 'RUNS_SINCE_MISSING',
    ...STANDSTILL_REFUSALS, ...READING_REFUSALS,
  ),
  // What whoever reported the fault is told (rule 174).
  texts: {
    title: { message: '{{machine}}: {{job}} is done', params: ['machine', 'job'] },
    message: { message: '{{subject}}. What was done: {{work_done}}', params: ['subject', 'work_done'] },
  },
  handler: finish,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
