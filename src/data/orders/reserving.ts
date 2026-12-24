import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { SalesOrderLine } from '../../objects/sales-order-line.object.js';
import { SalesOrder } from '../../objects/sales-order.object.js';
import { inDays, stored } from './orders.js';

// The school wants 30 kg of wood glue. When its order was confirmed 24.5 kg could be used, and all of it was reserved. Half a kilogram of that has expired
// since (batches.ts), so more is reserved than can be used, and Reserved beyond Stock lists it. The rest waits for a drum that was bought for this order:
// when it is received, the line gets what it still waits for.
const env: Seed['env'] = ['dev'];

const sales = stored('sales_order', 'customer', 'Owen Castellano', [
  {
    id: 'maple_lane_so_glue', status: 'confirmed', ago: 7, confirmedAgo: 7, customer: 'C-2009', customer_order_number: 'RSD-24-097', note: 'For the woodwork rooms.',
    lines: [{ item: 'GLU-WOOD', quantity: 30, price: 9.8, wanted_on: inDays(9), promised_on: inDays(8), reserved: 24.5 }],
  },
]);
const purchases = stored('purchase_order', 'supplier', 'Greta Lindholm', [
  {
    id: 'maple_lane_po_school_glue', status: 'confirmed', ago: 6, confirmedAgo: 6, supplier: 'S-1006', note: 'For the order of the school.',
    lines: [{ item: 'GLU-WOOD', supplier_code: 'OA-D3', quantity: 1, unit: 'XDR', holds: 25, price: 140, expected_on: inDays(5) }],
  },
]);

/** An order before its lines, and the sales order line before the purchase order line that names it. */
export const reserving: Seed[] = [
  defineSeed(SalesOrder, { env, externalId: 'id', records: sales.orders }),
  defineSeed(SalesOrderLine, { env, externalId: 'id', records: sales.lines }),
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: purchases.orders }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: purchases.lines.map((line) => ({ ...line, sales_order_line: 'maple_lane_so_glue_1' })) }),
];
