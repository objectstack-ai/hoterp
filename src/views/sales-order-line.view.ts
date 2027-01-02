import { defineView } from '@objectstack/spec';
import { orderLineLists } from '../money/to-bill-lists.js';
import { buttonsOf, DELETE_TICKED } from './buttons-of-all.js';

const data = { provider: 'object' as const, object: 'erp_sales_order_line' };
// The order, whose it is and the item first: a phone shows those.
const columns = [
  { field: 'sales_order', link: true },
  { field: 'customer' },
  { field: 'item' },
  { field: 'open_quantity' },
  { field: 'reserved_quantity' },
  { field: 'promised_on' },
  { field: 'reserves_from' },
  { field: 'warehouse' },
];
const filters = [{ field: 'customer' }, { field: 'item' }, { field: 'warehouse' }, { field: 'promised_on', type: 'date-range' as const }];
const release = { name: 'erp_release_lines', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_reserve_stock'], label: 'Release', icon: 'lock-open' };
const ofLines = [
  { name: 'erp_deliver_lines', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_enter_deliveries'], label: 'Deliver', icon: 'truck' },
  { name: 'erp_change_sales_dates', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_sales_orders'], label: 'Change Dates', icon: 'calendar' },
  release,
];
const toBill = orderLineLists('sales');

/**
 * *To Deliver*: what is open, late lines first and lines without a date last. *Reserved*: which orders hold the stock of an item. The buttons run once for
 * all ticked lines, also of several orders.
 */
export const SalesOrderLineViews = defineView({
  // No menu opens this one. The lines on an order's page take their order from it.
  list: { label: 'All Lines', type: 'grid', data, columns, sort: [{ field: 'line_number', order: 'asc' }], bulkActionDefs: [...ofLines, ...buttonsOf(toBill), DELETE_TICKED] },
  listViews: {
    to_deliver: {
      label: 'To Deliver',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'open_quantity', operator: 'greater_than', value: 0 }],
      userFilters: { element: 'dropdown', fields: filters },
      sort: [{ field: 'promised_on', order: 'asc' }],
      userActions: { editInline: false },
      bulkActionDefs: ofLines,
    },
    reserved: {
      label: 'Reserved',
      type: 'grid',
      data,
      columns: [
        { field: 'item' },
        { field: 'warehouse' },
        { field: 'reserved_quantity' },
        { field: 'sales_order', link: true },
        { field: 'customer' },
        { field: 'open_quantity' },
        { field: 'promised_on' },
      ],
      filter: [{ field: 'reserved_quantity', operator: 'greater_than', value: 0 }],
      userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
      sort: [{ field: 'promised_on', order: 'asc' }], // the order in which they are served: a link would be sorted by its id
      userActions: { editInline: false },
      bulkActionDefs: [release],
    },
    ...toBill,
  },
});
