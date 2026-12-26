import type { Side } from '../../objects/money.js';
import { rowsOf, type LineHook, type Row } from '../context.js';
import { baseQuantity } from '../quantities.js';
import { refuseUnitEntered } from '../units-entered.js';
import { priceInUnit, sumOf } from './amounts.js';
import type { LineOnBill } from './bills-as-saved.js';
import { billLinesLeft, creditAmounts, creditsOf } from './left-to-credit.js';
import { creditTaxesOn, writeTaxRows, type CreditTaxed } from './tax-rows.js';

/** Credits on both sides as they are saved: rule 57 of docs/stages/03/design.md, for the hook of a line (bills-as-saved.ts). What Post, Reverse and Credit do is in crediting.ts and credit-drafts.ts. */

/**
 * For the hook of a line, before its amounts: a line that names a `credited_line` has the goods, the category and the tax rate of that line, whatever is entered. *With quantity* it has the price
 * and the discount too, for the unit of this line, and *In Base Units*. *Price only* it has a quantity and a price of its own and no unit.
 */
export const creditedOnLine = async (ctx: LineHook, side: Side, { line, before, bill }: LineOnBill) => {
  if (!bill || ctx.event === 'beforeDelete' || !line.credited_line) return;
  const put = (values: object) => { Object.assign(line, values); Object.assign(ctx.input, values); };
  const credited = (await rowsOf(ctx, `${creditsOf(side).object}_line`).findOne({ where: { id: line.credited_line } })) as Row | null;
  const others = !before || (line.credited_line ?? null) !== (before.credited_line ?? null);
  if (!credited) return;
  put(Object.fromEntries(['order_line', 'movement_line', 'item', 'category', 'tax_rate'].map((field) => [field, credited[field] ?? null])));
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
 * For the hook of a line, last, on a credit in the place of `totalsOfBill`: the amounts and the tax of all lines of the credit, because what one of them leaves is for the next, the rows of the tax
 * and the totals. Post works all of it out again.
 *
 * ⚠ When several new lines come at once, the others may not be there to be read, as `totalsOfBill` says. Then only what this line makes is added to the rows and the totals.
 */
export const creditLineAmounts = async (ctx: LineHook, side: Side, { line, before, id, bill }: LineOnBill) => {
  if (bill?.kind !== 'credit') return;
  const { object, field } = creditsOf(side);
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
  const worked = creditAmounts(all, await billLinesLeft(ctx, side, (all as Row[]).map((one) => one.credited_line), id), currency);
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
  const { rows, totals } = await creditTaxesOn(ctx, summed, currency);
  await writeTaxRows(ctx, { object, field }, id, rows);
  if (Object.entries(totals).some(([name, value]) => Number(bill[name] ?? NaN) !== value)) await rowsOf(ctx, object).update({ id, ...totals });
};
