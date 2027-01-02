import type { Dashboard } from '@objectstack/spec/ui';
import { reservedOnHold } from './reserved-on-hold.js';

/**
 * Where Sales begins: what customers wait for. A click on a number lists exactly the records it counted. So what has a date or a reservation counts lines,
 * because the lines have those and not the order.
 */
export const SalesHome: Dashboard = {
  name: 'erp_sales_home',
  label: 'Sales Overview',
  description: 'What customers wait for, and which sales orders need somebody.',
  columns: 12,
  widgets: [
    {
      // From today on: what was promised earlier is late, and in the number beside this one.
      id: 'to_deliver_this_week',
      type: 'metric',
      title: 'Lines to Deliver This Week',
      dataset: 'erp_sales_order_line',
      values: ['sales_lines'],
      filter: { open_quantity: { $gt: 0 }, promised_on: { $gte: '{today}', $lte: '{current_week_end}' } },
      layout: { x: 0, y: 0, w: 3, h: 2 },
    },
    {
      id: 'late_to_deliver',
      type: 'metric',
      title: 'Late Lines to Deliver',
      dataset: 'erp_sales_order_line',
      values: ['sales_lines'],
      filter: { open_quantity: { $gt: 0 }, promised_on: { $lt: '{today}' } },
      colorVariant: 'danger',
      layout: { x: 3, y: 0, w: 3, h: 2 },
    },
    {
      // Nothing takes stock for these until somebody presses Reserve (rule 41). A line of a service has no warehouse and is never reserved.
      id: 'to_reserve_by_hand',
      type: 'metric',
      title: 'Lines to Reserve by Hand',
      dataset: 'erp_sales_order_line',
      values: ['sales_lines'],
      filter: { 'sales_order.reserve_stock': 'by_hand', warehouse: { $ne: null }, open_quantity: { $gt: { $field: 'reserved_quantity' } } },
      colorVariant: 'warning',
      layout: { x: 6, y: 0, w: 3, h: 2 },
    },
    {
      // Reopened and not confirmed since: nothing is delivered for them meanwhile (rule 30).
      id: 'sales_orders_reopened',
      type: 'metric',
      title: 'Orders to Confirm Again',
      dataset: 'erp_sales_order',
      values: ['sales_orders'],
      filter: { status: 'draft', first_confirmed_at: { $ne: null } },
      colorVariant: 'warning',
      layout: { x: 9, y: 0, w: 3, h: 2 },
    },
    {
      // Reopened and not confirmed since: orders made meanwhile find no agreed price and are not counted (rule 322 of docs/stages/07/design.md).
      id: 'blanket_sales_orders_reopened',
      type: 'metric',
      title: 'Blanket Orders Being Changed',
      dataset: 'erp_blanket_sales_order',
      values: ['blanket_sales_orders'],
      filter: { status: 'draft', first_confirmed_at: { $ne: null } },
      colorVariant: 'warning',
      layout: { x: 0, y: 2, w: 3, h: 2 },
    },
    {
      // Rule 42: what the hourly check has found. Which orders hold it, and how much, the button Reserved beyond Stock works out at that moment.
      id: 'reserved_beyond_stock',
      type: 'table',
      title: 'Reserved beyond Stock',
      description: 'Where more is reserved than can be used, as the hourly check found it.',
      emptyState: { title: 'There is enough for every reservation' },
      dataset: 'erp_reserved_beyond_notice',
      dimensions: ['item', 'warehouse'],
      values: ['found_at'],
      // With a limit the table has no line of totals, which would be the latest of these moments.
      options: { sortBy: 'found_at', sortOrder: 'desc', limit: 500 },
      layout: { x: 0, y: 4, w: 12, h: 4 },
    },
    reservedOnHold(8),
  ],
};
