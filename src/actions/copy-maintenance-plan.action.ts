import { defineAction } from '@objectstack/spec/ui';
import { copyPlan } from '../logic/maintenance/copy-plan.js';
import { JOB_BUTTON_REFUSALS } from '../maintenance/refusals.js';
import { refusals } from '../posting/refusals.js';

export const CopyMaintenancePlan = defineAction({
  name: 'erp_copy_maintenance_plan',
  label: 'Copy to Other Equipment',
  objectName: 'erp_maintenance_plan',
  icon: 'copy',
  type: 'script',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_manage_maintenance'],
  description: 'Makes the same plan, with its steps and parts, for other machines.',
  submitText: 'Copy',
  params: [
    {
      name: 'machines', label: 'Machines', type: 'lookup', reference: 'erp_equipment', multiple: true, required: true,
      helpText: 'A plan by run goes only to machines whose meter counts in the same unit and has been read.',
    },
    { name: 'first_due_on', label: 'First Due On', type: 'date', helpText: 'For a plan by time. A plan by run counts from what each machine has run now.' },
  ],
  successMessage: 'New plans: {{ result.copies }}.',
  outcomeMessages: {
    some: 'New plans: {{ result.copies }}. Left out, because they have a plan of this name already, or a meter that does not fit or was never read: {{ result.left_out }}.',
    none: 'Nothing was copied. These have a plan of this name already, or a meter that does not fit or was never read: {{ result.left_out }}.',
  },
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'FIRST_DATE_MISSING', 'TOO_MANY_MACHINES'),
  handler: copyPlan,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
