import type { HookContext } from '@objectstack/spec/data';
import { CAN_WAIT } from '../approvals/waiting.js';
import type { LineHook, Saves } from '../context.js';
import { draftOnly, itemOfLine, lineOfDraft, PURCHASE_ORDER, SALES_ORDER, type LineOfDraft } from '../drafts.js';
import { salesBillNamesLine } from '../money/sales-bills-as-saved.js';
import { purchaseBillNamesLine } from '../money/supplier-bills-as-saved.js';
import { taxOnOrder, taxOnOrderLine } from '../money/tax-on-orders.js';
import { outsideOnOrderLine } from '../outside/ordering.js';
import { requestOfLine, requestOfRestoredLine } from '../requests/requests.js';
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

/**
 * The same for the lines of a purchase order, and what the supplier calls the item. A line that is for another request line than before changes what is ordered
 * for both (rule 46).
 */
export const purchaseOrderLineSaved = async (ctx: HookContext<'erp_purchase_order_line', Saves>) => {
  const taken = await lineOfDraft(ctx, PURCHASE_ORDER, CAN_WAIT);
  if (!taken) return;
  await outsideOnOrderLine(ctx, taken);
  const item = await itemOfLine(ctx, taken.line, PURCHASE_ORDER);
  noteOtherUnit(ctx, taken);
  await keptOnLine(ctx, taken, PURCHASE_ORDER, purchaseBillNamesLine);
  if (item) await supplierCodeOnLine(ctx, taken, item);
  await taxOnOrderLine(ctx, taken, item, PURCHASE_ORDER, await priceOnLine(ctx, taken, item, PURCHASE_ORDER));
  if (taken.byPerson) await requestOfLine(ctx, taken);
};
/** And for one that came back from the recycle bin. */
export const purchaseOrderLineRestored = (ctx: HookContext<'erp_purchase_order_line', 'afterRestore'>) => requestOfRestoredLine(ctx, ctx.input);
