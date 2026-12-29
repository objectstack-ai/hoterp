import { rowsOf, type Ctx, type Row } from '../context.js';
import { organizationOf } from '../exchange-rates.js';
import type { Finding } from '../refusals.js';
import { inWords } from './amounts.js';
import { isApproved } from './approved.js';
import { companyCurrency, inCompanyCurrency, ratesOn } from './currency.js';
import { isUnder, paymentsHeld, type Held } from './supplier-hold.js';

/**
 * When a payment and a supplier's bill wait for the accounts manager: rule 95 of docs/stages/03/design.md. Post, *Approve* and the hooks of the drafts all ask here, so that a draft says what Post will
 * say, as long as neither Settings nor the orders change. What a payment asks for is in approval-of-payments.ts, and what a bill asks for in approval-of-bills.ts.
 */

/** What a draft comes to for the approval: `amount` in its own currency, and of a payment that takes money out what its lines leave over. */
export interface Asked {
  /** Why it needs an approval, as reasons of `APPROVAL_NEEDED`. Undefined while the amount in Settings is empty and payments to the supplier are not on hold: then nobody asks. */
  why?: Finding[];
  amount: number;
  left_over?: number;
  /** The hold on payments to the supplier, of a payment that is paid to them (rule 95a). */
  held?: Held;
  /** The amount in Settings is empty, so only the hold asks. The page and *Approve* still say what is left over and what is above an order, and nobody is asked about them (rule 95a). */
  only_held?: boolean;
  /** The lines of a payment to a supplier that name an order: what is left to pay in advance on it, by how much the line is above that, and by how much it was when somebody approved it. */
  in_advance?: { line: Row; order: string; left: number; above: number; approved: number }[];
}
const LIMITS = { payments: 'approve_payments_above', bills: 'approve_bills_above' } as const;
/** The amount in Settings, in the currency of the company, or null while it is empty. */
export const limitOf = async (ctx: Ctx, kind: keyof typeof LIMITS): Promise<number | null> => {
  const own = organizationOf(ctx) ?? null;
  const all = (await rowsOf(ctx, 'erp_settings').find({ where: { key: 'settings' }, limit: 1000 })) as Row[];
  const of = (organization: string | null) => all.find(({ organization_id }) => (organization_id ?? null) === organization);
  const limit = (of(own) ?? of(null))?.[LIMITS[kind]];
  return limit == null ? null : Number(limit);
};

/** Whether nobody asks for an approval of it: neither an amount in Settings nor a hold on payments to its supplier (rule 95a). `paid` is a kind of payments to suppliers alone. */
export const nobodyAsks = async (ctx: Ctx, { asks }: Pick<Approved, 'asks'>, { kind, supplier }: Row) => (await limitOf(ctx, asks)) === null && !(kind === 'paid' && (await paymentsHeld(ctx, [supplier])).size);

/** Whether an amount is above the one in Settings, as reasons. Zero means that everything needs an approval, also what is less than the smallest coin of the company. */
export const above = async (ctx: Ctx, limit: number, { amount, currency, date }: { amount: number; currency: string; date: string }, reason: 'payment_above' | 'bill_above'): Promise<Finding[]> => {
  const company = await companyCurrency(ctx);
  const rate = (await ratesOn(ctx, company, [currency], date)).get(currency);
  if (rate == null) return [{ reason: 'no_rate', params: { currency, date } }];
  const comes_to = inCompanyCurrency(amount, currency, rate, company);
  if (comes_to <= limit && !(limit === 0 && amount > 0)) return [];
  if (limit === 0 && reason === 'payment_above') return [{ reason: 'every_payment' }];
  return [{ reason, params: { amount: inWords(comes_to, company), limit: inWords(limit, company), currency: company } }];
};

/** Why Post refuses it, and nothing when it may go. An approval holds for the amount it was given for, for what was left over then and for what each line was above its order then, whatever else asks for one. */
export const missing = (document: Row, { why = [], amount, left_over = 0, in_advance = [], held, only_held }: Asked): Finding[] => {
  if (!why.length || !isApproved(document)) return why;
  const { currency } = document;
  const found: Finding[] = [];
  const text = (value: unknown) => inWords(Number(value ?? 0), currency);
  if (held && !isUnder(held, document.approved_hold_at)) found.push({ reason: 'older_than_hold', params: { supplier: held.name, why: held.why } });
  if (amount > Number(document.approved_amount)) found.push({ reason: 'approved_for_less', params: { amount: text(amount), approved: text(document.approved_amount), currency } });
  if (only_held) return found;
  if (left_over > Number(document.approved_left_over ?? 0)) found.push({ reason: 'more_left_over', params: { left_over: text(left_over), approved: text(document.approved_left_over), currency } });
  // Each by itself: what one order has to spare covers no other.
  for (const { line, order, left, above, approved } of in_advance)
    if (above > approved) found.push({ reason: 'more_in_advance', params: { line: String(line.line_number), order, left: text(left), above: text(above), approved: text(approved), currency } });
  return found;
};
/** What the document says of it, and nothing while nobody asks. An approval that is not needed any more stays, and holds again when one is. */
export const stateOf = (document: Row, asked: Asked) => (!asked.why ? null : !asked.why.length ? 'not_needed' : missing(document, asked).length ? 'needed' : 'given');

/** The document of one of the three kinds and its lines, with what it asks for. */
export interface Approved {
  object: 'erp_customer_payment' | 'erp_supplier_payment' | 'erp_purchase_bill';
  field: string;
  number: string;
  /** The amount in Settings that asks. */
  asks: keyof typeof LIMITS;
  read(ctx: Ctx, document: Row): Promise<{ lines: Row[]; asked: Asked }>;
}
export const linesOf = async (ctx: Ctx, object: Approved['object'], id: string) =>
  (await rowsOf(ctx, `${object}_line`).find({ where: { [object.slice(4)]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 })) as Row[];
/** Writes on each line of a payment to a supplier by how much it is above its order as it is approved, and takes that off the others. Without any the approval is gone. */
export const keepAboveOrders = async (ctx: Ctx, { object }: Approved, lines: Row[], above: Map<string, number> = new Map()) => {
  if (object !== 'erp_supplier_payment') return;
  for (const { id, approved_above_order = null } of lines) {
    const now = above.get(id) ?? null;
    if (now !== (approved_above_order === null ? null : Number(approved_above_order))) await rowsOf(ctx, `${object}_line`).update({ id, approved_above_order: now });
  }
};
