import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { SalesOrderLine } from '../../objects/sales-order-line.object.js';
import { SalesOrder } from '../../objects/sales-order.object.js';
import { takenFrom } from './blanket-orders.js';
import { inDays } from './in-days.js';
import { requests } from './requests.js';
import { keptAtConfirm, rateOf, taxedOrder } from './tax.js';

// Orders of Maple Lane Furniture in every state: what customers have ordered, partly reserved, and what is on order for the workshop. Nothing is
// delivered or received for them yet; the orders that are done are in posted-stock.json. The drafts are there to try Confirm on. The prices are those of
// prices.ts, where it has one.
//
// What the buttons would have written is worked out here from what was entered, and test/orders/confirming/demo.test.ts confirms the live ones once
// more to see that nothing changes. Orders have ids of their own: their numbers are given in the order they are written here.
const env: Seed['env'] = ['dev'];

type Status = 'draft' | 'confirmed' | 'closed' | 'cancelled';
interface Line {
  item: string;
  quantity: number;
  unit?: string;
  /** Base units per unit, when it is not the base unit. */
  holds?: number;
  price: number;
  discount?: number;
  /** What the line asked for at the last Confirm, when it was changed since. */
  ordered?: number;
  reserved?: number;
  /** The workshop unless another is named, and none for a service. */
  warehouse?: string | null;
  promised_on?: Day;
  wanted_on?: Day;
  expected_on?: Day;
  /** The line of a request it is for: requests.ts. */
  purchase_request_line?: string;
  /** As the supplier items of prices.ts have it. */
  supplier_code?: string;
  /** What it takes of a blanket order: `takenFrom` in blanket-orders.ts. */
  blanket_order?: string;
  blanket_order_line?: string;
  confirmed_blanket_order_line?: string;
  takes_quantity?: number;
}
type Day = ReturnType<typeof cel>;
interface Order {
  id: string;
  status: Status;
  /** Days since it was entered, and since its first Confirm. */
  ago: number;
  confirmedAgo?: number;
  revision?: number;
  deposit_percent?: number;
  lines: Line[];
  [field: string]: unknown;
}

export { inDays };
const BASE_UNITS: Record<string, string> = { 'OIL-NAT': 'LTR', 'GLU-WOOD': 'KGM', 'PCK-FILM': 'XRO', 'RUN-450': 'PR', 'SRV-ASM': 'HUR' };
const amountOf = ({ quantity, price, discount = 0 }: Line) => Math.round(quantity * price * (100 - discount)) / 100;

/** Where purchase orders have their goods sent, as Confirm writes it from the warehouses in master-data.ts. */
export const DELIVER_TO: Record<string, string> = {
  WORKSHOP: 'Main Warehouse, 14 Maple Lane, Millbrook, VT 05999, US',
  STORE: 'Shop, 2 Market Square, Millbrook, VT 05999, US',
};

