import type { HookContext } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { ordersOfOperations, valueOutsideLines, wakeOrders } from './outside-costs.js';
import { rowsBy, sortedBy } from './reading.js';

/**
 * What a posting changes about the cost of outside work (rules 291 and 292 of docs/stages/05/design.md), in its transaction: the hooks of src/hooks/outside-costs.hook.ts. Those of supplier's bills are in bills.ts. The
 * action holds the documents then. ⛔ They come after the hooks of src/hooks/costs.hook.ts, which keep what a confirmed line costs.
 */
/** A receipt or its reversal was posted. */
export const outsideReceived = async (ctx: HookContext<'erp_purchase_receipt', 'afterUpdate'>) => {
  const receipt = (await ctx.api.object('erp_purchase_receipt').findOne({ where: { id: ctx.previous!.id } }))!;
  const lines = sortedBy(await rowsBy(ctx, 'erp_purchase_receipt_line', 'purchase_receipt', [receipt.id], ['order_line', 'line_number']), (line) => Number(line.line_number));
  const first = new Map([...lines].reverse().map((line) => [line.order_line!, line]));
  await valueOutsideLines(ctx, [...first.keys()], {
    posted_at: new Date(receipt.posted_at!).toISOString(), posted_by: ctx.user?.id ?? null,
    of: (line) => ({ object: 'erp_purchase_receipt', record: receipt.id, number: receipt.receipt_number!, line: first.get(line) }),
  }, receipt.organization_id);
};

const outsideOperations = async (ctx: Ctx, purchase_order: string) =>
  rowsBy(ctx, 'erp_purchase_order_line', 'purchase_order', [purchase_order], ['line_number', 'work_order_operation'], { work_order_operation: { $ne: null } });
/** A purchase order was confirmed: what came for it is worth what it says now, and what is expected of its work orders is worked out anew. */
export const outsideConfirmed = async (ctx: HookContext<'erp_purchase_order', 'afterUpdate'>) => {
  const order = (await ctx.api.object('erp_purchase_order').findOne({ where: { id: ctx.previous!.id } }))!;
  const lines = new Map((await outsideOperations(ctx, order.id)).map((line) => [line.id, line]));
  if (!lines.size) return;
  await wakeOrders(ctx, (await ordersOfOperations(ctx, new Set([...lines.values()].map((line) => line.work_order_operation!)))).values(), true);
  await valueOutsideLines(ctx, [...lines.keys()], {
    posted_at: new Date().toISOString(), posted_by: ctx.user?.id ?? null, of: (line) => ({ object: 'erp_purchase_order', record: order.id, number: order.order_number!, line: lines.get(line) }),
  }, order.organization_id);
};
/** It was cancelled, so another one was confirmed last. */
export const outsideCancelled = async (ctx: HookContext<'erp_purchase_order', 'afterUpdate'>) => {
  const lines = await outsideOperations(ctx, ctx.previous!.id);
  await wakeOrders(ctx, (await ordersOfOperations(ctx, new Set(lines.map((line) => line.work_order_operation!)))).values(), true);
};
/** So it is when a line is deleted. */
export const outsideLineDeleted = async (ctx: HookContext<'erp_purchase_order_line', 'beforeDelete'>) =>
  wakeOrders(ctx, (await ordersOfOperations(ctx, [ctx.previous!.work_order_operation!])).values(), true);

/** Rule 213 of docs/stages/06-quality/design.md: pieces that a supplier has worked on were scrapped by a decision, or that was taken back. */
export const outsideDecided = async (ctx: HookContext<'erp_hold_decision', 'afterInsert' | 'afterUpdate'>) => {
  const decision = (await ctx.api.object('erp_hold_decision').findOne({ where: { id: (ctx.previous ?? ctx.result)!.id! } }))!;
  const hold = (await ctx.api.object('erp_hold').findOne({ where: { id: decision.hold } }))!;
  const [line] = await rowsBy(ctx, 'erp_purchase_receipt_line', 'production_report', hold.source_record ? [hold.source_record] : [], ['order_line']);
  if (!line) return;
  await valueOutsideLines(ctx, [line.order_line!], {
    posted_at: new Date().toISOString(), posted_by: ctx.user?.id ?? null, of: () => ({ object: 'erp_hold', record: hold.id, number: hold.hold_number! }),
  }, hold.organization_id);
};
