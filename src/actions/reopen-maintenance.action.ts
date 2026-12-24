import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 4: rule 167. */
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
  ...notBuiltYet(['erp_manage_maintenance']),
});
