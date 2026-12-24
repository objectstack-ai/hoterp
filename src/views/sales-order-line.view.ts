import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_sales_order_line' };
const columns = [
  { field: 'sales_order', link: true },
  { field: 'item' },
  { field: 'open_quantity' },
  { field: 'reserved_quantity' },
  { field: 'promised_on' },
  { field: 'warehouse' },
];

/** *To Deliver*: what is open, late lines first. The buttons run once for all ticked lines, also of several orders. */
export const SalesOrderLineViews = defineView({
  // No menu opens this one. The lines on an order's page take their order from it.
  list: { label: 'All Lines', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }] },
  listViews: {
    to_deliver: {
      label: 'To Deliver',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'open_quantity', operator: 'greater_than', value: 0 }],
      sort: [{ field: 'promised_on', order: 'asc' }],
      userActions: { editInline: false },
      bulkActionDefs: [
        { name: 'erp_deliver_lines', operation: 'custom', execution: 'aggregate', label: 'Deliver', icon: 'truck' },
        { name: 'erp_change_sales_dates', operation: 'custom', execution: 'aggregate', label: 'Change Dates', icon: 'calendar' },
        { name: 'erp_release_lines', operation: 'custom', execution: 'aggregate', label: 'Release', icon: 'lock-open' },
      ],
    },
  },
});
