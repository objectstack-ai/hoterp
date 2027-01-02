import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { stockByWarehouse } from '../logic/stock/stock-by-warehouse.js';
import { refusals } from '../posting/refusals.js';

export const StockByWarehouse = defineAction({
  name: 'erp_stock_by_warehouse',
  label: 'Stock by Warehouse',
  objectName: 'erp_item',
  icon: 'warehouse',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_see_free_stock'],
  visible: P`record.kind != 'service'`,
  description: 'Shows for each warehouse what is on hand, reserved, free, on order and being made.',
  resultDialog: {
    title: 'Stock by Warehouse',
    description:
      'In the base unit of the item. Usable leaves out what waits for inspection, what is held, and batches that have expired or are blocked, and free is usable less reserved. Projected is what is usable or waits for inspection, once everything on order has come, every released work order is done and everything customers have ordered is delivered. Below a warehouse stands what lies on each of its shelves, and with – what is not on a shelf.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'stock',
        label: 'Warehouses',
        format: 'table',
        columns: [
          { path: 'warehouse', label: 'Warehouse' },
          { path: 'on_hand', label: 'On hand' },
          { path: 'usable', label: 'Usable' },
          { path: 'reserved', label: 'Reserved' },
          { path: 'free', label: 'Free' },
          { path: 'on_order', label: 'On order' },
          { path: 'being_made', label: 'Being made' },
          { path: 'projected', label: 'Projected' },
          // What is part of another column comes last, so that Projected is seen without scrolling.
          { path: 'for_work_orders', label: 'For work orders' },
          { path: 'waiting', label: 'Waiting' },
          { path: 'held', label: 'Held' },
        ],
      },
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'SERVICE_NOT_IN_STOCK'),
  handler: stockByWarehouse,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});
