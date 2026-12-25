import { defineAction } from '@objectstack/spec/ui';
import { enterCost } from '../logic/maintenance/enter-cost.js';
import { refusals } from '../posting/refusals.js';

/** Rule 168. In any state, because the bill comes later. */
export const EnterMaintenanceCost = defineAction({
  name: 'erp_enter_maintenance_cost',
  label: 'Enter Cost',
  objectName: 'erp_maintenance_job',
  icon: 'receipt',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_see_maintenance_costs'],
  description: 'What the outside firm charged. It is for information only and posts nothing.',
  submitText: 'Save',
  params: [{ field: 'outside_cost', defaultFromRow: true, helpText: 'Without tax. Leave empty to remove it.' }],
  successMessage: 'The cost of {{ record.job_number }} is saved.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'COST_NOT_POSSIBLE'),
  handler: enterCost,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
