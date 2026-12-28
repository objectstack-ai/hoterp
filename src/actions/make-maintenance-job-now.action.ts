import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { makeJobNow } from '../logic/maintenance/make-job-now.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 159. It only inserts the job: the hooks of a new job do the rest (src/hooks/maintenance-job.hook.ts).
 * All of it is one transaction that ends with the button: when the platform stops the button because it took too long, no job is left behind the error.
 * The body has the system's rights, so it checks for the caller that they may see the plan and may make its job.
 */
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
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'MACHINE_INACTIVE', 'PLAN_INACTIVE', 'PLAN_HAS_JOB', 'DOCUMENT_BUSY'),
  handler: makeJobNow,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
