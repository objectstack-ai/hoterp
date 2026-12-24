import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { runsAgain } from '../maintenance/runs-again.js';
import { notBuiltYet } from './not-built-yet.js';

/** Card 4: rules 157 and 166, and 170 with card 5's `endStandstill`. A job with a plan is for who holds `erp_manage_maintenance`: the body checks that. */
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
  ...notBuiltYet(['erp_work_on_maintenance']),
});
