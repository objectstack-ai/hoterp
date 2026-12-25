import type { Dashboard } from '@objectstack/spec/ui';
import { lateOutsideWork, stateOfPlan, suggestionsOf } from './plan-tiles.js';

const live = { status: 'released' };
const tile = (x: number, y: number) => ({ x, y, w: 3, h: 2 });

/**
 * What needs attention in production: docs/stages/04/design.md, *Screens*, *Home*. Card 8 of stage 4 owns this file.
 *
 * It opens first for whoever plans production (`landing` in src/apps/main.app.ts). ⛔ Not on Home itself: a phone shows all numbers of a dashboard before its first list, so these twelve would push the goods to be counted again off the
 * screen of a stock clerk (`test/browser/counts.spec.ts`).
 */
export const ProductionHome: Dashboard = {
  name: 'erp_production_home',
  label: 'Production',
  description: 'What needs attention in production today.',
  columns: 12,
  widgets: [
    {
      id: 'orders_to_start', type: 'metric', title: 'Work Orders to Start This Week', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, start_on: { $gte: '{current_week_start}', $lte: '{current_week_end}' } }, layout: tile(0, 0),
    },
    {
      id: 'orders_due', type: 'metric', title: 'Work Orders Due This Week', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, due_on: { $gte: '{current_week_start}', $lte: '{current_week_end}' } }, layout: tile(3, 0),
    },
    {
      id: 'orders_late', type: 'metric', title: 'Late Work Orders', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, open_quantity: { $gt: 0 }, due_on: { $lt: '{today}' } }, colorVariant: 'danger', layout: tile(6, 0),
    },
    {
      id: 'orders_reopened', type: 'metric', title: 'Work Orders Being Changed', dataset: 'erp_work_order', values: ['orders'],
      filter: { status: 'draft', reopened_at: { $ne: null } }, colorVariant: 'warning', layout: tile(9, 0),
    },
    {
      id: 'orders_ready_to_finish', type: 'metric', title: 'Work Orders Ready to Finish', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, open_quantity: 0 }, layout: tile(0, 2),
    },
    {
      id: 'orders_resting', type: 'metric', title: 'Nothing Posted for 14 Days', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, last_posted_on: { $lt: '{14_days_ago}' } }, colorVariant: 'warning', layout: tile(3, 2),
    },
    {
      id: 'orders_owing', type: 'metric', title: 'Work Orders That Owe Materials', dataset: 'erp_work_order_material', values: ['orders'],
      filter: { owed_quantity: { $gt: 0 } }, colorVariant: 'warning', layout: tile(6, 2),
    },
    lateOutsideWork(tile(9, 2)),
    ...suggestionsOf('make', [tile(0, 4), tile(3, 4)]),
    ...stateOfPlan([tile(6, 4), tile(9, 4)]),
    {
      id: 'scrap_by_reason', type: 'table', title: 'Scrap of the Last 30 Days', dataset: 'erp_production_report', dimensions: ['scrap_reason', 'product', 'unit'], values: ['scrapped'],
      emptyState: { title: 'No scrap in the last 30 days' },
      filter: { status: 'posted', scrapped_quantity: { $gt: 0 }, report_date: { $gte: '{30_days_ago}' } }, options: { sortBy: 'scrapped', sortOrder: 'desc', limit: 100 },
      layout: { x: 0, y: 6, w: 12, h: 4 },
    },
  ],
};
