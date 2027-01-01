import type { HookContext } from '@objectstack/spec/data';
import { rowsOf, type LineHook, type Row, type Saves } from '../context.js';
import { CUSTOMER_PAYMENT, draftOnly, lineOfDraft, SUPPLIER_PAYMENT } from '../drafts.js';
import { isEmpty } from '../orders/parties.js';
import { approvalOfOrders, approvalOfOther } from './approved.js';
import { moneyAndParty } from './party.js';
import { paymentLineSaved, paymentSaved } from './paying.js';

/** Rule 8 for payments, and what is written into a draft as it is saved. What only card 5 needs is in paying.ts. */
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;
const partyOf = ({ object }: Payment) => (object === 'erp_customer_payment' ? 'customer' : 'supplier');

/** The currency as on a bill, and that of the money account, where it is another one. Only then is the amount entered in it too (rule 63). */
const saved = async (ctx: LineHook, payment: Payment) => {
  const { before } = await draftOnly(ctx, payment);
  const next = (await moneyAndParty(ctx, before, partyOf(payment), payment.object))?.next;
  // A reversal has what its original has: the account may have another currency by now.
  if (next && next.status !== 'reversal') {
    const account = isEmpty(next.money_account) ? null : await ctx.api.object('erp_money_account').findOne({ where: { id: next.money_account } });
    const account_currency = account && account.currency !== next.currency ? account.currency : null;
    // An amount that stays as it was is one in the currency that the account had. A form may send it along unchanged.
    const other = before?.account_currency && before.account_currency !== account_currency && Number(next.account_amount) === Number(before.account_amount);
    if (!account_currency || other) next.account_amount = ctx.input.account_amount = null;
    ctx.input.account_currency = account_currency;
  }
  await paymentSaved(ctx, payment, { before, next });
  approvalOfOther(ctx, payment.object, before, next as Row | undefined);
};
/** Whose the line is, by which its lookups offer what is open and what was ordered. */
const lineSaved = async (ctx: LineHook, payment: Payment) => {
  const taken = await lineOfDraft(ctx, payment);
  if (!taken) return;
  if (ctx.event === 'beforeInsert') {
    const paid = await rowsOf(ctx, payment.object).findOne({ where: { id: taken.id } });
    if (paid) ctx.input[partyOf(payment)] = taken.line[partyOf(payment)] = paid[partyOf(payment)];
  }
  await paymentLineSaved(ctx, payment, taken);
  await approvalOfOrders(ctx, payment.object, taken);
};

export const customerPaymentSaved = (ctx: HookContext<'erp_customer_payment', Saves>) => saved(ctx, CUSTOMER_PAYMENT);
export const supplierPaymentSaved = (ctx: HookContext<'erp_supplier_payment', Saves>) => saved(ctx, SUPPLIER_PAYMENT);
export const customerPaymentLineSaved = (ctx: HookContext<'erp_customer_payment_line', Saves>) => lineSaved(ctx, CUSTOMER_PAYMENT);
export const supplierPaymentLineSaved = (ctx: HookContext<'erp_supplier_payment_line', Saves>) => lineSaved(ctx, SUPPLIER_PAYMENT);