/** The order as it is stored, and its lines. `party` is the field that names the customer or the supplier. */
export const stored = (field: 'sales_order' | 'purchase_order', party: 'customer' | 'supplier', created_by: string, orders: Order[]) => ({
  orders: orders.map(({ ago, confirmedAgo, revision = confirmedAgo === undefined ? 0 : 1, lines, ...order }) => {
    const taxed = taxedOrder(String(order[party]), lines.map((line) => ({ item: line.item, amount: amountOf(line) })), order.deposit_percent);
    return {
      currency: 'USD', warehouse: 'WORKSHOP', ...order, revision, created_by,
      order_date: cel`daysAgo(${ago})`,
      created_at: cel`daysAgo(${ago}) + duration('14h5m')`,
      ...(confirmedAgo === undefined ? {} : { first_confirmed_at: cel`daysAgo(${confirmedAgo}) + duration('15h20m')` }),
      ...(confirmedAgo === undefined || party === 'customer' ? {} : { deliver_to: [...new Set(lines.flatMap(({ warehouse = 'WORKSHOP' }) => (warehouse ? DELIVER_TO[warehouse] : [])))].join('\n') }),
      last_line_number: lines.length,
      total: Math.round(lines.reduce((sum, line) => sum + amountOf(line), 0) * 100) / 100,
      ...taxed,
      ...(confirmedAgo === undefined || party === 'supplier' ? {} : { confirmed_total_with_tax: taxed.total_with_tax }),
    };
  }),
  lines: orders.flatMap(({ id, status, confirmedAgo, lines, [party]: whose }) => lines.map(({ holds = 1, ordered, reserved, ...line }, i) => {
    const base_unit = BASE_UNITS[line.item] ?? 'H87';
    const confirmed = confirmedAgo !== undefined;
    const ordered_quantity = ordered ?? line.quantity * holds;
    const [unit, tax_rate] = [line.unit ?? base_unit, rateOf(String(whose), line.item)];
    return {
      id: `${id}_${i + 1}`, [field]: id, line_number: i + 1, warehouse: 'WORKSHOP', base_unit, discount: 0, ...line, unit, amount: amountOf(line), tax_rate,
      ...(confirmed ? {
        [party]: whose, confirmed, base_units_per_unit: holds, base_quantity: ordered_quantity, ordered_quantity,
        open_quantity: status === 'closed' || status === 'cancelled' ? 0 : ordered_quantity, to_bill_quantity: 0, to_credit_quantity: 0, ...(party === 'supplier' ? { not_here_quantity: 0 } : {}),
        ...keptAtConfirm({ ...line, quantity: ordered_quantity / holds, unit, tax_rate }),
        ...(status === 'draft' ? { reopened: true } : {}),
      } : {}),
      ...(reserved === undefined ? {} : { reserved_quantity: reserved }),
    };
  })),
});

const sales = stored('sales_order', 'customer', 'Owen Castellano', [
  {
    id: 'maple_lane_so_rentals', status: 'cancelled', ago: 24, confirmedAgo: 24, customer: 'C-2010', customer_order_number: 'PER-331', note: 'The event was called off.',
    lines: [{ item: 'CHR-OAK', quantity: 40, price: 129, discount: 10 }],
  },
  {
    id: 'maple_lane_so_stores', status: 'closed', ago: 20, confirmedAgo: 19, customer: 'C-2007', customer_order_number: 'QHS-7702',
    note: 'They changed their range, so nothing more goes out for this order.',
    lines: [{ item: 'SHF-5', quantity: 6, price: 165 }, { item: 'CAB-2D', quantity: 4, price: 329, discount: 15 }],
  },
  {
    id: 'maple_lane_so_library', status: 'confirmed', ago: 9, confirmedAgo: 9, customer: 'C-2003', customer_order_number: 'MPL-2-118',
    lines: [
      { item: 'SHF-5', quantity: 4, price: 219, wanted_on: inDays(7), promised_on: inDays(10), reserved: 1 },
      { item: 'TBL-180', quantity: 2, price: 749, wanted_on: inDays(7), promised_on: inDays(10), reserved: 2 },
    ],
  },
  {
    id: 'maple_lane_so_hotel', status: 'confirmed', ago: 8, confirmedAgo: 7, revision: 2, customer: 'C-2006', customer_order_number: 'LH-0452', deposit_percent: 30,
    note: 'Two more chairs than first ordered.',
    lines: [
      { item: 'CHR-UPH', quantity: 12, price: 169, discount: 5, promised_on: cel`daysAgo(1)`, reserved: 4 },
      { item: 'CAB-2D', quantity: 1, price: 329, promised_on: inDays(5), reserved: 1 },
    ],
  },
  {
    // The school asks for no stock to be held until its budget is approved.
    id: 'maple_lane_so_school', status: 'confirmed', ago: 5, confirmedAgo: 4, customer: 'C-2009', customer_order_number: 'RSD-24-090', reserve_stock: 'by_hand',
    note: 'Hold no stock for it before the budget is approved.',
    lines: [{ item: 'CHR-OAK', quantity: 30, price: 129, discount: 12, wanted_on: inDays(30), promised_on: inDays(28) }],
  },
  {
    // Reopened: they want six desks in place of four, and that is not confirmed yet.
    id: 'maple_lane_so_coworking', status: 'draft', ago: 3, confirmedAgo: 3, customer: 'C-2002', customer_order_number: 'SC-1907',
    note: 'They want six desks and not four. Confirm it when they have answered about the date.',
    lines: [{ item: 'DSK-120', quantity: 6, price: 409, ordered: 4, promised_on: inDays(12), reserved: 1 }],
  },
  {
    id: 'maple_lane_so_dental', status: 'draft', ago: 0, customer: 'C-2005', note: 'For the new reception.',
    lines: [
      { item: 'DSK-160', quantity: 1, price: 515, wanted_on: inDays(14) },
      { item: 'CHR-UPH', quantity: 2, price: 169, wanted_on: inDays(14), warehouse: 'STORE' },
    ],
  },
]);

