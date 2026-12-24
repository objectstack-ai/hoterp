import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { runsAgain } from '../maintenance/runs-again.js';
import { notBuiltYet } from './not-built-yet.js';

/** Card 4: rules 164 and 165, and 170 with card 5's `endStandstill`. ⛔ The body does not name the cost: whoever may not see it would get 404. */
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
    ...runsAgain,
  ],
  successMessage: '{{ record.job_number }} is done.',
  outcomeMessages: { repair: '{{ record.job_number }} is done. {{ result.repair }} is a new repair for the steps that are not OK.' },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a maintenance job. Every step of the job needs a result first, and a note where it was put right or is not OK. A repair needs the work done. Steps that are not OK make a new repair, which the answer names.',
  },
  ...notBuiltYet(['erp_work_on_maintenance']),
});
