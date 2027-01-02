import type { Dashboard } from '@objectstack/spec/ui';
import { lateOutsideWork, stateOfPlan, suggestionsOf } from './plan-tiles.js';

const live = { status: 'released' };
const tile = (x: number, y: number) => ({ x, y, w: 4, h: 2 });

/**
 * What needs attention in production: docs/stages/04/design.md, *Screens*, *Production Overview*. Card 8 of stage 4 owns this file.
 *
 * It opens first for whoever plans production (`landing` in src/apps/main.app.ts). ⛔ Not on the *Stock Overview*: a phone shows all numbers of a dashboard before its first list, so these would push the goods to be counted again off the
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
      filter: { ...live, due_on: { $gte: '{current_week_start}', $lte: '{current_week_end}' } }, layout: tile(4, 0),
    },
    {
      id: 'orders_late', type: 'metric', title: 'Late Work Orders', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, open_quantity: { $gt: 0 }, due_on: { $lt: '{today}' } }, colorVariant: 'danger', layout: tile(8, 0),
    },
    {
      id: 'orders_reopened', type: 'metric', title: 'Work Orders Being Changed', dataset: 'erp_work_order', values: ['orders'],
      filter: { status: 'draft', reopened_at: { $ne: null } }, colorVariant: 'warning', layout: tile(0, 2),
    },
    {
      id: 'orders_ready_to_finish', type: 'metric', title: 'Work Orders Ready to Finish', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, open_quantity: 0 }, layout: tile(4, 2),
    },
    {
      id: 'orders_resting', type: 'metric', title: 'Nothing Posted for 14 Days', dataset: 'erp_work_order', values: ['orders'],
      filter: { ...live, last_posted_on: { $lt: '{14_days_ago}' } }, colorVariant: 'warning', layout: tile(8, 2),
    },
    {
      id: 'orders_owing', type: 'metric', title: 'Work Orders That Owe Materials', dataset: 'erp_work_order_material', values: ['orders'],
      filter: { owed_quantity: { $gt: 0 } }, colorVariant: 'warning', layout: tile(0, 4),
    },
    // What a click lists is the way to them.
    {
      id: 'pieces_to_inspect', type: 'metric', title: 'Waiting for Inspection in the Workshop', dataset: 'erp_inspection', values: ['inspections'],
      filter: { status: { $in: ['open', 'in_progress'] }, operation: { $ne: null } }, colorVariant: 'warning', layout: tile(4, 4),
    },
    {
      id: 'pieces_held', type: 'metric', title: 'Held in the Workshop', dataset: 'erp_hold', values: ['holds'],
      filter: { status: 'open', kind: 'pieces' }, colorVariant: 'danger', layout: tile(8, 4),
    },
    lateOutsideWork(tile(0, 6)),
    ...suggestionsOf('make', [tile(4, 6), tile(8, 6)]),
    ...stateOfPlan([tile(0, 8), tile(4, 8)]),
    // Two lists, because a list counts the records of one object, and a report and a decision have reasons of their own.
    {
      id: 'scrap_by_reason', type: 'table', title: 'Scrap Reported in the Last 30 Days', dataset: 'erp_production_report', dimensions: ['scrap_reason', 'product', 'unit'], values: ['scrapped'],
      emptyState: { title: 'No scrap in the last 30 days' },
      filter: { status: 'posted', scrapped_quantity: { $gt: 0 }, report_date: { $gte: '{30_days_ago}' } }, options: { sortBy: 'scrapped', sortOrder: 'desc', limit: 100 },
      layout: { x: 0, y: 10, w: 6, h: 4 },
    },
    {
      id: 'scrap_decided', type: 'table', title: 'Scrapped after an Inspection in the Last 30 Days', dataset: 'erp_hold_decision', dimensions: ['reason', 'product', 'unit'], values: ['quantity'],
      emptyState: { title: 'Nothing was scrapped after an inspection in the last 30 days' },
      filter: { decision: 'scrap', taken_back: false, 'hold.kind': 'pieces', 'hold.status': { $ne: 'cancelled' }, decided_on: { $gte: '{30_days_ago}' } },
      options: { sortBy: 'quantity', sortOrder: 'desc', limit: 100 }, layout: { x: 6, y: 10, w: 6, h: 4 },
    },
  ],
};
