import { rowsOf, type Ctx } from '../context.js';
import { byId } from '../records.js';
import { sumOf, taxOf, type Taxed } from './amounts.js';

/**
 * The rows of *Tax by Rate* and the totals of a bill, for whoever changes several lines of it at once: Post, Bill and a change of the customer. A line that a person saves does the same for itself,
 * in `billLineAmounts` (src/money/as-saved.ts).
 *
 * The same as the text `TAX_ROWS` of src/money/tax-rows.ts, which the hook of a bill still needs. test/shared-code.test.ts holds the two together.
 */

/** The tax of one rate. Where it was typed over, `computed` is what the lines come to. */
export type TaxRow = ReturnType<typeof taxOf>['rows'][number] & { computed?: number };
/** What a bill comes to. */
export interface Taxes {
  rows: TaxRow[];
  /** The tax of every line, in the order of the lines. */
  ofLines: number[];
  totals: { net: number; tax: number; total: number };
}

/** Rule 53 with the percentages that the rates have now, for all lines of the bill in line order. `typed` has the tax of a rate where a person typed it over (rule 69). */
export const taxesOn = async (ctx: Ctx, lines: Taxed[], currency: string, typed?: Map<string, number>): Promise<Taxes> => {
  const rates = await byId(ctx, 'erp_tax_rate', lines.map(({ tax_rate }) => tax_rate));
  const percentages = new Map([...rates].map(([id, { percentage }]) => [id, Number(percentage)]));
  const { rows, ofLines } = taxOf(lines, percentages, currency, typed);
  if (typed?.size) {
    const computed = taxOf(lines, percentages, currency).rows;
    rows.forEach((row: TaxRow, i) => { if (typed.has(row.tax_rate)) row.computed = computed[i].tax; });
  }
  const net = sumOf(lines.map(({ amount }) => amount), currency);
  const tax = sumOf(rows.map((row) => row.tax), currency);
  return { rows, ofLines, totals: { net, tax, total: sumOf([net, tax], currency) } };
};

/**
 * What a person typed over on the draft `id`, for `typed` above: of a rate that is still on the same amount, for else it counts no more. `rows` are those that the lines come to. Nothing on a bill to a
 * customer, where no tax is typed over.
 */
export const typedTaxes = async (ctx: Ctx, { object, field }: { object: string; field: string }, id: string, rows: TaxRow[]) => {
  if (object !== 'erp_purchase_bill') return new Map<string, number>();
  const typed = await rowsOf(ctx, `${object}_tax`).find({ where: { [field]: id, tax_typed: true }, limit: 1000 });
  return new Map(typed.filter((row) => rows.some((one) => one.tax_rate === row.tax_rate && one.taxed === Number(row.taxed_amount))).map((row) => [row.tax_rate as string, Number(row.tax)]));
};

/** Writes them. A row that is there stays, and one that says the same already is not written. */
export const writeTaxRows = async (ctx: Ctx, { object, field }: { object: string; field: string }, id: string, rows: Taxes['rows']) => {
  const Tax = rowsOf(ctx, `${object}_tax`);
  const there = await Tax.find({ where: { [field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
  for (const row of there) if (!rows.some(({ tax_rate }) => tax_rate === row.tax_rate)) await Tax.delete({ where: { id: row.id } });
  for (const { tax_rate, percentage, taxed, tax, computed } of rows) {
    // Only the tax of a supplier can be typed over.
    const values = { percentage, taxed_amount: taxed, tax, ...(object === 'erp_purchase_bill' ? { tax_typed: computed !== undefined } : {}) };
    const row = there.find((one) => one.tax_rate === tax_rate);
    if (!row) await Tax.insert({ [field]: id, tax_rate, ...values });
    else if (Object.entries(values).some(([name, value]) => Number(row[name] ?? 0) !== Number(value))) await Tax.update({ id: row.id, ...values });
  }
};
