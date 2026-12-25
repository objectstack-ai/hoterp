import { defineView } from '@objectstack/spec';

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
  name: 'erp_confirm_purchase_orders', operation: 'custom' as const, execution: 'aggregate' as const, label: 'Confirm', icon: 'check',
  confirmText: 'Confirm {{ count }} orders? To change an order afterwards, reopen it.',
}];
const sort = [{ field: 'order_number', order: 'desc' as const }];

export const PurchaseOrderViews = defineView({
  list: { label: 'All Purchase Orders', type: 'grid', data, columns, sort, bulkActionDefs },
  listViews: {
    confirmed: { label: 'Confirmed', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'confirmed' }] },
    // With the note, which has the old number of an order that was brought over: its lines are found by it (src/docs/erp_orders_import.md).
    drafts: { label: 'Drafts', type: 'grid', data, columns: [...columns, { field: 'note' }], sort, bulkActionDefs, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
  },
});
