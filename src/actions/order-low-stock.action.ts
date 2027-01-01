import { defineAction } from '@objectstack/spec/ui';
import { orderLowStock } from '../logic/orders/order-low-stock.js';
import { refusals } from '../posting/refusals.js';
import { OVER_BLANKET, TICKED_ROWS } from './ticked.js';

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const OrderLowStock = defineAction({
  name: 'erp_order_low_stock',
  label: 'Order',
  objectName: 'erp_reorder_level',
  icon: 'shopping-cart',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders for what is low now, one for each supplier. What drafts already ask for is not ordered again.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  // A dialog and no message: 19.0.0 shows no message of an action that runs once for several ticked rows. A part that is not in the answer is not shown.
  resultDialog: {
    title: 'Draft Purchase Orders',
    description: 'Check them under Purchase Orders, then confirm them.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table', columns: [{ path: 'order', label: 'Order', recordLink: { object: 'erp_purchase_order', recordId: 'id' } }, { path: 'supplier', label: 'Supplier' }, { path: 'lines', label: 'Lines' }] },
      OVER_BLANKET,
      {
        path: 'on_drafts',
        label: 'Not Ordered Again: Drafts Already Ask for It',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      {
        path: 'partly',
        label: 'Only the Rest Ordered: Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'no_supplier', label: 'Not Ordered: No Active Preferred Supplier', format: 'text' },
      { path: 'not_low', label: 'Not Ordered: Not Low', format: 'text' },
      { path: 'planned', label: 'Not Ordered: Planned by Need. See Suggestions, view To Order', format: 'text' },
      {
        path: 'part_on_drafts',
        label: 'Not Ordered, but Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_ORDER'),
  handler: orderLowStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
