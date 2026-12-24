import type { Dashboard } from '@objectstack/spec/ui';

/** Where HotERP opens: what runs low, drafts waiting, batches that expire within 30 days, and counts waiting to be posted. */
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
  ],
};
