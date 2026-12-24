import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_purchase_order_line' };
const columns = [
  { field: 'purchase_order', link: true },
  { field: 'item' },
  { field: 'open_quantity' },
  { field: 'expected_on' },
  { field: 'warehouse' },
];

/** *To Receive*: what is open, late lines first. The buttons run once for all ticked lines, also of several orders. */
export const PurchaseOrderLineViews = defineView({
  // No menu opens this one. The lines on an order's page take their order from it.
  list: { label: 'All Lines', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }] },
  listViews: {
    to_receive: {
      label: 'To Receive',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'open_quantity', operator: 'greater_than', value: 0 }],
      sort: [{ field: 'expected_on', order: 'asc' }],
      userActions: { editInline: false },
      bulkActionDefs: [
        { name: 'erp_receive_lines', operation: 'custom', execution: 'aggregate', label: 'Receive', icon: 'package-check' },
        { name: 'erp_change_purchase_dates', operation: 'custom', execution: 'aggregate', label: 'Change Dates', icon: 'calendar' },
      ],
    },
  },
});
