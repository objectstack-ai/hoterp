import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { sendToSupplier } from '../logic/outside/send-to-supplier.js';
import { refusals } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';

/** Rule 274 of docs/stages/05/design.md, on an outside operation. */
export const SendOutsideWork = defineAction({
  name: 'erp_send_outside_work',
  label: 'Send',
  objectName: 'erp_work_order_operation',
  icon: 'send',
  type: 'script',
  order: 3,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`has(record.service) && record.service != null && record.released == true`,
  description: 'Makes draft issues of the materials that the supplier needs for {{ record.name }}, with the pieces that are ready to go.',
  successMessage: 'Draft issues are made: {{ result.issues }}. Post them when the goods leave.',
  outcomeMessages: {
    partly: 'Draft issues are made: {{ result.issues }}. This much is not in the stock, is reserved, or is on other drafts: {{ result.missing }}.',
    partly_and_aside:
      'Draft issues are made: {{ result.issues }}. This much is missing: {{ result.missing }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  refusals: refusals(...WORK_ORDER_REFUSALS, 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_SEND'),
  handlerReads: {
    supplier: 'Whom the pieces go to is told by name, which the operation shows them too: supplier_name.',
  },
  handler: sendToSupplier,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
