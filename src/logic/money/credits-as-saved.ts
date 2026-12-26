import type { HookContext } from '@objectstack/spec/data';
import type { Side } from '../../objects/money.js';
import { isByPerson, rowsOf, type LineHook, type Row, type Saves } from '../context.js';
import { baseQuantity } from '../quantities.js';
import { refuseUnitEntered } from '../units-entered.js';
import { priceInUnit, refuseDecimals, sumOf } from './amounts.js';
import type { LineOnBill } from './bills-as-saved.js';
import { billLinesLeft, creditAmounts, creditsOf } from './left-to-credit.js';
import { creditTaxesOf, creditTaxesOn, writeTaxRows, type CreditTaxed } from './tax-rows.js';

/** Credits on both sides as they are saved: rule 57 of docs/stages/03/design.md, for the two hooks of a line. What Post, Reverse and Credit do is in crediting.ts and credit-drafts.ts. */

/**
 * For the first hook of a line (bills-as-saved.ts), before its amounts: a line that names a `credited_line` has the goods, the category and the tax rate of that line, whatever is entered. *With quantity* it has the price
 * and the discount too, for the unit of this line, and *In Base Units*. *Price only* it has a quantity and a price of its own and no unit.
 */
export const creditedOnLine = async (ctx: LineHook, side: Side, { line, before, bill }: LineOnBill) => {
  if (!bill || ctx.event === 'beforeDelete' || !line.credited_line) return;
  const put = (values: object) => { Object.assign(line, values); Object.assign(ctx.input, values); };
  const credited = (await rowsOf(ctx, `${creditsOf(side).object}_line`).findOne({ where: { id: line.credited_line } })) as Row | null;
  const others = !before || (line.credited_line ?? null) !== (before.credited_line ?? null);
  if (!credited) return;
  put(Object.fromEntries(['order_line', side === 'sales' ? 'sales_order' : 'purchase_order', 'movement_line', 'item', 'category', 'tax_rate'].map((field) => [field, credited[field] ?? null])));
  if (others && !String(line.description ?? '').trim()) put({ description: credited.description ?? null });
  if (line.price_only || !credited.item) {
    put({ unit: null, base_unit: null, base_units_per_unit: null, base_quantity: null });
    // The discount is for the price that was billed. The price that is entered here is what is given back.
    if (before && !before.price_only && line.price_only && Number(line.discount ?? 0) === Number(before.discount ?? 0)) put({ discount: 0 });
    return;
  }
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: credited.item } }))!;
  line.item = item.id;
  if (!line.unit || (others && ctx.input.unit === undefined)) line.unit = credited.unit;
  await refuseUnitEntered(ctx, line, item);
  const unit = line.unit === credited.unit ? { base_units_per_unit: credited.base_units_per_unit } : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
  const { refusal, base_units_per_unit, base_quantity } = baseQuantity(line, item, unit);
  if (refusal) throw refusal;
  put({
    unit: line.unit, base_unit: item.base_unit, base_units_per_unit, base_quantity,
    price: priceInUnit(Number(credited.price), Number(credited.base_units_per_unit), base_units_per_unit), discount: Number(credited.discount ?? 0),
  });
};

/**
 * On a supplier's credit an amount that is entered stays, to match the paper, until what it was entered for changes. The one that the line comes to by itself, which `own` answers, was not entered. It
 * asks that with `amount_typed` false.
 */
const amountOnPaper = async (ctx: LineHook, { line, before, currency }: { line: Row; before?: Row; currency: string }, own: () => Promise<number | null>) => {
  const differs = (name: string) => (line[name] || null) !== (before?.[name] || null);
  const entered = ctx.input.amount != null && (!before || differs('amount'));
  const stays = before?.amount_typed && line.amount != null && !['quantity', 'price', 'discount', 'price_only', 'credited_line'].some(differs);
  line.amount_typed = false;
  if (entered || stays) {
    line.amount_typed = (await own()) !== Number(line.amount);
    refuseDecimals(line.amount, currency);
    // Below zero it would leave more to credit than was billed (rule 57). A line that names nothing may take something off (rule 51).
    if (line.credited_line && Number(line.amount) < 0) throw { code: 'CREDITED_BELOW_ZERO', params: { line: String(line.line_number), amount: String(Number(line.amount)) } };
  }
  ctx.input.amount_typed = line.amount_typed;
};
/**
 * The second hook of a line, on a credit in the place of `totalsOfBill`: the amounts and the tax of all lines of the credit, because what one of them leaves is for the next, the rows of the tax
 * and the totals. Post works all of it out again. The first hook holds the credit by then, and has filled in the line.
 *
 * ⚠ When several new lines come at once, the others may not be there to be read, as `totalsOfBill` says. Then only what this line makes is added to the rows and the totals.
 */
