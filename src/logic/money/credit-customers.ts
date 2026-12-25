import type { ActionContext } from '@objectstack/spec/ui';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { answerCredits, proposeCredits, proposePriceOnly } from './credit-drafts.js';
import { rowsNaming } from './goods-days.js';

/** The button **Credit** for customers: rule 58 of docs/stages/03/design.md. Card 4 of stage 3 owns this file. */

/** From orders and from their lines, ticked or one by itself: for goods that came back after they were billed. */
export const creditSalesOrders = async (input: Ticked, ctx: ActionContext<'erp_sales_order', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  const lines = await rowsNaming(ctx, 'erp_sales_order_line', 'sales_order', ticked, ['sales_order']);
  return answerCredits(ctx, await proposeCredits(ctx, 'sales', lines.map(({ id }) => id)), ticked, (line) => line.sales_order);
};
export const creditSalesLines = async (input: Ticked, ctx: ActionContext<'erp_sales_order_line', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  return answerCredits(ctx, await proposeCredits(ctx, 'sales', ticked), ticked, (line) => line.id);
};

/** From a posted bill, for goods that came back and, *price only*, for a price that was too high. */
export const creditSalesBill = async (input: Ticked & { price_only?: boolean }, ctx: ActionContext<'erp_sales_bill', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  const bill = await ctx.api.object('erp_sales_bill').findOne({ where: { id: ticked[0] } });
  if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { status, kind } = bill;
  const document = bill.bill_number!;
  if (!['bill', 'settled_outside'].includes(kind!)) throw { code: 'NOTHING_TO_CREDIT', reason: 'no_bill', params: { documents: document } };
  if (status === 'draft') throw { code: 'NOT_POSTED', params: { document } };
  if (status !== 'posted') throw { code: 'ALREADY_REVERSED', params: { document } };
  const lines = await rowsNaming(ctx, 'erp_sales_bill_line', 'sales_bill', [bill.id], ['order_line']);
  const proposed = input.price_only ? await proposePriceOnly(ctx, 'sales', bill.id) : await proposeCredits(ctx, 'sales', lines.map((line) => line.order_line).filter(Boolean), bill.id);
  return answerCredits(ctx, proposed, [bill.id], () => bill.id, bill);
};
