import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reopen } from '../logic/maintenance/reopen.js';
import { JOB_BUTTON_REFUSALS } from '../maintenance/refusals.js';
import { refusals } from '../posting/refusals.js';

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
  handler: reopen,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