const creditLineAmounts = async (ctx: LineHook, side: Side, paperSays?: typeof amountOnPaper) => {
  // An action writes the amounts of the lines that it changes by itself.
  if (ctx.referentialFieldClear || ctx.referentialCascadeDelete || (ctx.previous && !isByPerson(ctx))) return;
  const { object, field } = creditsOf(side);
  const id: string = { ...ctx.previous, ...ctx.input }[field];
  const bill = (await rowsOf(ctx, object).findOne({ where: { id } })) as Row | null;
  if (bill?.kind !== 'credit') return;
  const before = ctx.previous && (((await rowsOf(ctx, `${object}_line`).findOne({ where: { id: ctx.previous.id } })) as Row | null) ?? ctx.previous);
  const line: Row = { ...before, ...ctx.input };
  const currency: string = bill.currency;
  const deleted = ctx.event === 'beforeDelete';
  if (!deleted) ctx.input.rate_date = String(bill.bill_date).slice(0, 10);
  const Line = rowsOf(ctx, `${object}_line`);
  const there = (await Line.find({ where: { [field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 })) as (Row & CreditTaxed)[];
  const last = (bill.last_line_number || 0) - (ctx.previous ? 0 : 1); // the newest line but this one
  // The newest may have been deleted. Then nothing is missing where the lines that are there come to what the credit has.
  const seen = ctx.previous || !last || there.some(({ line_number }) => line_number === last) || sumOf(there.map(({ amount }) => amount), currency) === Number(bill.net ?? 0);
  const all: (Row & CreditTaxed)[] = [...(seen ? there.filter((other) => other.id !== before?.id) : []), ...(deleted ? [] : [line as Row & CreditTaxed])].sort((a, b) => a.line_number - b.line_number);
  const saved = all.map(({ amount, tax }): Record<string, unknown> => ({ amount, tax }));
  const work = async (some: Row[]) => creditAmounts(some, await billLinesLeft(ctx, side, some.map((one) => one.credited_line), id), currency);
  if (!deleted) await paperSays?.(ctx, { line, before, currency }, async () => (await work(all.map((one) => ({ ...one }))))[(all as Row[]).indexOf(line)].amount);
  const worked = await work(all);
  all.forEach((one, i) => Object.assign(one, worked[i]));
  const { ofLines } = await creditTaxesOn(ctx, all, currency);
  all.forEach((one, i) => { one.tax = ofLines[i]; });
  for (const [i, one] of all.entries())
    if (one === line) Object.assign(ctx.input, { amount: one.amount, tax: one.tax });
    else if (['amount', 'tax'].some((figure) => (saved[i][figure] == null ? null : Number(saved[i][figure])) !== (one[figure] ?? null))) await Line.update({ id: one.id, amount: one.amount, tax: one.tax });
  let summed: CreditTaxed[] = all;
  if (!seen) {
    const rows = (await rowsOf(ctx, `${object}_tax`).find({ where: { [field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[];
    const known = ({ tax_rate, amount, tax }: Omit<CreditTaxed, 'credited_line'>): CreditTaxed => ({ tax_rate, amount, tax, credited_line: 'known' });
    summed = [
      ...rows.map(({ tax_rate, taxed_amount, tax }) => known({ tax_rate, amount: taxed_amount, tax })),
      known({ amount: sumOf([bill.net, ...rows.map(({ taxed_amount }) => -taxed_amount)], currency), tax: null }),
      ...(before ? [known({ tax_rate: before.tax_rate, amount: -(before.amount ?? 0), tax: -(before.tax ?? 0) })] : []),
      ...summed.map(known),
    ];
  }
  if (bill.difference_accepted_by) await rowsOf(ctx, object).update({ id, difference_accepted_by: null, difference_accepted_at: null });
  const { rows, totals } = await creditTaxesOf(ctx, { object, field }, bill, summed);
  await writeTaxRows(ctx, { object, field }, id, rows);
  if (Object.entries(totals).some(([name, value]) => Number(bill[name] ?? NaN) !== value)) await rowsOf(ctx, object).update({ id, ...totals });
};
export const salesCreditLineSaved = (ctx: HookContext<'erp_sales_bill_line', Saves>) => creditLineAmounts(ctx, 'sales');
export const purchaseCreditLineSaved = (ctx: HookContext<'erp_purchase_bill_line', Saves>) => creditLineAmounts(ctx, 'purchase', amountOnPaper);
