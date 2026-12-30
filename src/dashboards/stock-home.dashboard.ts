import type { Dashboard } from '@objectstack/spec/ui';
import { notClosed } from './not-closed.js';

/** Where HotERP opens: what runs low, drafts waiting, batches that expire within 30 days, counts waiting to be posted, and goods to be counted again. */
export const StockHome: Dashboard = {
  name: 'erp_stock_home',
  label: 'Home',
  description: 'What needs attention in stock today.',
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
      id: 'differences_of_stock',
      type: 'metric',
      title: 'Differences from the Ledger',
      dataset: 'erp_difference',
      values: ['differences'],
      filter: { status: 'open', whose: 'stock' },
      colorVariant: 'danger',
      layout: { x: 0, y: 2, w: 3, h: 2 },
    },
    notClosed('stock', { x: 3, y: 2, w: 6, h: 2 }),
    {
      // Rule 22a: each of them with the count that a movement has overtaken, those at zero on hand too. Its number is read from the count, so
      // who may not see counts does not get this list.
      id: 'count_again',
      type: 'table',
      title: 'To Be Counted Again',
      description: 'Goods that a movement or a reversal has changed since they were counted.',
      emptyState: { title: 'Nothing has to be counted again' },
      dataset: 'erp_last_counting',
      dimensions: ['item', 'batch', 'warehouse', 'last_count'],
      values: ['last_counted'],
      filter: { count_again_since: { $ne: null } },
      // With a limit the table has no line of totals, which would be the latest of these moments.
      options: { sortBy: 'last_counted', sortOrder: 'desc', limit: 500 },
      layout: { x: 0, y: 4, w: 12, h: 4 },
    },
  ],
};
