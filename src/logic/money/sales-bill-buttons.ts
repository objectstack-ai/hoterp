import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { mayPressOn, pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { byId } from '../records.js';
import { creditSteps } from './crediting.js';
import { changeDueDate, postBill, reverseBill, type CreditSteps } from './posting-bills.js';
import { SALES_CREDITS } from './sales-credits.js';

/** The buttons of what customers are billed and credited: rules 52 to 60 of docs/stages/03/design.md. Card 3 of stage 3 owns this file; what only a credit needs is card 4's. */
const credit = () => creditSteps('sales', SALES_CREDITS);
type OnBill = ActionContext<'erp_sales_bill', unknown>;

/** **Post**, for both sides; `credit` has what its credits need. On the bill itself and in its row of a list, and once for all ticked rows: each is posted by itself, so one that is refused holds up no other. None is begun after 15 seconds. */
export const postTicked = async (ctx: ActionContext<'erp_sales_bill' | 'erp_purchase_bill', unknown>, side: Side, ticked: string[], credit: () => CreditSteps) => {
  mayPressOn(ctx, ticked, 'erp_enter_money');
  if (ticked.length === 1) return postBill(ctx, side, ticked[0], credit());
  const object = `erp_${side}_bill` as const;
  const started = Date.now();
  const succeeded: string[] = [];
  const failed: { id: string; message: string }[] = [];
  const bills = [...(await byId(ctx, object, ticked, ['bill_number'])).values()].sort((a, b) => (a.bill_number! < b.bill_number! ? -1 : 1));
  for (const { id, bill_number } of bills) {
    if (Date.now() - started > 15000) {
      failed.push({ id, message: await ctx.text('not_reached') });
      continue;
    }
    try {
      await postBill(ctx, side, id, credit());
      succeeded.push(id);
    } catch (thrown) {
      // The platform makes the sentence of a refusal when a function ends with it, and at no other time.
      const refusal = thrown as { code?: string; message?: string } | undefined;
      const now = await ctx.api.object(object).findOne({ where: { id }, fields: ['id', 'status'] });
      const why = now && now.status !== 'draft' ? 'not_a_draft' : refusal?.code === 'MONEY_FOR_MANAGER' ? 'for_manager' : refusal?.code ? 'refused' : 'unexpected';
      if (why === 'unexpected') ctx.log.error('Post of ' + bill_number + ' failed: ' + (refusal?.message ?? refusal));
      failed.push({ id, message: await ctx.text(why) });
    }
  }
  return { succeeded, failed };
};
export const postSalesBill = (input: Ticked, ctx: OnBill) => postTicked(ctx, 'sales', tickedOf(input, ctx), credit);

export const reverseSalesBill = async (input: { bill_date?: string }, ctx: OnBill) => {
  pressedBy(ctx, 'erp_manage_money');
  return reverseBill(ctx, 'sales', { id: ctx.recordId!, number: ctx.record!.bill_number! }, input.bill_date, credit());
};

export const changeSalesBillDueDate = async (input: { due_date: string }, ctx: OnBill) => {
  pressedBy(ctx, 'erp_enter_money');
  return changeDueDate(ctx, 'sales', ctx.recordId!, String(input.due_date).slice(0, 10));
};
