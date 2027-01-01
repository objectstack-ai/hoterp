import { defineSeed, type Seed } from '@objectstack/spec/data';
import { SalesOrderLine } from '../../objects/sales-order-line.object.js';
import { SalesOrder } from '../../objects/sales-order.object.js';
import { takenFrom } from './blanket-orders.js';
import { inDays, stored } from './orders.js';

// What else customers of Maple Lane Furniture wait for, so that every day has something to deliver: from the shop, from the workshop, in euros, a service,
// and an order that waits for the workshop to make its goods. test/orders/confirming/demo.test.ts confirms them once more, as it does those of orders.ts.
const env: Seed['env'] = ['dev'];

const sales = stored('sales_order', 'customer', 'Owen Castellano', [
  {
    // All six chairs that are free. The school below in orders.ts waits by hand.
    id: 'maple_lane_so_atelier', status: 'confirmed', ago: 4, confirmedAgo: 4, customer: 'C-2008', customer_order_number: 'AC-1204', currency: 'EUR',
    lines: [{ item: 'CHR-OAK', quantity: 6, price: 119, wanted_on: inDays(3), promised_on: inDays(2), reserved: 6 }],
  },
  {
    id: 'maple_lane_so_cafe', status: 'confirmed', ago: 2, confirmedAgo: 2, customer: 'C-2004', customer_order_number: 'PO-1190', warehouse: 'STORE',
    note: 'They fetch it in the shop.',
    lines: [{ item: 'SHF-5', quantity: 1, price: 219, promised_on: inDays(0), warehouse: 'STORE', reserved: 1 }],
  },
  {
    id: 'maple_lane_so_assembly', status: 'confirmed', ago: 2, confirmedAgo: 1, customer: 'C-2002', customer_order_number: 'SC-1911', note: 'They have moved, and the desks have to be put up again.',
    lines: [
      { item: 'SRV-ASM', quantity: 3.5, price: 58, promised_on: inDays(1), warehouse: null },
      { item: 'SRV-DLV', quantity: 1, price: 65, promised_on: inDays(1), warehouse: null },
    ],
  },
  {
    id: 'maple_lane_so_spring', status: 'confirmed', ago: 1, confirmedAgo: 1, customer: 'C-2007', customer_order_number: 'QW-56240', note: 'For their spring window.',
    lines: [
      { item: 'SHF-5', quantity: 10, price: 165, promised_on: inDays(21), ...takenFrom('maple_lane_bs_shops', 1, 10) },
      { item: 'CHR-OAK', quantity: 10, price: 98, promised_on: inDays(21), ...takenFrom('maple_lane_bs_shops', 2, 10) },
    ],
  },
  {
    id: 'maple_lane_so_breakfast', status: 'draft', ago: 1, customer: 'C-2006', note: 'For the breakfast room. They decide about the discount tomorrow.',
    lines: [{ item: 'CHR-OAK', quantity: 20, price: 129, discount: 10, wanted_on: inDays(35) }],
  },
  {
    id: 'maple_lane_so_oil', status: 'draft', ago: 0, customer: 'C-2001', note: 'They have tried the sample.',
    lines: [{ item: 'OIL-NAT', quantity: 5, price: 24.5, wanted_on: inDays(7) }],
  },
]);

/** An order before its lines, which name it. */
export const trade: Seed[] = [
  defineSeed(SalesOrder, { env, externalId: 'id', records: sales.orders }),
  defineSeed(SalesOrderLine, { env, externalId: 'id', records: sales.lines }),
];
