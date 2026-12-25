import { rowsOf, type Ctx } from '../context.js';
import { byId } from '../records.js';
import { sumOf, taxOf, type Taxed } from './amounts.js';

/**
 * The rows of *Tax by Rate* and the totals of a bill, for whoever changes several lines of it at once: Post, Bill and a change of the customer. A line that a person saves does the same for itself,
 * in `billLineAmounts` (src/money/as-saved.ts).
 *
 * The same as the text `TAX_ROWS` of src/money/tax-rows.ts, which the hook of a bill still needs. test/shared-code.test.ts holds the two together.
 */

/** What a bill comes to. */
export interface Taxes {
  rows: ReturnType<typeof taxOf>['rows'];
  /** The tax of every line, in the order of the lines. */
  ofLines: number[];
  totals: { net: number; tax: number; total: number };
}

const percentagesOf = async (ctx: Ctx, lines: Taxed[]) =>
  new Map([...(await byId(ctx, 'erp_tax_rate', lines.map(({ tax_rate }) => tax_rate)))].map(([id, { percentage }]) => [id, Number(percentage)]));
const withTotals = (lines: Taxed[], rows: Taxes['rows'], ofLines: number[], currency: string): Taxes => {
  const net = sumOf(lines.map(({ amount }) => amount), currency);
  const tax = sumOf(rows.map((row) => row.tax), currency);
  return { rows, ofLines, totals: { net, tax, total: sumOf([net, tax], currency) } };
};

/** Rule 53 with the percentages that the rates have now, for all lines of the bill in line order. `typed` has the tax of a rate where a person typed it over (rule 69). */
export const taxesOn = async (ctx: Ctx, lines: Taxed[], currency: string, typed?: Map<string, number>): Promise<Taxes> => {
  const { rows, ofLines } = taxOf(lines, await percentagesOf(ctx, lines), currency, typed);
  return withTotals(lines, rows, ofLines, currency);
};

/** A line of a credit. One that names a `credited_line` comes with its tax, which it takes from there (rule 57). */
export interface CreditTaxed extends Taxed {
  tax?: number | null;
  credited_line?: unknown;
}
/** The same for a credit: only the tax of the lines that name nothing is worked out as on a bill. The tax of a rate is the sum of its lines' tax, or what is in `typed`. */
export const creditTaxesOn = async (ctx: Ctx, lines: CreditTaxed[], currency: string, typed = new Map<string, number>()): Promise<Taxes> => {
  const percentages = await percentagesOf(ctx, lines);
  const ofOthers = taxOf(lines.map((line) => (line.credited_line ? { amount: 0 } : line)), percentages, currency).ofLines;
  const ofLines = lines.map((line, i) => (line.credited_line ? Number(line.tax ?? 0) : ofOthers[i]));
  const rates = [...new Set(lines.map(({ tax_rate }) => tax_rate).filter((rate): rate is string => Boolean(rate)))];
  const rows = rates.map((tax_rate) => {
    const sum = (values: (number | null)[]) => sumOf(values.filter((_, i) => lines[i].tax_rate === tax_rate), currency);
    return { tax_rate, percentage: percentages.get(tax_rate)!, taxed: sum(lines.map(({ amount }) => amount)), tax: typed.get(tax_rate) ?? sum(ofLines) };
  });
  return withTotals(lines, rows, ofLines, currency);
};

/** Writes them. A row that is there stays, and one that says the same already is not written. */
export const writeTaxRows = async (ctx: Ctx, { object, field }: { object: string; field: string }, id: string, rows: Taxes['rows']) => {
  const Tax = rowsOf(ctx, `${object}_tax`);
  const there = await Tax.find({ where: { [field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
  for (const row of there) if (!rows.some(({ tax_rate }) => tax_rate === row.tax_rate)) await Tax.delete({ where: { id: row.id } });
  for (const { tax_rate, percentage, taxed, tax } of rows) {
    const values = { percentage, taxed_amount: taxed, tax };
    const row = there.find((one) => one.tax_rate === tax_rate);
    if (!row) await Tax.insert({ [field]: id, tax_rate, ...values });
    else if (Object.entries(values).some(([name, value]) => Number(row[name]) !== value)) await Tax.update({ id: row.id, ...values });
  }
};
