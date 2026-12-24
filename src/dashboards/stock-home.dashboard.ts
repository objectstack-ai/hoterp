import type { Dashboard } from '@objectstack/spec/ui';

/**
 * Where HotERP opens: what runs low, drafts waiting, batches that expire within 30 days, counts waiting to be posted, what orders wait for, and goods to be
 * counted again. A click on a number lists exactly the records it counted. So what has a date or a reservation counts lines, because the lines have those and
 * not the order. Who may not read orders does not get their numbers.
 */
export const StockHome: Dashboard = {
  name: 'erp_stock_home',
  label: 'Home',
  description: 'What needs attention today in stock, sales and purchasing.',
  columns: 12,
  widgets: [
    {
      id: 'running_low',
      type: 'metric',
      title: 'Running Low',
      dataset: 'erp_reorder_level',
      values: ['levels'],
      filter: { is_low: true },
      colorVariant: 'danger',
      layout: { x: 0, y: 0, w: 3, h: 2 },
    },
    {
      id: 'draft_movements',
      type: 'metric',
      title: 'Draft Movements',
      dataset: 'erp_stock_movement',
      values: ['movements'],
      filter: { status: 'draft' },
      layout: { x: 3, y: 0, w: 3, h: 2 },
    },
    {
      id: 'expiring_batches',
      type: 'metric',
      title: 'Batches Expiring Within 30 Days',
      dataset: 'erp_stock_balance',
      values: ['batches'],
      // What the report *Batches Expiring Soon* lists. The path `batch.expires_on` and not the dimension's name, because a click lists the
      // records by the same filter.
      filter: { on_hand: { $gt: 0 }, 'batch.expires_on': { $gte: '{today}', $lte: '{30_days_from_now}' } },
      colorVariant: 'warning',
      layout: { x: 6, y: 0, w: 3, h: 2 },
    },
    {
      id: 'draft_counts',
      type: 'metric',
      title: 'Counts Waiting to Be Posted',
      dataset: 'erp_stock_count',
      values: ['counts'],
      filter: { status: 'draft' },
      layout: { x: 9, y: 0, w: 3, h: 2 },
    },
    {
      // From today on: what was promised earlier is late, and in the number beside this one.
      id: 'to_deliver_this_week',
      type: 'metric',
      title: 'Lines to Deliver This Week',
      dataset: 'erp_sales_order_line',
      values: ['sales_lines'],
      filter: { open_quantity: { $gt: 0 }, promised_on: { $gte: '{today}', $lte: '{current_week_end}' } },
      layout: { x: 0, y: 2, w: 4, h: 2 },
    },
    {
      id: 'late_to_deliver',
      type: 'metric',
      title: 'Late Lines to Deliver',
      dataset: 'erp_sales_order_line',
      values: ['sales_lines'],
      filter: { open_quantity: { $gt: 0 }, promised_on: { $lt: '{today}' } },
      colorVariant: 'danger',
      layout: { x: 4, y: 2, w: 4, h: 2 },
    },
    {
      id: 'late_to_receive',
      type: 'metric',
      title: 'Late Lines to Receive',
      dataset: 'erp_purchase_order_line',
      values: ['purchase_lines'],
      filter: { open_quantity: { $gt: 0 }, expected_on: { $lt: '{today}' } },
      colorVariant: 'danger',
      layout: { x: 8, y: 2, w: 4, h: 2 },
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
      layout: { x: 0, y: 4, w: 4, h: 2 },
    },
    {
      // Reopened and not confirmed since: nothing is received or delivered for them meanwhile (rule 30).
      id: 'sales_orders_reopened',
      type: 'metric',
      title: 'Sales Orders to Confirm Again',
      dataset: 'erp_sales_order',
      values: ['sales_orders'],
      filter: { status: 'draft', first_confirmed_at: { $ne: null } },
      colorVariant: 'warning',
      layout: { x: 4, y: 4, w: 4, h: 2 },
    },
    {
      id: 'purchase_orders_reopened',
      type: 'metric',
      title: 'Purchase Orders to Confirm Again',
      dataset: 'erp_purchase_order',
      values: ['purchase_orders'],
      filter: { status: 'draft', first_confirmed_at: { $ne: null } },
      colorVariant: 'warning',
      layout: { x: 8, y: 4, w: 4, h: 2 },
    },
    {
      // Rule 22a: each of them with the count that a movement has overtaken, those at zero on hand too. Its number is read from the count, so
      // who may not see counts does not get this list.
      id: 'count_again',
      type: 'table',
      title: 'To Be Counted Again',
      description: 'Goods that a movement or a reversal has changed since they were counted. When none are listed, nothing has to be counted again.',
      dataset: 'erp_last_counting',
      dimensions: ['item', 'batch', 'warehouse', 'last_count'],
      values: ['last_counted'],
      filter: { count_again_since: { $ne: null } },
      // With a limit the table has no line of totals, which would be the latest of these moments.
      options: { sortBy: 'last_counted', sortOrder: 'desc', limit: 500 },
      layout: { x: 0, y: 6, w: 12, h: 4 },
    },
  ],
};
