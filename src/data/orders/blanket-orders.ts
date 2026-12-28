import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { BlanketPurchaseOrder } from '../../objects/blanket-purchase-order.object.js';
import { BlanketPurchaseOrderLine } from '../../objects/blanket-purchase-order-line.object.js';
import { BlanketSalesOrder } from '../../objects/blanket-sales-order.object.js';
import { BlanketSalesOrderLine } from '../../objects/blanket-sales-order-line.object.js';
import { inDays } from './in-days.js';

// What Maple Lane Furniture has agreed on for longer: with a customer, half taken, and with a supplier, which ends within 30 days. Their orders are maple_lane_so_spring in trade.ts and
// maple_lane_po_panels in orders.ts, and these come before them. What the buttons would have written is worked out here, and test/orders/blanket/demo.test.ts presses them once more.
const env: Seed['env'] = ['dev'];

interface Agreed {
  id: string;
  party: Record<string, string>;
  /** Days since its first day, and until its last. */
  since: number;
  until: number;
  lines: { item: string; quantity: number; price: number; taken: number }[];
  [field: string]: unknown;
}
const stored = (field: 'blanket_sales_order' | 'blanket_purchase_order', created_by: string, { id, party, since, until, lines, ...more }: Agreed) => {
  const period = { valid_from: cel`daysAgo(${since})`, valid_through: inDays(until) };
  return {
    order: {
      id, ...party, currency: 'USD', warehouse: 'WORKSHOP', ...period, status: 'confirmed', revision: 1, created_by, last_line_number: lines.length, ...more,
      created_at: cel`daysAgo(${since}) + duration('9h10m')`, first_confirmed_at: cel`daysAgo(${since}) + duration('9h40m')`, total: lines.reduce((sum, { quantity, price }) => sum + quantity * price, 0),
    },
    lines: lines.map(({ item, quantity, price, taken }, i) => ({
      id: `${id}_${i + 1}`, [field]: id, line_number: i + 1, item, quantity, unit: 'H87', base_unit: 'H87', base_units_per_unit: 1, base_quantity: quantity, price, discount: 0, amount: quantity * price,
      ...party, currency: 'USD', ...period, document_status: 'confirmed', confirmed: true, agreed_quantity: quantity, taken_quantity: taken, left_quantity: quantity - taken,
    })),
  };
};

const sales = stored('blanket_sales_order', 'Owen Castellano', {
  id: 'maple_lane_bs_shops', party: { customer: 'C-2007' }, since: 14, until: 350, their_number: 'QHS-FRAME-9', note: 'For all of their shops, in parts over the year.',
  lines: [{ item: 'SHF-5', quantity: 20, price: 165, taken: 10 }, { item: 'CHR-OAK', quantity: 20, price: 98, taken: 10 }],
});
const purchase = stored('blanket_purchase_order', 'Greta Lindholm', {
  id: 'maple_lane_bp_boards', party: { supplier: 'S-1001' }, since: 340, until: 24, their_number: 'NW-2026-31', note: 'It ends soon. Ask them for next year.',
  lines: [{ item: 'BRD-MDF-18', quantity: 200, price: 41.75, taken: 20 }],
});

export const blanketOrders: Seed[] = [
  defineSeed(BlanketSalesOrder, { env, externalId: 'id', records: [sales.order] }),
  defineSeed(BlanketSalesOrderLine, { env, externalId: 'id', records: sales.lines }),
  defineSeed(BlanketPurchaseOrder, { env, externalId: 'id', records: [purchase.order] }),
  defineSeed(BlanketPurchaseOrderLine, { env, externalId: 'id', records: purchase.lines }),
];

/** What an order line says that was confirmed with a line of one of these. */
export const takenFrom = (blanket_order: string, line: number, takes_quantity: number) => ({
  blanket_order, blanket_order_line: `${blanket_order}_${line}`, confirmed_blanket_order_line: `${blanket_order}_${line}`, takes_quantity,
});
