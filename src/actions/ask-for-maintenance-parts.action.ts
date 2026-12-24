import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 6: rule 172. */
export const AskForMaintenanceParts = defineAction({
  name: 'erp_ask_for_maintenance_parts',
  label: 'Ask for Parts',
  objectName: 'erp_maintenance_job',
  icon: 'package-open',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_work_on_maintenance'],
  visible: P`record.status in ['open', 'in_progress']`,
  description: 'Makes a draft issue with every part that has not been asked for yet, and tells the keeper of the warehouse.',
  submitText: 'Ask',
  params: [{ field: 'from_warehouse', objectOverride: 'erp_stock_movement', required: true }],
  successMessage: '{{ result.movement_number }} asks for the parts.',
  refreshAfter: true,
  ...notBuiltYet(['erp_work_on_maintenance']),
});
