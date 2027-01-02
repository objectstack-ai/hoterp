import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { orderRequested } from '../logic/orders/order-requested.js';
import { refusals } from '../posting/refusals.js';
import { OVER_BLANKET, TICKED_ROWS } from './ticked.js';

/** Rule 47 on request lines. Runs once for all ticked lines: the view *To Order* names it (`bulkActionDefs`). */
export const OrderRequested = defineAction({
  name: 'erp_order_requested',
  label: 'Order',
  objectName: 'erp_purchase_request_line',
  icon: 'shopping-cart',
  type: 'script',
  order: 1,
  ...TICKED_ROWS,
  visible: P`record.open_quantity != null && record.open_quantity > 0`,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders of what is still open, one for each supplier. What drafts already ask for is not ordered again.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
    {
      name: 'warehouse', label: 'Warehouse for Lines without One', type: 'lookup', reference: 'erp_warehouse',
      helpText: 'Written on the request too. A line that has a warehouse keeps it, and a service gets none.',
    },
  ],
  // A dialog and no message, as on reorder levels: order-low-stock.action.ts.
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
        columns: [{ path: 'line', label: 'Request Line' }, { path: 'drafts', label: 'Drafts' }],
      },
      {
        path: 'partly',
        label: 'Only the Rest Ordered: Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'line', label: 'Request Line' }, { path: 'drafts', label: 'Drafts' }],
      },
      {
        path: 'waits',
        label: 'Not Ordered: The Request Waits for an Approval',
        format: 'table',
        columns: [{ path: 'line', label: 'Request Line' }, { path: 'people', label: 'Asked' }],
      },
      { path: 'no_supplier', label: 'Not Ordered: No Active Preferred Supplier', format: 'text' },
      { path: 'no_warehouse', label: 'Not Ordered: No Warehouse. Choose One When You Press Order, or Set One on the Line', format: 'text' },
      { path: 'named', label: 'Not Ordered: No Warehouse, and on an Order Already. Order the Rest by Hand', format: 'text' },
      { path: 'no_item', label: 'Not Ordered: No Item Yet. Set One on the Line', format: 'text' },
      { path: 'item_inactive', label: 'Not Ordered: The Item Is Inactive. Set Another One on the Line, or Make It Active Again', format: 'text' },
      { path: 'not_open', label: 'Not Ordered: Nothing Open', format: 'text' },
      {
        path: 'part_on_drafts',
        label: 'Not Ordered, but Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'line', label: 'Request Line' }, { path: 'drafts', label: 'Drafts' }],
      },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_ORDER'),
  handler: orderRequested,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
