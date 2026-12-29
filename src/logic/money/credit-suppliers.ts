import type { ActionContext } from '@objectstack/spec/ui';
import { tickedOf, type Ticked } from '../pressed.js';
import { answerCredits, creditBill, proposeCredits } from './credit-drafts.js';
import { rowsNaming } from './goods-days.js';
import { mayEnterFor } from './sees-costs.js';

/** The button **Credit** for suppliers: rule 72 of docs/stages/03/design.md. Card 6 of stage 3 owns this file. */

/** From orders and from their lines, ticked or one by itself: for goods that went back or never came, after they were billed. */
export const creditPurchaseOrders = async (input: Ticked, ctx: ActionContext<'erp_purchase_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_purchase_order_line', 'purchase_order', ticked, ['purchase_order']);
  return answerCredits(ctx, 'purchase', await proposeCredits(ctx, 'purchase', lines.map(({ id }) => id)), ticked, (line) => line.purchase_order);
};
export const creditPurchaseLines = async (input: Ticked, ctx: ActionContext<'erp_purchase_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  return answerCredits(ctx, 'purchase', await proposeCredits(ctx, 'purchase', ticked), ticked, (line) => line.id);
};
/** Goods without an order whose receipt was reversed after they were billed. */
export const creditBoughtLines = async (input: Ticked, ctx: ActionContext<'erp_stock_movement_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  return answerCredits(ctx, 'purchase', await proposeCredits(ctx, 'purchase', [], undefined, ticked), ticked, (line) => line.id);
};

/** From a posted bill, for goods that are not here and, *price only*, for money and no goods. */
export const creditPurchaseBill = async (input: Ticked & { price_only?: boolean }, ctx: ActionContext<'erp_purchase_bill', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayEnterFor(ctx, ticked, 'erp_enter_money');
  return creditBill(ctx, 'purchase', ticked[0], input.price_only);
};
