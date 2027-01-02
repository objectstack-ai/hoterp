import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ConversionLine } from '../objects/conversion-line.object.js';
import { Conversion } from '../objects/conversion.object.js';
import { DeliveryLine } from '../objects/delivery-line.object.js';
import { Delivery } from '../objects/delivery.object.js';
import { PurchaseOrderLine } from '../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../objects/purchase-order.object.js';
import { PurchaseReceiptLine } from '../objects/purchase-receipt-line.object.js';
import { PurchaseReceipt } from '../objects/purchase-receipt.object.js';
import { SalesOrderLine } from '../objects/sales-order-line.object.js';
import { SalesOrder } from '../objects/sales-order.object.js';
import { StockBalance } from '../objects/stock-balance.object.js';
import { StockCountLine } from '../objects/stock-count-line.object.js';
import { StockCount } from '../objects/stock-count.object.js';
import { StockLedger } from '../objects/stock-ledger.object.js';
import { StockMovementLine } from '../objects/stock-movement-line.object.js';
import { StockMovement } from '../objects/stock-movement.object.js';
import { takenForTops } from './quality/workshop.js';
import saved from './posted-stock.json' with { type: 'json' };

// Two months of posted stock at Maple Lane Furniture, with the orders it was bought, sold and made on: what the real actions wrote when
// test/mixed/demo.test.ts played the story of test/mixed/maple-lane.ts. The work orders are taken from here by ./making/company.ts. ⛔ posted-stock.json is never edited by hand. The head of that test says how to save it anew.
//
// Days are counted back from the day the development server first loads them, so the demo company is always up to date: 42 is 42 days
// before, and "42 10:15:00" is a quarter past ten on that day, in UTC. The documents have the first numbers of the company, so this
// list stands before the drafts and before the orders that wait in index.ts, and after the prices, whose services were sold, and the batches that were made.
const env: Seed['env'] = ['dev'];

const day = (ago: number) => cel`daysAgo(${ago})`;
const moment = (text: string) => {
  const [ago, time] = text.split(' ');
  const [hours, minutes, seconds] = time.split(':');
  return cel`daysAgo(${Number(ago)}) + duration(${`${hours}h${minutes}m${seconds}s`})`;
};

const DAYS = [
  'order_date', 'promised_on', 'expected_on', 'receipt_date', 'delivery_date', 'made_on', 'expires_on', 'start_on', 'due_on', 'finished_on', 'last_posted_on', 'issue_date', 'report_date',
  'bill_date', 'due_date', 'payment_date', 'rate_date', 'item_date', 'entry_date',
  'movement_date', 'conversion_date', 'ledger_date', 'at_supplier_since', 'needed_on', 'ready_on', 'day', 'wanted_on', 'possible_on', 'rests_on_day', 'rests_on_wanted', 'decided_on',
  'value_date', 'valid_from', 'margin_date', 'missing_since', 'closed_through', 'from_day', 'through', 'date', 'invoice_date', 'loss_date',
];
const MOMENTS = ['first_confirmed_at', 'first_released_at', 'difference_accepted_at', 'posted_at', 'created_at', 'asked_at', 'started_at', 'ended_at', 'sign_of_life', 'calculated_at', 'finished_at', 'blocked_since', 'valued_through', 'looked_at', 'orders_from', 'confirmed_at', 'collected_at'];
/** A text that names days, as what a suggestion is for does: `{{-6}}` is the day in six days, written 2026-12-24. */
const DAY_IN_TEXT = /\{\{(-?\d+)\}\}/;
const text = (written: string) => {
  const parts = written.split(DAY_IN_TEXT).map((part, i) => {
    if (i % 2 === 0) return JSON.stringify(part);
    const then = `daysAgo(${part})`;
    const two = (number: string) => `(${number} < 10 ? "-0" : "-") + string(${number})`;
    return `string(${then}.getFullYear()) + ${two(`(${then}.getMonth() + 1)`)} + ${two(`${then}.getDate()`)}`;
  });
  const source = parts.filter((part) => part !== '""').join(' + ');
  return cel(Object.assign([source], { raw: [source] }));
};
const isText = (value: unknown): value is string => typeof value === 'string' && DAY_IN_TEXT.test(value);
/** The days in figures that a row keeps. */
const within = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(within) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([field, one]) => [field, within(one)])) : isText(value) ? text(value) : value;
/** Rows as they are saved, their days and moments counted back from today. A row has the fields that are not what a new one has. */
export const counted = (rows: object[]) => rows.map((row) => Object.fromEntries(
  Object.entries(row).map(([field, value]) => [field, DAYS.includes(field) ? day(value) : MOMENTS.includes(field) ? moment(value) : within(value)]),
));

/** Documents first, because their lines name them, a row before the one that reverses it, and an order before what came or went for it. */
export const postedStock: Seed[] = [
  defineSeed(SalesOrder, { env, externalId: 'id', records: counted(saved.salesOrders) }),
  defineSeed(SalesOrderLine, { env, externalId: 'id', records: counted(saved.salesOrderLines) }),
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: counted(saved.purchaseOrders) }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: counted(saved.purchaseOrderLines) }),
  defineSeed(PurchaseReceipt, { env, externalId: 'id', records: counted(saved.receipts) }),
  defineSeed(PurchaseReceiptLine, { env, externalId: 'id', records: counted(saved.receiptLines) }),
  defineSeed(Delivery, { env, externalId: 'id', records: counted(saved.deliveries) }),
  // A line of a return names the line that came back.
  ...[false, true].map((back) => defineSeed(DeliveryLine, {
    env, externalId: 'id', records: counted(saved.deliveryLines.filter((line) => 'returned_line' in line === back)),
  })),
  defineSeed(StockMovement, {
    env,
    externalId: 'id',
    records: saved.movements.map((row) => ({ ...row, movement_date: day(row.movement_date), created_at: moment(row.created_at) })),
  }),
  defineSeed(StockMovementLine, { env, externalId: 'id', records: saved.movementLines }),
  defineSeed(Conversion, { env, externalId: 'id', records: counted(saved.conversions) }),
  defineSeed(ConversionLine, { env, externalId: 'id', records: counted(saved.conversionLines) }),
  defineSeed(StockCount, {
    env,
    externalId: 'id',
    records: saved.counts.map((row) => ({ ...row, created_at: moment(row.created_at) })),
  }),
  defineSeed(StockCountLine, {
    env,
    externalId: 'id',
    records: saved.countLines.map((row) => ({ ...row, counted_on: moment(row.counted_on) })),
  }),
  defineSeed(StockLedger, {
    env,
    externalId: 'id',
    // Its source is named by an object and a record, which is not a lookup, so the loader does not see by itself that the documents come first. ⛔ Not the reports: an inspection names
    // the ledger row with which pieces came in, and a report by its receipt line a hold, so there is no order in which each comes after what it names. So the reports have ids of the form that the loader takes as they are.
    dependsOn: ['erp_stock_movement', 'erp_stock_count', 'erp_purchase_receipt', 'erp_delivery', 'erp_material_issue'],
    records: saved.ledger.map((row) => ({ ...row, ledger_date: day(row.ledger_date), posted_at: moment(row.posted_at) })),
  }),
  defineSeed(StockBalance, {
    env,
    externalId: 'id',
    records: saved.balances.map((row) => ({ ...row, ...(row.warehouse === 'WORKSHOP' && takenForTops(row.item) ? { on_hand: Number((row.on_hand - takenForTops(row.item)).toFixed(5)) } : {}), ...(row.last_counted_at ? { last_counted_at: moment(row.last_counted_at) } : {}) })),
  }),
];
