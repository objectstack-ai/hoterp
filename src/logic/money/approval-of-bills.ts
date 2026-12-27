import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import { PURCHASE_BILL } from '../drafts.js';
import { sumOf } from './amounts.js';
import { above, limitOf, linesOf, type Approved, type Asked } from './approval.js';
import { taxesOn, typedTaxes } from './tax-rows.js';

/** What a supplier's bill needs an approval for: rule 95 of docs/stages/03/design.md. */
/** For a supplier's bill with its lines. `amounts` and `taxes` are what each line comes to, in the order of the lines. */
export const askedOfBill = async (ctx: Ctx, bill: Row, lines: Row[], amounts: (number | null)[], taxes: number[]): Promise<Asked> => {
  const limit = await limitOf(ctx, 'bills');
  const { currency } = bill;
  const withoutGoods = lines.flatMap((line, i) => (line.order_line || line.movement_line ? [] : [amounts[i], taxes[i]]));
  const asked = { amount: bill.kind === 'bill' ? sumOf(withoutGoods, currency) : 0, left_over: 0 };
  if (limit === null) return asked;
  // Without a rate for its day a bill is neither saved nor posted, whoever approves it (rule 55).
  const why = asked.amount > 0 ? await above(ctx, limit, { amount: asked.amount, currency, date: dayText(bill.rate_date ?? bill.bill_date) }, 'bill_above') : [];
  return { ...asked, why: why.filter(({ reason }) => reason !== 'no_rate') };
};

export const APPROVED_PURCHASE_BILL: Approved = {
  object: 'erp_purchase_bill', field: 'purchase_bill', number: 'bill_number', asks: 'bills',
  async read(ctx, document) {
    const lines = await linesOf(ctx, 'erp_purchase_bill', document.id);
    // The amounts are those of the last save. A credit has none that would count.
    const taxed = document.kind === 'bill' ? lines.map(({ amount, tax_rate }) => ({ amount: amount == null ? null : Number(amount), tax_rate })) : [];
    const taxes = await taxesOn(ctx, taxed, document.currency);
    const typed = await typedTaxes(ctx, PURCHASE_BILL, document.id, taxes.rows);
    const { ofLines } = typed.size ? await taxesOn(ctx, taxed, document.currency, typed) : taxes;
    return { lines, asked: await askedOfBill(ctx, document, taxed.length ? lines : [], taxed.map(({ amount }) => amount), ofLines) };
  },
};
