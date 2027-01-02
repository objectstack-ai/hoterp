import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { byId } from '../records.js';
import { baseQuantity } from '../quantities.js';
import { amountOnBill, priceInUnit } from '../money/amounts.js';
import { APPROVED_PURCHASE_BILL } from '../money/approval-of-bills.js';
import { sayApproval } from '../money/approval-of-drafts.js';
import { insertBill } from '../money/billing.js';
import { creditSteps } from '../money/crediting.js';
import { billLinesLeft, creditAmounts } from '../money/left-to-credit.js';
import { COPIED, COPIED_ON_LINE, otherUnit, POSTED, reverseBill, type CreditSteps, type ReversedBill } from '../money/posting-bills.js';
import { SALES_CREDITS } from '../money/sales-credits.js';
import { SUPPLIER_CREDITS } from '../money/supplier-credits.js';
import { creditTaxesOf, taxesOn, typedTaxes, writeTaxRows } from '../money/tax-rows.js';
import { mayEnterFor } from '../money/sees-costs.js';
import { lastConfirmed } from '../money/to-bill.js';
import { refuseUnseen } from '../pressed.js';
import { answerDraft, correct, insertDraft, taken } from './correcting.js';

/** What a person enters on a bill or credit, beside what its reversal takes over too. */
export const BILL_FIELDS = { sales: [...COPIED, 'customer', ...POSTED.sales.kept, 'opening_amount'], purchase: [...COPIED, 'supplier', ...POSTED.purchase.kept, 'opening_amount', 'total_on_paper', 'another_paper'] };
export const BILL_LINE_FIELDS = { sales: [...COPIED_ON_LINE, 'sales_order'], purchase: [...COPIED_ON_LINE, 'purchase_order', ...POSTED.purchase.kept_on_line, 'amount'] };

/** Rule 409. A bill to a customer keeps its due date only with its date, and gets one by its terms otherwise. That of a supplier is what the paper says, also with a later date, but not one before it. */
const dueOf = (side: Side, { kind, due_date, bill_date }: Row, date: string) => {
  if (!due_date || (kind === 'bill' && side === 'sales' && date !== dayText(bill_date))) return {};
  return { due_date: kind === 'bill' && dayText(due_date) < date ? date : dayText(due_date) };
};

/**
 * What the lines of the draft say: what a person entered, and for a line of an order what nobody can change on it anew, as *Bill* takes it today (rule 51). A price that was wrong is put right on the order
 * first. The paper of a supplier says its own prices (rule 69), and what was settled outside its own amounts (rule 60).
 */
const linesOf = async (ctx: Ctx, side: Side, { original, lines, goods }: ReversedBill): Promise<Row[]> => {
  const items = await byId(ctx, 'erp_item', lines.map(({ item }) => item), ['code', 'base_unit', 'decimals']);
  const outside = original.kind === 'settled_outside';
  return lines.map((line) => {
    let copy: Row = taken(line, BILL_LINE_FIELDS[side]) as Row;
    const ofOrder = original.kind !== 'credit' && line.order_line && goods.order_line.get(line.order_line);
    if (!ofOrder) return copy;
    const ordered = lastConfirmed(ofOrder);
    // A unit of the order line holds what it holds there, though the order was confirmed with another number since (rule 51): Post asks for that one, and refuses what it cannot count.
    if (otherUnit(line, ordered.unit, ordered.holds)) {
      const { base_units_per_unit, base_quantity } = baseQuantity(line as Row & { line_number: number; quantity: number }, items.get(line.item)!, { base_units_per_unit: ordered.holds });
      copy = { ...copy, base_units_per_unit: base_units_per_unit ?? ordered.holds, base_quantity: base_quantity ?? line.base_quantity };
    }
    // Of an order from before orders had tax, no rate was agreed.
    const agreed = goods.orderOfLine(line)!.total_with_tax != null;
    if (outside) return { ...copy, ...(agreed ? { tax_rate: ordered.tax_rate ?? null } : {}) };
    if (side === 'purchase') return copy;
    return {
      ...copy, item: ordered.item, description: ordered.description ?? null, discount: Number(ordered.discount ?? 0), tax_rate: ordered.tax_rate ?? null,
      price: ordered.price == null || ordered.holds == null ? null : priceInUnit(Number(ordered.price), ordered.holds, Number(copy.base_units_per_unit)),
    };
  });
};

/** Lines whose amounts are worked out by now. */
type Priced = (Row & Parameters<typeof creditTaxesOf>[3][number])[];

