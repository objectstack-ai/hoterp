import type { Dashboard } from '@objectstack/spec/ui';

/** Where a quality manager begins. A click on a number lists exactly the records it counted. */
export const QualityHome: Dashboard = {
  name: 'erp_quality_home',
  label: 'Quality Overview',
  description: 'Goods that wait for somebody, and why goods were held.',
  columns: 12,
  widgets: [
    {
      id: 'inspections_waiting',
      type: 'metric',
      title: 'Inspections Open for More Than 2 Days',
      dataset: 'erp_inspection',
      values: ['inspections'],
      filter: { status: { $in: ['open', 'in_progress'] }, created_at: { $lt: '{2_days_ago}' } },
      colorVariant: 'warning',
      layout: { x: 0, y: 0, w: 4, h: 2 },
    },
    {
      id: 'holds_waiting',
      type: 'metric',
      title: 'Not Decided for More Than 7 Days',
      dataset: 'erp_hold',
      values: ['holds'],
      filter: { status: 'open', created_at: { $lt: '{7_days_ago}' } },
      colorVariant: 'danger',
      layout: { x: 4, y: 0, w: 4, h: 2 },
    },
    {
      id: 'blocked_batches',
      type: 'metric',
      title: 'Blocked Batches in Stock',
      dataset: 'erp_stock_balance',
      values: ['batches'],
      filter: { on_hand: { $gt: 0 }, 'batch.blocked_since': { $ne: null } },
      colorVariant: 'warning',
      layout: { x: 8, y: 0, w: 4, h: 2 },
    },
    {
      id: 'held_by_reason',
      type: 'table',
      title: 'Held in the Last 30 Days',
      dataset: 'erp_hold',
      dimensions: ['reason', 'kind', 'unit'],
      values: ['held', 'holds'],
      filter: { status: { $ne: 'cancelled' }, $or: [{ inspection: null }, { 'inspection.hold': null }], created_at: { $gte: '{30_days_ago}' } },
      options: { sortBy: 'held', sortOrder: 'desc', limit: 100 },
      layout: { x: 0, y: 2, w: 12, h: 4 },
    },
  ],
};
