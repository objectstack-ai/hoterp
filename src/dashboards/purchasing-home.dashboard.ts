import type { Dashboard } from '@objectstack/spec/ui';
import { lateOutsideWork, stateOfPlan, suggestionsOf } from './plan-tiles.js';

const tile = (x: number, y: number) => ({ x, y, w: 3, h: 2 });

/** Where Purchasing begins: what colleagues ask for and what suppliers owe. A click on a number lists exactly the records it counted, as on the overview of Sales. */
export const PurchasingHome: Dashboard = {
  name: 'erp_purchasing_home',
  label: 'Purchasing Overview',
  description: 'What is requested, what suppliers are late with, and which purchase orders need somebody.',
  columns: 12,
  widgets: [
    {
      id: 'late_to_receive',
      type: 'metric',
      title: 'Late Lines to Receive',
      dataset: 'erp_purchase_order_line',
      values: ['purchase_lines'],
      filter: { open_quantity: { $gt: 0 }, expected_on: { $lt: '{today}' } },
      colorVariant: 'danger',
      layout: { x: 0, y: 0, w: 3, h: 2 },
    },
    {
      // Reopened and not confirmed since: nothing is received for them meanwhile (rule 30).
      id: 'purchase_orders_reopened',
      type: 'metric',
      title: 'Orders to Confirm Again',
      dataset: 'erp_purchase_order',
      values: ['purchase_orders'],
      filter: { status: 'draft', first_confirmed_at: { $ne: null } },
      colorVariant: 'warning',
      layout: { x: 3, y: 0, w: 3, h: 2 },
    },
    {
      // Nothing is open on a line unless its request is submitted (rule 46). The menu entry *To Order* lists the same.
      id: 'requested_to_order',
      type: 'metric',
      title: 'Requested Lines to Order',
      dataset: 'erp_purchase_request_line',
      values: ['request_lines'],
      filter: { open_quantity: { $gt: 0 } },
      layout: { x: 6, y: 0, w: 3, h: 2 },
    },
    lateOutsideWork(tile(9, 0)),
    ...suggestionsOf('order', [tile(0, 2), tile(3, 2)]),
    ...stateOfPlan([tile(6, 2), tile(9, 2)]),
    {
      // Reopened and not confirmed since: orders made meanwhile find no agreed price and are not counted (rule 322 of docs/stages/07/design.md).
      id: 'blanket_purchase_orders_reopened',
      type: 'metric',
      title: 'Blanket Orders Being Changed',
      dataset: 'erp_blanket_purchase_order',
      values: ['blanket_purchase_orders'],
      filter: { status: 'draft', first_confirmed_at: { $ne: null } },
      colorVariant: 'warning',
      layout: tile(0, 4),
    },
  ],
};