/** Writes the amounts of the lines, the tax by rate and the totals, as the hooks do for a person. A tax that was typed over stays, where it is on the same amount. */
const workOut = async (ctx: Ctx, side: Side, { original }: ReversedBill, draft: Row, lines: Row[]) => {
  const of = POSTED[side];
  const { currency } = draft;
  const isCredit = original.kind === 'credit';
  if (side === 'purchase') {
    const typed = await rowsOf(ctx, `${of.object}_tax`).find({ where: { [of.field]: original.id, tax_typed: true }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
    for (const row of typed as Row[]) await rowsOf(ctx, `${of.object}_tax`).insert({ ...taken(row, ['tax_rate', 'percentage', 'taxed_amount', 'tax', 'tax_typed']), [of.field]: draft.id });
  }
  if (isCredit) {
    const amounts = creditAmounts(lines, await billLinesLeft(ctx, side, lines.map(({ credited_line }) => credited_line), draft.id), currency);
    lines.forEach((line, i) => Object.assign(line, amounts[i]));
    const taxes = await creditTaxesOf(ctx, of, draft, lines as Priced);
    lines.forEach((line, i) => { line.tax = taxes.ofLines[i]; });
    return taxes;
  }
  for (const line of lines) if (!line.amount_typed) line.amount = amountOnBill(line as unknown as Parameters<typeof amountOnBill>[0], currency);
  const taxes = await taxesOn(ctx, lines as Priced, currency);
  const typed = await typedTaxes(ctx, of, draft.id, taxes.rows);
  return typed.size ? taxesOn(ctx, lines as Priced, currency, typed) : taxes;
};

const correctBill = (ctx: ActionContext<'erp_sales_bill' | 'erp_purchase_bill', unknown>, side: Side, wanted: string | undefined, credit: CreditSteps) => {
  const of = POSTED[side];
  return correct(ctx, { object: of.object, dated: 'bill_date', capabilities: ['erp_manage_money', 'erp_enter_money'], wanted }, (bill_date) =>
    reverseBill(ctx, side, { id: ctx.recordId!, number: ctx.record!.bill_number! }, bill_date, credit, async (done) => {
      const { original, lines: before, date, undone } = done;
      const lines = await linesOf(ctx, side, done);
      const header = { ...taken(original, BILL_FIELDS[side]), bill_date: date, ...dueOf(side, original, date), currency: original.currency as string };
      let totals = {};
      const draft = await insertDraft(ctx, {
        object: of.object, field: of.field, original, header,
        insert: async (values) => {
          const made = await insertBill(ctx, of.object, values as typeof header);
          // What a person emptied, and the tick for another paper, which the hook of a new bill does not take over.
          const emptied = Object.fromEntries(['payment_terms', 'billing_address', 'another_paper'].filter((field) => field in header && (made[field] || null) !== (header[field as 'bill_date'] || null)).map((field) => [field, header[field as 'bill_date']]));
          if (Object.keys(emptied).length) await rowsOf(ctx, of.object).update({ id: made.id, ...emptied });
          if (original.kind !== 'opening') {
            const taxes = await workOut(ctx, side, done, made, lines);
            await writeTaxRows(ctx, of, made.id, taxes.rows);
            totals = taxes.totals;
          }
          return made;
        },
        // `amount_typed` of a supplier's line says to the hook of the approval that a person entered it.
        lines: (made) => lines.map((line) => ({ ...line, rate_date: made.rate_date, ...(side === 'purchase' ? { amount_typed: line.amount_typed || null } : {}) })),
      });
      if (Object.keys(totals).length) await rowsOf(ctx, of.object).update({ id: draft.id, ...totals });
      // The hook said it when the draft had no lines yet, and leaves the lines of a button to the button.
      if (side === 'purchase') await sayApproval(ctx, APPROVED_PURCHASE_BILL, draft.id);
      const differs = (field: string, i: number) => String(lines[i][field] ?? '') !== String(before[i][field] ?? '') && (field === 'tax_rate' || Number(lines[i][field] ?? NaN) !== Number(before[i][field] ?? NaN));
      const other_prices = before.filter((_, i) => ['price', 'discount', 'tax_rate'].some((field) => differs(field, i))).map(({ line_number }) => line_number).join(', ');
      // Rule 408: quantity or amount changes with what the unit holds, so both numbers are named.
      const other_units = before.flatMap((line, i) => (differs('base_units_per_unit', i) ? [`${line.line_number} (${Number(line.base_units_per_unit)} → ${Number(lines[i].base_units_per_unit)})`] : [])).join(', ');
      return answerDraft(of.object, draft, 'bill_number', done, {
        other_prices: other_prices || undefined, other_units: other_units || undefined, to_match: undone.matches.join(', ') || undefined, written_off: undone.written_off ? original.bill_number : undefined,
      });
    }));
};

/** The buttons **Correct** of what customers and suppliers are billed and credited. */
export const correctSalesBill = (input: { date?: string }, ctx: ActionContext<'erp_sales_bill', unknown>) => correctBill(ctx, 'sales', input.date, creditSteps('sales', SALES_CREDITS));
/** Its draft is entered by whoever presses, who sees what goods cost: *Who may do what* of docs/stages/03/design.md. */
export const correctPurchaseBill = async (input: { date?: string }, ctx: ActionContext<'erp_purchase_bill', unknown>) => {
  refuseUnseen(ctx);
  mayEnterFor(ctx, [ctx.recordId!], 'erp_enter_money');
  return correctBill(ctx, 'purchase', input.date, creditSteps('purchase', SUPPLIER_CREDITS));
};
