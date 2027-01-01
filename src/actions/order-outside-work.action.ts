import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { orderOutsideWork } from '../logic/outside/order-outside-work.js';
import { refusals } from '../posting/refusals.js';
import { OVER_BLANKET, TICKED_ROWS } from './ticked.js';

/** Rule 273 of docs/stages/05/design.md, for ticked operations of the lists *Outside Work*. */
export const OrderOutsideWork = defineAction({
  name: 'erp_order_outside_work',
  label: 'Order Outside Work',
  objectName: 'erp_work_order_operation',
  icon: 'shopping-cart',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`has(record.service) && record.service != null && record.released == true`,
  description: 'Makes draft purchase orders of what is left to do and not on order yet, one for each supplier.',
  // A dialog and no message, as *Order* on reorder levels has it. A part that is not in the answer is not shown.
  resultDialog: {
    title: 'Draft Purchase Orders',
    description: 'Check them under Purchase Orders, then confirm them.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table', columns: [{ path: 'order', label: 'Order', recordLink: { object: 'erp_purchase_order', recordId: 'id' } }, { path: 'supplier', label: 'Supplier' }, { path: 'lines', label: 'Lines' }] },
      OVER_BLANKET,
      {
        path: 'ordered',
        label: 'Not Ordered Again: These Purchase Orders Have It',
        format: 'table',
        columns: [{ path: 'operation', label: 'Operation' }, { path: 'purchase_orders', label: 'Purchase Orders' }],
      },
      {
        path: 'partly',
        label: 'Only the Rest Ordered: Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'operation', label: 'Operation' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'nothing_left', label: 'Not Ordered: Nothing Left to Do', format: 'text' },
      { path: 'not_released', label: 'Not Ordered: Work Order Not Released', format: 'text' },
      { path: 'in_the_house', label: 'Not Ordered: Done in the House', format: 'text' },
    ],
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes draft purchase orders for outside operations of released work orders, one for each supplier, with what is left to do and not on order yet. A draft binds nobody until it is confirmed. When nothing is left, the answer names the purchase orders that have it, and in `partly` the drafts that already ask for a part.',
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NO_OUTSIDE_WORK_TO_ORDER'),
  handler: orderOutsideWork,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
