import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 3: rule 159. It only inserts the job: the hooks of a new job do the rest (src/hooks/maintenance-job.hook.ts). */
export const MakeMaintenanceJobNow = defineAction({
  name: 'erp_make_maintenance_job_now',
  label: 'Make Job Now',
  objectName: 'erp_maintenance_plan',
  icon: 'calendar-plus',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.active == true`,
  description: 'Makes the next job of this plan at once, also when it is not due yet.',
  successMessage: '{{ result.job_number }} is made.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_maintenance_job/record/${result.id}' },
  ...notBuiltYet(['erp_work_on_maintenance']),
});
