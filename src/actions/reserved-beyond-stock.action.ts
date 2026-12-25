import { defineAction } from '@objectstack/spec/ui';
import { itemReservedBeyondStock, reservedBeyondStock } from '../logic/stock/reserved-beyond-stock.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

const shown = {
  label: 'Reserved beyond Stock',
  icon: 'triangle-alert',
  type: 'script' as const,
  requiredPermissions: ['erp_see_free_stock'],
  description: 'Shows where more is reserved than there is usable stock, and which orders hold it.',
  resultDialog: {
    title: 'Reserved beyond Stock',
    description: 'Where more is reserved than can be used. Decide which order waits, and press Release on a sales order or Free Materials on a work order. When nothing is listed, there is enough for every reservation.',
    acknowledge: 'Close',
    fields: [{
      path: 'beyond',
      format: 'table' as const,
      columns: [
        { path: 'item', label: 'Item' },
        { path: 'warehouse', label: 'Warehouse' },
        { path: 'usable', label: 'Usable' },
        { path: 'reserved', label: 'Reserved' },
        { path: 'orders', label: 'Orders', format: 'code-list' as const },
      ],
    }],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', ...POSTING_REFUSALS),
};

/** On the list *Reserved*: every item. */
export const ReservedBeyondStock = defineAction({
  ...shown,
  name: 'erp_reserved_beyond_stock',
  objectName: 'erp_sales_order_line',
  locations: ['list'],
  handler: reservedBeyondStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** On an item: that one, in every warehouse. */
export const ItemReservedBeyondStock = defineAction({
  ...shown,
  name: 'erp_item_reserved_beyond_stock',
  objectName: 'erp_item',
  locations: ['record'],
  order: 5, // after Stock by Warehouse, which is asked for more often
  handler: itemReservedBeyondStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
