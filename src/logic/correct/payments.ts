import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { sayApproval } from '../money/approval-of-drafts.js';
import { APPROVED_CUSTOMER_PAYMENT, APPROVED_SUPPLIER_PAYMENT } from '../money/approval-of-payments.js';
import { reversePayment, SIDES } from '../money/payments.js';
import { answerDraft, correct, insertDraft, taken } from './correcting.js';

/** What a person enters on a payment and on its line. Post matches again what the lines name, and what they write off (rules 63 and 64). */
export const PAYMENT_FIELDS = ['kind', 'money_account', 'method', 'reference', 'currency', 'amount', 'account_amount', 'note'] as const;
export const PAYMENT_LINE_FIELDS = ['line_number', 'order', 'amount', 'written_off', 'write_off_reason'] as const;

const correctPayment = (ctx: ActionContext<'erp_customer_payment' | 'erp_supplier_payment', unknown>, side: Side, wanted?: string) => {
  const of = SIDES[side];
  return correct(ctx, { object: of.payment, dated: 'payment_date', capabilities: ['erp_manage_money', 'erp_enter_money'], wanted }, (payment_date) =>
    reversePayment(ctx, side, { id: ctx.recordId!, number: ctx.record!.payment_number! }, payment_date, async (done) => {
      const { original, lines, date, undone } = done;
      const draft = await insertDraft(ctx, {
        object: of.payment, field: of.field, original, header: { ...taken(original, [...PAYMENT_FIELDS, of.party]), payment_date: date },
        lines: () => lines.map((line) => taken(line, [...PAYMENT_LINE_FIELDS, of.open_item, of.party])),
      });
      // The hook said it when the draft had no lines yet, and leaves the lines of a button to the button.
      await sayApproval(ctx, side === 'sales' ? APPROVED_CUSTOMER_PAYMENT : APPROVED_SUPPLIER_PAYMENT, draft.id);
      return answerDraft(of.payment, draft, 'payment_number', done, { to_match: undone.matches.join(', ') || undefined, written_off: undone.written_off ? original.payment_number : undefined });
    }));
};

/** The buttons **Correct** of what customers paid and what suppliers were paid. */
export const correctCustomerPayment = (input: { date?: string }, ctx: ActionContext<'erp_customer_payment', unknown>) => correctPayment(ctx, 'sales', input.date);
export const correctSupplierPayment = (input: { date?: string }, ctx: ActionContext<'erp_supplier_payment', unknown>) => correctPayment(ctx, 'purchase', input.date);
