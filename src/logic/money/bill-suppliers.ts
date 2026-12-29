import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx, Row } from '../context.js';
import { tickedOf, type Ticked } from '../pressed.js';
import { whole } from '../quantities.js';
import { openTheOnly } from '../only-draft.js';
import { byId } from '../records.js';
import { noteOf, type Outside } from './bill-customers.js';
import { answerBills, proposeBills, type Proposed } from './billing.js';
import { rowsNaming } from './goods-days.js';
import { notSettledOf } from './not-settled.js';
import { mayEnterFor } from './sees-costs.js';

/**
 * The buttons **Bill**, *Enter Supplier's Bill* and *Settled Outside* for suppliers: rules 51, 60 and 69 of docs/stages/03/design.md. Each works on ticked rows and on one by itself. Card 6 of
 * stage 3 owns this file.
 */

/** What each of these buttons answers: the drafts, and of which lines on them something waits for inspection or is held. */
const answer = async (ctx: Ctx & Pick<ActionContext, 'text'>, proposed: Proposed, ...said: [ticked: string[], rowOf: (line: Row) => string | string[]]) =>
  openTheOnly('erp_purchase_bill', proposed.drafts, { ...(await answerBills(ctx, proposed, ...said)), not_settled: await notSettledOf(ctx, proposed.lines) }, 'drafts');

/** From orders, and from goods that were bought without one: every line of what is ticked. */
export const billPurchaseOrders = async (input: Ticked, ctx: ActionContext<'erp_purchase_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_purchase_order_line', 'purchase_order', ticked, ['purchase_order']);
  return answer(ctx, await proposeBills(ctx, 'purchase', { orderLines: lines.map(({ id }) => id) }), ticked, (line) => line.purchase_order);
};
export const billBoughtGoods = async (input: Ticked, ctx: ActionContext<'erp_stock_movement', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_stock_movement_line', 'stock_movement', ticked, ['stock_movement']);
  return answer(ctx, await proposeBills(ctx, 'purchase', { movementLines: lines.map(({ id }) => id) }), ticked, (line) => line.stock_movement);
};

/** From the lines themselves. */
export const billPurchaseLines = async (input: Ticked, ctx: ActionContext<'erp_purchase_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  return answer(ctx, await proposeBills(ctx, 'purchase', { orderLines: ticked }), ticked, (line) => line.id);
};
export const billBoughtLines = async (input: Ticked, ctx: ActionContext<'erp_stock_movement_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  return answer(ctx, await proposeBills(ctx, 'purchase', { movementLines: ticked }), ticked, (line) => line.id);
};

/** Of a receipt what it brought and still keeps, and no more than is to bill of the order line. What is no receipt, or not in force, is left out. */
export const billReceipts = async (input: Ticked, ctx: ActionContext<'erp_purchase_receipt', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  const receipts = [...(await byId(ctx, 'erp_purchase_receipt', ticked)).values()];
  const inForce = receipts.filter(({ status, kind }) => status === 'posted' && kind === 'receipt');
  const brought = await rowsNaming(ctx, 'erp_purchase_receipt_line', 'purchase_receipt', inForce.map(({ id }) => id), ['purchase_receipt', 'order_line', 'base_quantity']);
  const atMost = new Map<string, number>();
  const add = (order_line: string, quantity: number) => atMost.set(order_line, (atMost.get(order_line) ?? 0) + quantity);
  const lines = new Map(brought.map((line) => [line.id, line]));
  const back = await rowsNaming(ctx, 'erp_purchase_receipt_line', 'returned_line', lines.keys(), ['purchase_receipt', 'returned_line', 'base_quantity']);
  const returns = await byId(ctx, 'erp_purchase_receipt', back.map((line) => line.purchase_receipt), ['status']);
  for (const line of brought) add(line.order_line, whole(line.base_quantity));
  for (const line of back) if (returns.get(line.purchase_receipt)!.status === 'posted') add(lines.get(line.returned_line)!.order_line, -whole(line.base_quantity));
  const proposed = await proposeBills(ctx, 'purchase', { orderLines: [...atMost.keys()], atMost });
  for (const receipt of receipts)
    if (!inForce.includes(receipt)) proposed.lines.push({ line: receipt, field: 'order_line', document: receipt.receipt_number!, from: receipt, quantity: 0, why: 'not_traded', drafts: [] });
  return answer(ctx, proposed, ticked, ({ id }) => [id, ...brought.filter(({ order_line }) => order_line === id).map((line) => line.purchase_receipt)]);
};

/** Drafts that nobody will owe. The note says why. */
export const settlePurchaseLines = async (input: Outside, ctx: ActionContext<'erp_purchase_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_manage_money');
  return answer(ctx, await proposeBills(ctx, 'purchase', { orderLines: ticked }, noteOf(input)), ticked, (line) => line.id);
};
export const settleBoughtLines = async (input: Outside, ctx: ActionContext<'erp_stock_movement_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_manage_money');
  return answer(ctx, await proposeBills(ctx, 'purchase', { movementLines: ticked }, noteOf(input)), ticked, (line) => line.id);
};
