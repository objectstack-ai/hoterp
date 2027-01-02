import { asEntered, asSavedAgain, isBackAlone, isFirstBack, rowsOf, type LineHook, type Row } from './context.js';
import { CUSTOMER_PAYMENT, SUPPLIER_PAYMENT } from './drafts.js';
import { costEntryLineSaved } from './costs/entry-drafts.js';
import { deliveryLineSaved } from './goods/deliveries-as-saved.js';
import { receiptLineSaved } from './goods/receipts-as-saved.js';
import { approvalOfOrders } from './money/approved.js';
import { purchaseBillLineSaved, salesBillLineSaved } from './money/bills-as-saved.js';
import { purchaseCreditLineSaved, salesCreditLineSaved } from './money/credits-as-saved.js';
import { customerPaymentLineSaved, supplierPaymentLineSaved } from './money/payments-as-saved.js';
import { itemStillThere } from './items/item-gone.js';
import { refuseInactiveRate } from './money/tax-rates.js';
import { issueLineSaved } from './production/issues-as-saved.js';
import { shelvesAreBack } from './shelves/shelf-on-line.js';
import { movementLineSaved } from './stock/movement-line-as-saved.js';
import { baseQuantity } from './quantities.js';
import { refuseUnitEntered } from './units-entered.js';

/**
 * Rule 25a of docs/stages/01/design.md for the lines of drafts, for src/hooks/restored.hook.ts. A line comes back only to a draft: the platform refuses it where the document is closed already.
 * ⛔ So every line that comes back by itself is saved again after it (`asSavedAgain`): that takes the document, and refuses where somebody has confirmed or posted it in the meantime. What only one kind of document needs is with
 * the hook of its lines.
 */
type Restored = LineHook & { object: string; result: any; dispatch?: { mode: 'record' | 'per-row'; index: number } };

/** Lines that have an item when they are saved, though it may be entered as a barcode. */
const ENTERED_BY_BARCODE = ['erp_stock_movement_line', 'erp_material_issue_line'];

/**
 * Before a line with goods comes back: an item that is deleted by now, a unit that its item does not have any more, and a tax rate that is inactive by now, are refused as if they were entered now. A bill takes the rate of an order line or of the line that it
 * credits as it is.
 */
export const lineComesBack = async (ctx: LineHook & { object: string }) => {
  const line = ctx.input;
  // A request in words and a bill for freight have lines without an item. One with a base unit had an item, and the platform lets it come back without.
  const item = line.item || line.base_unit || ENTERED_BY_BARCODE.includes(ctx.object) ? await itemStillThere(ctx, line.item, line.line_number) : null;
  if (item?.kind === 'service' && ['erp_stock_movement_line', 'erp_material_issue_line'].includes(ctx.object))
    throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { line: String(line.line_number), item: item.code } };
  if (item && line.unit) await refuseUnitEntered(asEntered(ctx), line, item);
  if (!line.order_line && !line.credited_line) await refuseInactiveRate(ctx, line);
};

/** After it: the bill or credit has its tax and its totals with the line. In two hooks, as when a line is saved: together they are over the 32 KB that the platform takes. */
const once = async (ctx: Restored, hook: (ctx: any) => unknown) => { if (isFirstBack(ctx)) await asSavedAgain(ctx, hook); };
export const salesBillLineIsBack = (ctx: Restored) => once(ctx, salesBillLineSaved);
export const salesCreditLineIsBack = (ctx: Restored) => once(ctx, salesCreditLineSaved);
export const purchaseBillLineIsBack = (ctx: Restored) => once(ctx, purchaseBillLineSaved);
export const purchaseCreditLineIsBack = (ctx: Restored) => once(ctx, purchaseCreditLineSaved);

/** After a line of goods or costs is back in a draft that was there. Post works out the rest. */
const alone = async (ctx: Restored, hook: (ctx: any) => unknown) => { if (isBackAlone(ctx)) await asSavedAgain(ctx, hook); };
/**
 * A line of a movement or of an issue says its base quantity while it is a draft. Post writes what it is by then, and until Post a line that comes back with its document must not say what its unit held before. Only that is
 * written: the hook of a changed line would refuse things that Post says better, and with one line the whole document would stay away. A line that takes goods from a hold keeps its base quantity, which is the most that a person
 * may enter there (rule 214 of docs/stages/06-quality/design.md).
 */
const inBaseUnits = async (ctx: Restored, hook: (ctx: any) => unknown) => {
  if (isBackAlone(ctx)) return asSavedAgain(ctx, hook);
  const line = ctx.result;
  if (line.hold) return;
  const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
  if (!item) return;
  const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
  const { refusal, ...base } = baseQuantity(line, item as typeof item & { code: string }, unit);
  const now = { ...(refusal ? { base_units_per_unit: null, base_quantity: null } : base), ...(ctx.object === 'erp_material_issue_line' ? { base_unit: item.base_unit } : {}) };
  await asSavedAgain(ctx, (saved) => Object.assign(saved.input, now));
};
export const movementLineIsBack = async (ctx: Restored) => {
  await inBaseUnits(ctx, movementLineSaved);
  await shelvesAreBack(ctx, 'erp_stock_movement', 'stock_movement', ({ movement_type, from_warehouse, to_warehouse }) => {
    const comesIn = movement_type === 'receipt';
    return { warehouse: comesIn ? to_warehouse : from_warehouse, comesIn, ...(movement_type === 'transfer' ? { to: to_warehouse } : {}) };
  });
};
export const deliveryLineIsBack = async (ctx: Restored) => {
  await alone(ctx, deliveryLineSaved);
  await shelvesAreBack(ctx, 'erp_delivery', 'delivery', ({ warehouse, kind }) => ({ warehouse, comesIn: kind === 'return' }));
};
export const receiptLineIsBack = async (ctx: Restored) => {
  await alone(ctx, receiptLineSaved);
  await shelvesAreBack(ctx, 'erp_purchase_receipt', 'purchase_receipt', ({ warehouse, kind }) => ({ warehouse, comesIn: kind !== 'return' }));
};
export const issueLineIsBack = async (ctx: Restored) => {
  await inBaseUnits(ctx, issueLineSaved);
  await shelvesAreBack(ctx, 'erp_material_issue', 'material_issue', ({ warehouse, kind }) => ({ warehouse, comesIn: kind === 'return' }));
};
export const costEntryLineIsBack = (ctx: Restored) => alone(ctx, costEntryLineSaved);

/** After the line of a payment is back in its draft: it is of the customer or supplier that the payment has by now, and what it pays of an order was not approved with the rest (rule 95 of docs/stages/03/design.md). */
const paymentLineIsBack = async (ctx: Restored, { object, field }: typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT, party: 'customer' | 'supplier') => {
  if (!isBackAlone(ctx)) return;
  const line: Row = ctx.result;
  await approvalOfOrders({ ...ctx, event: 'beforeInsert' }, object, { line, id: line[field], byPerson: true });
  const payment = await rowsOf(ctx, object).findOne({ where: { id: line[field] } });
  if (payment && payment[party] !== line[party]) await rowsOf(ctx, ctx.object).update({ id: line.id, [party]: payment[party] });
};
export const customerPaymentLineIsBack = async (ctx: Restored) => { await alone(ctx, customerPaymentLineSaved); await paymentLineIsBack(ctx, CUSTOMER_PAYMENT, 'customer'); };
export const supplierPaymentLineIsBack = async (ctx: Restored) => { await alone(ctx, supplierPaymentLineSaved); await paymentLineIsBack(ctx, SUPPLIER_PAYMENT, 'supplier'); };
