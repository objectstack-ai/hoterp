import { defineView } from '@objectstack/spec';
import { approvalViews } from './approval-views.js';

const data = { provider: 'object' as const, object: 'erp_sales_order' };
const columns = [
  { field: 'order_number', link: true },
  { field: 'customer' },
  { field: 'status' },
  { field: 'delivered' },
  { field: 'order_date' },
  { field: 'customer_order_number' },
  { field: 'warehouse' },
  { field: 'reserve_stock' },
  { field: 'total' },
];
// Orders that were brought over from another program are confirmed many at once.
const bulkActionDefs = [{
  name: 'erp_confirm_sales_orders', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_sales_orders'], label: 'Confirm', icon: 'check',
  confirmText: 'Confirm {{ count }} orders? The one promised earliest takes its stock first. To change an order afterwards, reopen it.',
}];
// Rule 51 of docs/stages/03/design.md: all orders of a customer on one bill.
const billOrders = { name: 'erp_bill_sales_orders', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: 'Bill', icon: 'receipt' };
// Rule 58: what came back of all of them.
const creditOrders = { name: 'erp_credit_sales_orders', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_money'], label: 'Credit', icon: 'receipt-text' };
const sort = [{ field: 'order_number', order: 'desc' as const }];

export const SalesOrderViews = defineView({
  list: { label: 'All Sales Orders', type: 'grid', data, columns, sort, bulkActionDefs: [...bulkActionDefs, billOrders, creditOrders] },
  listViews: {
    confirmed: { label: 'Confirmed', type: 'grid', data, columns, sort, bulkActionDefs: [billOrders, creditOrders], filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }] },
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, bulkActionDefs, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    ...approvalViews(data, 'order_number', ['customer'], ['status', 'order_date', 'total']),
  },
});
