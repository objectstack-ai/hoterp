import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { changeDueDate, reverseBill } from './posting-bills.js';
import { postTicked } from './sales-bill-buttons.js';

/** The buttons of what suppliers bill and credit: rules 54, 59, 69 and 72 of docs/stages/03/design.md. Card 6 of stage 3 owns this file. *Accept Difference* is in accept-difference.ts. */
type OnBill = ActionContext<'erp_purchase_bill', unknown>;

export const postPurchaseBill = (input: Ticked, ctx: OnBill) => postTicked(ctx, 'purchase', tickedOf(input, ctx));

export const reversePurchaseBill = async (input: { bill_date?: string }, ctx: OnBill) => {
  pressedBy(ctx, 'erp_manage_money');
  return reverseBill(ctx, 'purchase', { id: ctx.recordId!, number: ctx.record!.bill_number! }, input.bill_date);
};

export const changePurchaseBillDueDate = async (input: { due_date: string }, ctx: OnBill) => {
  pressedBy(ctx, 'erp_enter_money');
  return changeDueDate(ctx, 'purchase', ctx.recordId!, String(input.due_date).slice(0, 10));
};
