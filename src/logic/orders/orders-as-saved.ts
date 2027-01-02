import type { HookContext } from '@objectstack/spec/data';
import { CAN_WAIT } from '../approvals/waiting.js';
import { blanketOnOrder } from '../blanket/on-order.js';
import { asSavedAgain, hasOtherBaseUnit, isBackAlone, isFirstBack, rowsOf, type Ctx, type LineHook, type Row, type Saves } from '../context.js';
import { draftOnly, itemOfLine, lineOfDraft, PURCHASE_ORDER, SALES_ORDER, type LineOfDraft } from '../drafts.js';
import { writeProgress } from '../goods/moving.js';
import type { AnyOrder } from '../goods/orders.js';
import { salesBillNamesLine } from '../money/sales-bills-as-saved.js';
import { purchaseBillNamesLine } from '../money/supplier-bills-as-saved.js';
import { taxOnOrder, taxOnOrderLine } from '../money/tax-on-orders.js';
import { outsideOnOrderLine } from '../outside/ordering.js';
import { refuseRequest, requestOfLine, takeRequestLines } from '../requests/requests.js';
import { keptOnLine, keptOnOrder, loseLinks } from './confirmed-before.js';
import { addressOnOrder, partyOnOrder } from './parties.js';
import { priceOnLine } from './price-on-line.js';
import { supplierCodeOnLine } from './supplier-codes.js';

/** Rule 8 for an order itself: a change saved while someone confirms, closes or cancels it is either part of that or refused. */
const orderSaved = async (ctx: LineHook, order: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  const taken = await draftOnly(ctx, order, CAN_WAIT);
  // In this order: a form that fills in the currency of the customer who was there already has changed nothing, also on an order that was confirmed (rule 94).
  const party = await partyOnOrder(ctx, taken.before, order);
  keptOnOrder(ctx, taken.before, order);
  await blanketOnOrder(ctx, taken, order);
  return { ...taken, party };
};
export const salesOrderSaved = async (ctx: HookContext<'erp_sales_order', Saves>) => {
  const taken = await orderSaved(ctx, SALES_ORDER);
  if (taken.party) await addressOnOrder(ctx, taken.party);
  await taxOnOrder(ctx, taken, SALES_ORDER);
};
export const purchaseOrderSaved = async (ctx: HookContext<'erp_purchase_order', Saves>) => {
  await taxOnOrder(ctx, await orderSaved(ctx, PURCHASE_ORDER), PURCHASE_ORDER);
};

/**
 * After `itemOfLine`: notes that a line that was confirmed got another unit, so that the next Confirm takes what the
 * unit holds then (rule 26). The note stays when the unit is changed back. Confirm removes it. It is on `line` too,
 * because the price of the line is looked up right after (`baseUnitsOf`).
 */
export const noteOtherUnit = (ctx: LineHook, { line, before }: Pick<LineOfDraft, 'line' | 'before'>) => {
  if (ctx.event === 'beforeUpdate' && before.confirmed && line.unit !== before.unit) ctx.input.unit_changed = line.unit_changed = true;
};

/**
 * Rule 8 for the lines of a sales order, their numbers, the base unit they are kept in, the warehouse of a line that names none, and the note that
 * a confirmed line got another unit. The base quantity is not written here: Confirm computes it (rule 26).
 *
 * ⛔ In this order: the order is taken first, and each step uses what the ones before it leave.
 */
export const salesOrderLineSaved = async (ctx: HookContext<'erp_sales_order_line', Saves>) => {
  const taken = await lineOfDraft(ctx, SALES_ORDER, CAN_WAIT);
  if (!taken) return;
  const item = await itemOfLine(ctx, taken.line, SALES_ORDER);
  noteOtherUnit(ctx, taken);
  await keptOnLine(ctx, taken, SALES_ORDER, salesBillNamesLine);
  if (ctx.event === 'beforeDelete') await loseLinks(ctx, taken.before.id);
  await taxOnOrderLine(ctx, taken, item, SALES_ORDER, await priceOnLine(ctx, taken, item, SALES_ORDER));
};

/** The same for the lines of a purchase order, and what the supplier calls the item. */
const purchaseLineFilled = async (ctx: HookContext<'erp_purchase_order_line', Saves>) => {
  const taken = await lineOfDraft(ctx, PURCHASE_ORDER, CAN_WAIT);
  if (!taken) return;
  await outsideOnOrderLine(ctx, taken);
  const item = await itemOfLine(ctx, taken.line, PURCHASE_ORDER);
  noteOtherUnit(ctx, taken);
  await keptOnLine(ctx, taken, PURCHASE_ORDER, purchaseBillNamesLine);
  if (item) await supplierCodeOnLine(ctx, taken, item);
  await taxOnOrderLine(ctx, taken, item, PURCHASE_ORDER, await priceOnLine(ctx, taken, item, PURCHASE_ORDER));
  return taken;
};
/** A line that is for another request line than before changes what is ordered for both (rule 46). */
export const purchaseOrderLineSaved = async (ctx: HookContext<'erp_purchase_order_line', Saves>) => {
  const taken = await purchaseLineFilled(ctx);
  if (taken?.byPerson) await requestOfLine(ctx, taken);
};

