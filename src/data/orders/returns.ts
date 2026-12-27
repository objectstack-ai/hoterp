import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { DeliveryLine } from '../../objects/delivery-line.object.js';
import { Delivery } from '../../objects/delivery.object.js';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { PurchaseReceiptLine } from '../../objects/purchase-receipt-line.object.js';
import { PurchaseReceipt } from '../../objects/purchase-receipt.object.js';
import { SalesOrderLine } from '../../objects/sales-order-line.object.js';
import { SalesOrder } from '../../objects/sales-order.object.js';
import { StockBalance } from '../../objects/stock-balance.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { DELIVER_TO } from './orders.js';
import { keptAtConfirm, rateOf, taxedOrder } from './tax.js';

// One finished story of Maple Lane Furniture with a return: Birch & Bloom Interiors ordered 50 brass handles, which were bought for them, came in and
// went out. Four came back scratched, into the warehouse *Returns*, and four others are to follow. They are reserved.
//
// This is what the buttons would have written. test/orders/returns/demo.test.ts plays the story with the buttons and compares, and takes this one back
// with them. The documents get their numbers when they are saved, after the drafts of goods.ts, and the ledger names those. ⛔ Never write such a number on
// a document here: its counter would not know, and the next new document would be refused for having a number that exists.
const env: Seed['env'] = ['dev'];
const HANDLE = { item: 'HDL-128', unit: 'H87', base_unit: 'H87' };
const BOX = { unit: 'XBX', base_units_per_unit: 25 };
const [ORDERED, RETURNED] = [50, 4];
const [SALES, PURCHASE, RECEIPT, DELIVERY, RETURN] = ['so', 'po', 'pr', 'dl', 'rt'].map((kind) => `maple_lane_${kind}_handles`);
const ADDRESS = 'Birch & Bloom Interiors\n6 Depot Road, Unit C\nMillbrook, VT 05999\nUS\nNaomi Feld\n+1 802 555 0121';
const at = (ago: number, time: string) => cel`daysAgo(${ago}) + duration(${time})`;

/** What a confirmed line of either order has. */
const confirmed = { ...HANDLE, line_number: 1, warehouse: 'WORKSHOP', discount: 0, confirmed: true, base_quantity: ORDERED, ordered_quantity: ORDERED, delivered_quantity: ORDERED };
const order = { warehouse: 'WORKSHOP', currency: 'USD', status: 'confirmed', revision: 1, last_line_number: 1, order_date: cel`daysAgo(14)` };
const soldFor = taxedOrder('C-2001', [{ item: 'HDL-128', amount: 445 }]);
const orders: Seed[] = [
  defineSeed(SalesOrder, {
    env,
    externalId: 'id',
    records: [{
      ...order, id: SALES, customer: 'C-2001', customer_order_number: 'BB-88', total: 445, ...soldFor, confirmed_total_with_tax: soldFor.total_with_tax, delivered: 'partly', created_by: 'Owen Castellano',
      created_at: at(14, '9h10m'), first_confirmed_at: at(14, '9h20m'),
    }],
  }),
  defineSeed(SalesOrderLine, {
    env,
    externalId: 'id',
    records: [{
      ...confirmed, id: `${SALES}_1`, sales_order: SALES, customer: 'C-2001', quantity: ORDERED, base_units_per_unit: 1, price: 8.9, amount: 445, tax_rate: rateOf('C-2001', 'HDL-128'), promised_on: cel`daysAgo(7)`,
      returned_quantity: RETURNED, to_replace_quantity: RETURNED, open_quantity: RETURNED, reserved_quantity: RETURNED,
      to_bill_quantity: ORDERED - RETURNED, to_credit_quantity: 0,
      ...keptAtConfirm({ quantity: ORDERED, unit: HANDLE.unit, price: 8.9, tax_rate: rateOf('C-2001', 'HDL-128') }),
    }],
  }),
  defineSeed(PurchaseOrder, {
    env,
    externalId: 'id',
    records: [{
      ...order, id: PURCHASE, supplier: 'S-1004', total: 197.5, ...taxedOrder('S-1004', [{ item: 'HDL-128', amount: 197.5 }]), delivered: 'all', created_by: 'Greta Lindholm', created_at: at(14, '10h5m'), first_confirmed_at: at(14, '10h15m'),
      deliver_to: DELIVER_TO.WORKSHOP,
    }],
  }),
  defineSeed(PurchaseOrderLine, {
    env,
    externalId: 'id',
    records: [{
      ...confirmed, ...BOX, id: `${PURCHASE}_1`, purchase_order: PURCHASE, supplier: 'S-1004', supplier_code: 'AF-B128', quantity: 2, price: 98.75, amount: 197.5, expected_on: cel`daysAgo(10)`,
      open_quantity: 0, to_bill_quantity: ORDERED, to_credit_quantity: 0, not_here_quantity: 0, sales_order_line: `${SALES}_1`,
      ...keptAtConfirm({ quantity: 2, unit: BOX.unit, price: 98.75 }),
    }],
  }),
];