const purchases = stored('purchase_order', 'supplier', 'Greta Lindholm', [
  {
    id: 'maple_lane_po_glue', status: 'cancelled', ago: 18, supplier: 'S-1006', note: 'We still have enough.',
    lines: [{ item: 'GLU-WOOD', supplier_code: 'OA-D3', quantity: 2, unit: 'XDR', holds: 25, price: 140 }],
  },
  {
    id: 'maple_lane_po_film', status: 'closed', ago: 16, confirmedAgo: 16, supplier: 'S-1007', note: 'They cannot deliver it before spring.',
    lines: [{ item: 'PCK-FILM', supplier_code: 'GF-FILM', quantity: 4, unit: 'XCS', holds: 6, price: 58.5 }],
  },
  {
    id: 'maple_lane_po_panels', status: 'confirmed', ago: 12, confirmedAgo: 12, supplier: 'S-1001',
    lines: [
      { item: 'BRD-OAK-18', supplier_code: 'NW-OAK-18-A', quantity: 1, unit: 'XPX', holds: 40, price: 3856, expected_on: cel`daysAgo(2)` },
      { item: 'BRD-MDF-18', supplier_code: 'NW-MDF-18-W', quantity: 20, price: 41.75, expected_on: inDays(4), ...takenFrom('maple_lane_bp_boards', 1, 20) },
    ],
  },
  {
    id: 'maple_lane_po_fittings', status: 'confirmed', ago: 6, confirmedAgo: 6, supplier: 'S-1004',
    lines: [
      { item: 'HDL-128', supplier_code: 'AF-B128', quantity: 4, unit: 'XBX', holds: 25, price: 98.75, discount: 5, expected_on: inDays(6), purchase_request_line: 'maple_lane_rq_workshop_1' },
      { item: 'RUN-450', supplier_code: 'AF-R450', quantity: 3, unit: 'XCT', holds: 10, price: 118, expected_on: inDays(6) },
    ],
  },
  {
    id: 'maple_lane_po_oil', status: 'draft', ago: 1, supplier: 'S-1005', currency: 'EUR', note: 'Ask whether they still have the small drums.',
    lines: [{ item: 'OIL-NAT', supplier_code: 'HH-NATUR-20', quantity: 2, unit: 'XDR', holds: 20, price: 236 }],
  },
]);

/** An order before its lines, which name it, and requests between the orders that they are for and those that are for them. */
export const orders: Seed[] = [
  defineSeed(SalesOrder, { env, externalId: 'id', records: sales.orders }),
  defineSeed(SalesOrderLine, { env, externalId: 'id', records: sales.lines }),
  ...requests,
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: purchases.orders }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: purchases.lines }),
];
