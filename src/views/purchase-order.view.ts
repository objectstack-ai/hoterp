import { defineView } from '@objectstack/spec';
import { approvalViews } from './approval-views.js';

const data = { provider: 'object' as const, object: 'erp_purchase_order' };
const columns = [
  { field: 'order_number', link: true },
  { field: 'supplier' },
  { field: 'status' },
  { field: 'delivered' },
  { field: 'order_date' },
  { field: 'warehouse' },
  { field: 'total' },
];
// Orders that were brought over from another program are confirmed many at once.
const bulkActionDefs = [{
  name: 'erp_confirm_purchase_orders', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_purchase_orders'], label: 'Confirm', icon: 'check',
  confirmText: 'Confirm {{ count }} orders? To change an order afterwards, reopen it.',
}];
// Rules 69 and 72 of docs/stages/03/design.md: one paper of a supplier may be for several orders.
const billOrders = { name: 'erp_bill_purchase_orders', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: 'Bill', icon: 'receipt' };
const creditOrders = { name: 'erp_credit_purchase_orders', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: 'Credit', icon: 'receipt-text' };
const sort = [{ field: 'order_number', order: 'desc' as const }];

export const PurchaseOrderViews = defineView({
  list: { label: 'All Purchase Orders', type: 'grid', data, columns, sort, bulkActionDefs: [...bulkActionDefs, billOrders, creditOrders] },
  listViews: {
    confirmed: { label: 'Confirmed', type: 'grid', data, columns, sort, bulkActionDefs: [billOrders, creditOrders], filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }] },
    // With the note, which has the old number of an order that was brought over: its lines are found by it (src/docs/erp_setup_orders.md).
    drafts: { label: 'Drafts', type: 'grid', data, columns: [...columns, { field: 'note' }], sort, bulkActionDefs, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    ...approvalViews(data, 'order_number', ['supplier'], ['status', 'order_date', 'total']),
  },
});
