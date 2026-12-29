import type { HookContext } from '@objectstack/spec/data';
import { dayOf } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { costsOfLines, keepConfirmedCosts, keepFirstCosts, LINE_FIELDS, ORDER_FIELDS } from './order-costs.js';
import { rowsBy, sortedBy } from './reading.js';
import { valueConversionLines, valueMovementLines, valueOrderLines } from './value-rows.js';

/**
 * What a posting costs, in the transaction of that posting: the hooks of src/hooks/costs.hook.ts. Each waits for the last write of an action, the moment on the document or the number of the Confirm. The
 * action holds the documents then, and the rows of the stock ledger are there.
 *
 * ⛔ Nothing here is told to who posted: a clerk does not know that goods have a cost.
 */
type After<O extends 'erp_purchase_receipt' | 'erp_stock_movement' | 'erp_purchase_order'> = HookContext<O, 'afterUpdate'>;

/** A receipt, a return to the supplier, or the reversal of either was posted. */
export const receiptPosted = async (ctx: After<'erp_purchase_receipt'>) => {
  const receipt = (await ctx.api.object('erp_purchase_receipt').findOne({ where: { id: ctx.previous!.id } }))!;
  const lines = sortedBy(await rowsBy(ctx, 'erp_purchase_receipt_line', 'purchase_receipt', [receipt.id], ['order_line', 'line_number']), (line) => Number(line.line_number));
  // Of several lines for one order line, in several batches, the first one.
  const first = new Map([...lines].reverse().map((line) => [line.order_line!, line]));
  await valueOrderLines(ctx, [...first.keys()], {
    posted_at: new Date(receipt.posted_at!).toISOString(), posted_by: ctx.user?.id ?? null,
    of: (line) => ({ object: 'erp_purchase_receipt', record: receipt.id, number: receipt.receipt_number!, line: first.get(line) }),
  }, receipt.organization_id);
};

/** Goods came in without an order, or that was reversed. */
export const movementPosted = async (ctx: After<'erp_stock_movement'>) => {
  const posted = (await ctx.api.object('erp_stock_movement').findOne({ where: { id: ctx.previous!.id } }))!;
  const linesOf = (movement: string) => rowsBy(ctx, 'erp_stock_movement_line', 'stock_movement', [movement], ['line_number']);
  const own = await linesOf(posted.id);
  const brought = posted.reverses ? await linesOf(posted.reverses) : own;
  // A reversal keeps the numbers of the lines.
  const numbered = new Map(own.map((line) => [Number(line.line_number), line]));
  const lines = new Map(brought.map((line) => [line.id, numbered.get(Number(line.line_number))]));
  await valueMovementLines(ctx, [...lines.keys()], {
    posted_at: new Date(posted.posted_at!).toISOString(), posted_by: ctx.user?.id ?? null,
    of: (line) => ({ object: 'erp_stock_movement', record: posted.id, number: posted.movement_number!, line: lines.get(line) }),
  }, posted.organization_id);
};

/** A conversion was reversed: what was added to the cost of what came in is taken off (rule 368 of docs/stages/07/design.md). */
export const conversionReversed = async (ctx: HookContext<'erp_conversion', 'afterUpdate'>) => {
  const posted = (await ctx.api.object('erp_conversion').findOne({ where: { id: ctx.previous!.id } }))!;
  const linesOf = (conversion: string) => rowsBy(ctx, 'erp_conversion_line', 'conversion', [conversion], ['line_number'], { side: 'in' });
  // A reversal keeps the numbers of the lines.
  const own = new Map((await linesOf(posted.id)).map((line) => [Number(line.line_number), line]));
  const lines = new Map((await linesOf(posted.reverses!)).map((line) => [line.id, own.get(Number(line.line_number))]));
  await valueConversionLines(ctx, [...lines.keys()], {
    posted_at: new Date(posted.posted_at!).toISOString(), posted_by: ctx.user?.id ?? null,
    of: (line) => ({ object: 'erp_conversion', record: posted.id, number: posted.conversion_number!, line: lines.get(line) }),
  }, posted.organization_id);
};

/** A line that was confirmed and never received is deleted from an order that was reopened. */
export const orderLineDeleted = async (ctx: HookContext<'erp_purchase_order_line', 'beforeDelete'>) => {
  await ctx.api.object('erp_purchase_order_cost').delete({ multi: true, where: { purchase_order_line: ctx.previous!.id } });
};

/** A purchase order was confirmed. */
export const orderConfirmed = async (ctx: After<'erp_purchase_order'>) => {
  const order = (await ctx.api.object('erp_purchase_order').findOne({ where: { id: ctx.previous!.id }, fields: ['id', ...ORDER_FIELDS] }))!;
  const company = await companyCurrency(ctx, order.organization_id);
  if (!company) return;
  const now = new Date();
  const lines = await rowsBy(ctx, 'erp_purchase_order_line', 'purchase_order', [order.id], [...LINE_FIELDS]);
  const byId = new Map(lines.map((line) => [line.id, line]));
  // Goods that came before costs were kept, and that nobody has valued yet: until today their line costs what it did when it was first confirmed. ⛔ Before the row of today, which would else hold for every earlier day.
  const kept = await costsOfLines(ctx, byId.keys());
  const came = await rowsBy(ctx, 'erp_purchase_receipt_line', 'order_line', [...byId.keys()].filter((line) => !kept.has(line)), ['order_line']);
  await keepFirstCosts(ctx, [...new Set(came.map((line) => line.order_line!))], company, order.organization_id);
  const changed = new Set(await keepConfirmedCosts(ctx, order, lines, company, dayOf(ctx, now)));
  await valueOrderLines(ctx, lines.filter((line) => changed.has(line.id) && Number(line.delivered_quantity) > 0).map(({ id }) => id), {
    posted_at: now.toISOString(), posted_by: ctx.user?.id ?? null,
    of: (line) => ({ object: 'erp_purchase_order', record: order.id, number: order.order_number!, line: byId.get(line) }),
  }, order.organization_id);
};