/**
 * After a line that was confirmed is deleted from a reopened order: how far the order is delivered or received, and billed, goes by the lines that are left. The hook before it holds the order. A line that
 * was never confirmed changes neither.
 */
const orderLineGone = async (hook: { previous?: unknown }, { object, field }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  const ctx = hook as unknown as Ctx;
  const id = (hook.previous as Row | undefined)?.[field];
  const order = id ? ((await rowsOf(ctx, object).findOne({ where: { id } })) as AnyOrder | null) : null;
  // It is gone when the lines go with their order.
  if (order) await writeProgress(ctx, object, [order]);
};
export const salesOrderLineGone = (ctx: HookContext<'erp_sales_order_line', 'afterDelete'>) => orderLineGone(ctx, SALES_ORDER);
export const purchaseOrderLineGone = (ctx: HookContext<'erp_purchase_order_line', 'afterDelete'>) => orderLineGone(ctx, PURCHASE_ORDER);

/**
 * Rule 25a of docs/stages/01/design.md: a line that comes back from the recycle bin is as one that was never confirmed. What it had ordered and reserved was given up when
 * it was deleted, and others can have it by now. So its request line needs no counting here: the deletion did that. Then the order gets its total and its tax with the line.
 *
 * A line that had no price and names a blanket order line has just got the agreed one (`salesOrderLineBackFromBlanket`), and no amount yet. ⛔ So it is saved again also when it is not the first: Confirm adds up the amounts.
 */
const NEVER_CONFIRMED = {
  confirmed: false, reopened: false, unit_changed: false, ordered_quantity: 0, open_quantity: 0, base_units_per_unit: null, base_quantity: null, to_bill_quantity: null, to_credit_quantity: null,
  confirmed_quantity: null, confirmed_unit: null, confirmed_price: null, confirmed_discount: null, confirmed_tax_rate: null, search_text: null,
  confirmed_blanket_order_line: null, takes_quantity: 0,
};
export const salesOrderLineRestored = async (ctx: HookContext<'erp_sales_order_line', 'afterRestore'>) => {
  if (ctx.result.confirmed) await ctx.api.object('erp_sales_order_line').update({ id: ctx.result.id, ...NEVER_CONFIRMED, customer: null, reserved_quantity: 0 });
  if (isFirstBack(ctx) || (ctx.result.blanket_order_line && ctx.result.price == null) || (await hasOtherBaseUnit(ctx))) await asSavedAgain(ctx, salesOrderLineSaved);
};
export const purchaseOrderLineRestored = async (ctx: HookContext<'erp_purchase_order_line', 'afterRestore'>) => {
  if (ctx.result.confirmed) await ctx.api.object('erp_purchase_order_line').update({ id: ctx.result.id, ...NEVER_CONFIRMED, supplier: null, asks_request_anew: false, not_here_quantity: null, work_to_do: null });
  if (isFirstBack(ctx) || (ctx.result.blanket_order_line && ctx.result.price == null) || (await hasOtherBaseUnit(ctx))) await asSavedAgain(ctx, purchaseLineFilled); // for the same request line as before
};
/** After it, as a hook of its own, because with it that script would be too large: a request that is closed by now takes no new line (rule 46). */
export const purchaseOrderLineAsksAgain = async (ctx: HookContext<'erp_purchase_order_line', 'afterRestore'>) => {
  // ⛔ Those of a whole order are taken together, because `takeRequestLines` takes them in the order in which Confirm does.
  if (!isFirstBack(ctx)) return;
  const naming = isBackAlone(ctx) ? [ctx.result] : await ctx.api.object('erp_purchase_order_line').find({
    where: { purchase_order: ctx.result.purchase_order, purchase_request_line: { $ne: null } }, fields: ['line_number', 'purchase_request_line'], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000,
  });
  const { lines, requests } = await takeRequestLines(ctx, naming.map((line) => line.purchase_request_line));
  for (const { line_number, purchase_request_line } of naming) {
    const asked = lines.get(purchase_request_line!);
    if (asked) refuseRequest({ line: String(line_number) }, requests.get(asked.purchase_request)!);
  }
};
