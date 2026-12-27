import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx, Row } from '../context.js';
import { openTheOnly } from '../only-draft.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { answerBills, proposeBills, type Proposed } from './billing.js';
import { rowsNaming } from './goods-days.js';

/**
 * The buttons **Bill** and *Settled Outside* for customers: rules 51 and 60 of docs/stages/03/design.md. Each works on ticked rows and on one by itself. Card 3 of stage 3 owns this file.
 */

/** What each of these buttons answers. A draft that is alone opens. */
const answer = async (ctx: Ctx & Pick<ActionContext, 'text'>, proposed: Proposed, ...said: [ticked: string[], rowOf: (line: Row) => string | string[]]) =>
  openTheOnly('erp_sales_bill', proposed.drafts, await answerBills(ctx, proposed, ...said), 'drafts');

/** From orders, and from goods that were sold without one: every line of what is ticked. */
export const billSalesOrders = async (input: Ticked, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_sales_order_line', 'sales_order', ticked, ['sales_order']);
  return answer(ctx, await proposeBills(ctx, 'sales', { orderLines: lines.map(({ id }) => id) }), ticked, (line) => line.sales_order);
};
export const billSoldGoods = async (input: Ticked, ctx: ActionContext<'erp_stock_movement', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_stock_movement_line', 'stock_movement', ticked, ['stock_movement']);
  return answer(ctx, await proposeBills(ctx, 'sales', { movementLines: lines.map(({ id }) => id) }), ticked, (line) => line.stock_movement);
};

/** From the lines themselves. */
export const billSalesLines = async (input: Ticked, ctx: ActionContext<'erp_sales_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  return answer(ctx, await proposeBills(ctx, 'sales', { orderLines: ticked }), ticked, (line) => line.id);
};
export const billSoldLines = async (input: Ticked, ctx: ActionContext<'erp_stock_movement_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  return answer(ctx, await proposeBills(ctx, 'sales', { movementLines: ticked }), ticked, (line) => line.id);
};

/** Drafts that nobody will owe. The note says why. */
export type Outside = Ticked & { note?: string };
export const noteOf = ({ note }: Outside) => {
  const said = String(note ?? '').trim();
  if (!said) throw { code: 'BILL_NOT_POSTED', reason: 'settled_note', params: {} };
  return { kind: 'settled_outside' as const, note: said };
};
export const settleSalesLines = async (input: Outside, ctx: ActionContext<'erp_sales_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_manage_money');
  return answer(ctx, await proposeBills(ctx, 'sales', { orderLines: ticked }, noteOf(input)), ticked, (line) => line.id);
};
export const settleSoldLines = async (input: Outside, ctx: ActionContext<'erp_stock_movement_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_manage_money');
  return answer(ctx, await proposeBills(ctx, 'sales', { movementLines: ticked }, noteOf(input)), ticked, (line) => line.id);
};
