import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { askForParts } from '../logic/maintenance/ask-for-parts.js';
import { refusals } from '../posting/refusals.js';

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
  refusals: refusals(
    'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', 'NOTHING_TO_ASK_FOR', 'WAREHOUSE_INACTIVE', 'SERVICE_NOT_IN_STOCK', 'DOCUMENT_BUSY',
  ),
  // What the keeper is told (rule 174).
  texts: {
    title: { message: '{{draft}} asks for the parts of {{job}}', params: ['draft', 'job'] },
    message: { message: '{{machine}}: {{subject}}. Check the draft, hand the parts out from {{warehouse}} and post it.', params: ['machine', 'subject', 'warehouse'] },
  },
  handler: askForParts,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
