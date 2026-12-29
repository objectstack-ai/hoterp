import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import { pressedBy } from '../pressed.js';
import { inWords } from './amounts.js';
import { APPROVED_PURCHASE_BILL } from './approval-of-bills.js';
import { sayApproval } from './approval-of-drafts.js';
import { APPROVED_CUSTOMER_PAYMENT, APPROVED_SUPPLIER_PAYMENT } from './approval-of-payments.js';
import { keepAboveOrders, stateOf, type Approved, type Asked } from './approval.js';
import { isApproved, nothingApproved } from './approved.js';

/** **Approve** and **Take Approval Back** on a payment and on a supplier's bill: rule 95 of docs/stages/03/design.md. */
type OnDraft = ActionContext<'erp_customer_payment' | 'erp_supplier_payment' | 'erp_purchase_bill', unknown>;

/** What of the draft the approval is about. Whoever changes one of these after it was read is not overtaken. */
const seen = (document: Row, lines: Row[], { object }: Approved) => {
  const kept = object === 'erp_purchase_bill'
    ? { head: ['kind', 'supplier', 'currency', 'bill_date', 'net', 'tax', 'total'], line: ['id', 'order_line', 'movement_line', 'amount', 'tax_rate'] }
    : { head: ['kind', 'customer', 'supplier', 'currency', 'payment_date', 'amount'], line: ['id', 'receivable', 'payable', 'order', 'amount'] };
  const of = (row: Row, fields: string[]) => fields.map((field) => String(row[field] ?? ''));
  return JSON.stringify([of(document, [...kept.head, 'approved_by', 'approved_at', 'approved_amount', 'approved_left_over', 'approved_hold_at']), ...lines.map((line) => of(line, kept.line))]);
};

/** What *Approve* is given: the *last changed* of the draft on the page from which it is pressed. Every change of the draft or of one of its lines moves it. */
interface Read { updated_at?: string | null }

/** The draft, held, as it was read before that. Nobody changes it from here on. With `as` it is refused when the draft is no longer the one that was read. */
const onHeldDraft = async (ctx: OnDraft, of: Approved, work: (document: Row, asked: Asked, lines: Row[]) => Promise<void>, as?: Read) => {
  pressedBy(ctx, 'erp_manage_money');
  const id = ctx.recordId!;
  const read = async (within: Ctx) => {
    const document = (await rowsOf(within, of.object).findOne({ where: { id } })) as Row | null;
    if (!document) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (document.status !== 'draft') throw { code: 'ALREADY_POSTED', params: { document: document[of.number] } };
    return { document, ...(await of.read(within, document)) };
  };
  const first = await read(ctx);
  const changed = (code: string, reason?: string) => ({ code, ...(reason ? { reason } : {}), params: { document: first.document[of.number] } });
  const at = new Date(as?.updated_at ?? NaN).getTime();
  if (as && Number.isNaN(at)) throw changed('CHANGED_SINCE_READ', 'not_named');
  await ctx.api.transaction(async () => {
    // The hold itself moves *last changed*, so it is asked with the hold. A page has it in milliseconds, and the database may have it finer.
    const held = as ? { updated_at: { $gte: new Date(at).toISOString(), $lt: new Date(at + 1).toISOString() } } : {};
    const taken = await rowsOf(ctx, of.object).update({ status: 'draft' }, { multi: true, where: { id, status: 'draft', ...held } });
    const now = await read(ctx);
    if (as && taken !== 1) throw changed('CHANGED_SINCE_READ');
    if (seen(now.document, now.lines, of) !== seen(first.document, first.lines, of)) throw changed('DRAFT_JUST_CHANGED');
    await work(now.document, now.asked, now.lines);
  }, { require: true });
};

/** What the button says it has approved. A payment to a supplier may be above an order by more than when it was entered, so whoever approves it reads that here, if they see purchase prices. */
const answered = (ctx: OnDraft, of: Approved, document: Row, { amount, left_over, in_advance = [], held }: Asked) => {
  const text = (value: number) => `${inWords(value, document.currency)} ${document.currency}`;
  const orders = !callerMay(ctx, 'erp_see_costs') ? [] : in_advance.map(({ line, order, left, above }) => ({ line: line.line_number, order, amount: text(Number(line.amount ?? 0)), left: text(left), above: text(above) }));
  // A part that is not in the answer is not shown.
  return {
    document: document[of.number] as string, amount: text(amount), ...(left_over === undefined ? {} : { left_over: text(left_over) }), ...(orders.length ? { orders } : {}),
    ...(held ? { on_hold: held.name + ': ' + held.why } : {}),
  };
};

/** It is for the amount, for what is left over and for what each line is above its order as they are now, also when somebody has approved it for others before. */
const approve = async (input: Read, ctx: OnDraft, of: Approved) => {
  let answer: ReturnType<typeof answered>;
  await onHeldDraft(ctx, of, async (document, asked, lines) => {
    if (!asked.why?.length) throw { code: 'NO_APPROVAL_NEEDED', params: { document: document[of.number] } };
    const approved = {
      approved_by: ctx.user!.id, approved_at: new Date().toISOString(), approved_amount: asked.amount, ...(of.object === 'erp_purchase_bill' ? {} : { approved_left_over: asked.left_over ?? null }),
      ...(of.object === 'erp_supplier_payment' ? { approved_hold_at: asked.held ? new Date(asked.held.since).toISOString() : null } : {}),
    };
    const in_advance = (asked.in_advance ?? []).map((one) => ({ ...one, approved: one.above }));
    await keepAboveOrders(ctx, of, lines, new Map(in_advance.map(({ line, above }) => [line.id, above])));
    await rowsOf(ctx, of.object).update({ id: document.id, ...approved, approval: stateOf({ ...document, ...approved }, { ...asked, in_advance }) });
    answer = answered(ctx, of, document, asked);
  }, { updated_at: input?.updated_at });
  return answer!;
};
const takeBack = (ctx: OnDraft, of: Approved) => onHeldDraft(ctx, of, async (document, _asked, lines) => {
  if (!isApproved(document)) throw { code: 'NOT_APPROVED', params: { document: document[of.number] } };
  await rowsOf(ctx, of.object).update({ id: document.id, ...nothingApproved(of.object) });
  await keepAboveOrders(ctx, of, lines);
  await sayApproval(ctx, of, document.id);
});

export const approveCustomerPayment = (input: Read, ctx: ActionContext<'erp_customer_payment', unknown>) => approve(input, ctx as OnDraft, APPROVED_CUSTOMER_PAYMENT);
export const approveSupplierPayment = (input: Read, ctx: ActionContext<'erp_supplier_payment', unknown>) => approve(input, ctx as OnDraft, APPROVED_SUPPLIER_PAYMENT);
export const approvePurchaseBill = (input: Read, ctx: ActionContext<'erp_purchase_bill', unknown>) => approve(input, ctx as OnDraft, APPROVED_PURCHASE_BILL);
export const takeCustomerPaymentBack = (_input: object, ctx: ActionContext<'erp_customer_payment', unknown>) => takeBack(ctx as OnDraft, APPROVED_CUSTOMER_PAYMENT);
export const takeSupplierPaymentBack = (_input: object, ctx: ActionContext<'erp_supplier_payment', unknown>) => takeBack(ctx as OnDraft, APPROVED_SUPPLIER_PAYMENT);
export const takePurchaseBillBack = (_input: object, ctx: ActionContext<'erp_purchase_bill', unknown>) => takeBack(ctx as OnDraft, APPROVED_PURCHASE_BILL);