const posted = { status: 'posted', last_line_number: 1, created_by: 'Marcus Reyes' };
const documents: Seed[] = [
  defineSeed(PurchaseReceipt, {
    env,
    externalId: 'id',
    records: [{
      ...posted, id: RECEIPT, kind: 'receipt', supplier: 'S-1004', supplier_document_number: 'AF-5521', receipt_date: cel`daysAgo(10)`,
      warehouse: 'WORKSHOP', created_at: at(10, '8h30m'), posted_at: at(10, '8h40m'),
    }],
  }),
  defineSeed(PurchaseReceiptLine, {
    env,
    externalId: 'id',
    records: [{ ...HANDLE, ...BOX, id: `${RECEIPT}_1`, purchase_receipt: RECEIPT, line_number: 1, order_line: `${PURCHASE}_1`, purchase_order: PURCHASE, document_status: 'posted', quantity: 2, base_quantity: ORDERED }],
  }),
  defineSeed(Delivery, {
    env,
    externalId: 'id',
    records: [
      {
        ...posted, id: DELIVERY, kind: 'delivery', customer: 'C-2001', delivery_address: ADDRESS, delivery_date: cel`daysAgo(9)`, warehouse: 'WORKSHOP',
        created_at: at(9, '13h5m'), posted_at: at(9, '13h20m'),
      },
      {
        ...posted, id: RETURN, kind: 'return', customer: 'C-2001', delivery_address: ADDRESS, delivery_date: cel`daysAgo(4)`, warehouse: 'RETURNS',
        note: 'Four are scratched. They want others.', created_at: at(4, '10h45m'), posted_at: at(4, '10h50m'),
      },
    ],
  }),
  // The return names a line of the delivery, so it comes after it.
  ...[
    { id: `${DELIVERY}_1`, delivery: DELIVERY, quantity: ORDERED, base_quantity: ORDERED },
    { id: `${RETURN}_1`, delivery: RETURN, quantity: RETURNED, base_quantity: RETURNED, returned_line: `${DELIVERY}_1`, replacement_wanted: true },
  ].map((line) => defineSeed(DeliveryLine, {
    env, externalId: 'id', records: [{ ...HANDLE, base_units_per_unit: 1, line_number: 1, order_line: `${SALES}_1`, sales_order: SALES, document_status: 'posted', ...line }],
  })),
];

const row = { item: 'HDL-128', unit: 'H87', source_line_number: 1, posted_by: 'Marcus Reyes' };
const stock: Seed[] = [
  defineSeed(StockLedger, {
    env,
    externalId: 'id',
    records: [
      {
        ...row, id: 'maple_lane_ledger_handles_1', ledger_date: cel`daysAgo(10)`, posted_at: at(10, '8h40m'), warehouse: 'WORKSHOP', quantity: ORDERED, reason: 'purchase',
        source_object: 'erp_purchase_receipt', source_record: RECEIPT, source_line: `${RECEIPT}_1`, source_document_number: 'PR-000013',
      },
      {
        ...row, id: 'maple_lane_ledger_handles_2', ledger_date: cel`daysAgo(9)`, posted_at: at(9, '13h20m'), warehouse: 'WORKSHOP', quantity: -ORDERED, reason: 'sale',
        source_object: 'erp_delivery', source_record: DELIVERY, source_line: `${DELIVERY}_1`, source_document_number: 'DL-000017',
      },
      {
        ...row, id: 'maple_lane_ledger_handles_3', ledger_date: cel`daysAgo(4)`, posted_at: at(4, '10h50m'), warehouse: 'RETURNS', quantity: RETURNED, reason: 'returned_by_customer',
        source_object: 'erp_delivery', source_record: RETURN, source_line: `${RETURN}_1`, source_document_number: 'DL-000018',
      },
    ],
  }),
  // The 50 that came in went out again, so the balance of the workshop is the one of posted-stock.json.
  defineSeed(StockBalance, {
    env, externalId: 'id', records: [{ id: 'maple_lane_balance_handles', item: 'HDL-128', item_code: 'HDL-128', warehouse: 'RETURNS', on_hand: RETURNED, unit: 'H87' }],
  }),
];

/** An order whose goods came back in part. */
export const returns: Seed[] = [...orders, ...documents, ...stock];
