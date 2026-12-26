import type { ActionContext } from '@objectstack/spec/ui';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { answerCredits, creditBill, proposeCredits } from './credit-drafts.js';
import { rowsNaming } from './goods-days.js';

/** The button **Credit** for customers: rule 58 of docs/stages/03/design.md. Card 4 of stage 3 owns this file. */

/** From orders and from their lines, ticked or one by itself: for goods that came back after they were billed. */
export const creditSalesOrders = async (input: Ticked, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_sales_order_line', 'sales_order', ticked, ['sales_order']);
  return answerCredits(ctx, 'sales', await proposeCredits(ctx, 'sales', lines.map(({ id }) => id)), ticked, (line) => line.sales_order);
};
export const creditSalesLines = async (input: Ticked, ctx: ActionContext<'erp_sales_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  return answerCredits(ctx, 'sales', await proposeCredits(ctx, 'sales', ticked), ticked, (line) => line.id);
};

/** From a posted bill, for goods that came back and, *price only*, for a price that was too high. */
export const creditSalesBill = async (input: Ticked & { price_only?: boolean }, ctx: ActionContext<'erp_sales_bill', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  return creditBill(ctx, 'sales', ticked[0], input.price_only);
};
