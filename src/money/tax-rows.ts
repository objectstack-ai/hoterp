/**
 * The rows of *Tax by Rate* and the totals of a bill, for whoever changes several lines of it at once: Post, Bill and a change of the customer. The source text goes behind `AMOUNTS`.
 * ⛔ Never copy it by hand. A line that a person saves does the same for itself, in `billLineAmounts` (as-saved.ts).
 */
export interface TaxRows {
  /**
   * Rule 53 with the percentages that the rates have now, for all lines of the bill in line order. `typed` has the tax of a rate where a person typed it over (rule 69).
   * `ofLines` has the tax of every line, in the same order.
   */
  taxesOn(
    lines: { amount: number | null; tax_rate?: string | null }[], currency: string, typed?: Map<string, number>,
  ): Promise<{ rows: { tax_rate: string; percentage: number; taxed: number; tax: number }[]; ofLines: number[]; totals: { net: number; tax: number; total: number } }>;
  /**
   * The same for a credit: a line that names a `credited_line` comes with its tax, which it takes from there (rule 57), and only the others are worked out as on a bill. The tax of a rate is the sum
   * of its lines' tax, or what is in `typed`.
   */
  creditTaxesOn(
    lines: { amount: number | null; tax: number | null; tax_rate?: string | null; credited_line?: unknown }[], currency: string, typed?: Map<string, number>,
  ): Promise<{ rows: { tax_rate: string; percentage: number; taxed: number; tax: number }[]; ofLines: number[]; totals: { net: number; tax: number; total: number } }>;
  /** Writes them. A row that is there stays, and one that says the same already is not written. */
  writeTaxRows(document: { object: string; field: string }, id: string, rows: { tax_rate: string; percentage: number; taxed: number; tax: number }[]): Promise<void>;
}

export const TAX_ROWS = `
const percentagesOf = async (lines) => {
  const percentages = new Map();
  const ids = [...new Set(lines.map(({ tax_rate }) => tax_rate).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 100)
    for (const rate of await ctx.api.object('erp_tax_rate').find({ where: { id: { $in: ids.slice(i, i + 100) } }, limit: 100 })) percentages.set(rate.id, Number(rate.percentage));
  return percentages;
};
const withTotals = (lines, rows, ofLines, currency) => {
  const net = sumOf(lines.map(({ amount }) => amount), currency);
  const tax = sumOf(rows.map((row) => row.tax), currency);
  return { rows, ofLines, totals: { net, tax, total: sumOf([net, tax], currency) } };
};
const taxesOn = async (lines, currency, typed) => {
  const { rows, ofLines } = taxOf(lines, await percentagesOf(lines), currency, typed);
  return withTotals(lines, rows, ofLines, currency);
};
const creditTaxesOn = async (lines, currency, typed = new Map()) => {
  const percentages = await percentagesOf(lines);
  const ofOthers = taxOf(lines.map((line) => (line.credited_line ? { amount: 0 } : line)), percentages, currency).ofLines;
  const ofLines = lines.map((line, i) => (line.credited_line ? Number(line.tax ?? 0) : ofOthers[i]));
  const rows = [...new Set(lines.map(({ tax_rate }) => tax_rate).filter(Boolean))].map((tax_rate) => {
    const sum = (values) => sumOf(values.filter((_, i) => lines[i].tax_rate === tax_rate), currency);
    return { tax_rate, percentage: percentages.get(tax_rate), taxed: sum(lines.map(({ amount }) => amount)), tax: typed.get(tax_rate) ?? sum(ofLines) };
  });
  return withTotals(lines, rows, ofLines, currency);
};
const writeTaxRows = async ({ object, field }, id, rows) => {
  const Tax = ctx.api.object(object + '_tax');
  const there = await Tax.find({ where: { [field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
  for (const row of there) if (!rows.some(({ tax_rate }) => tax_rate === row.tax_rate)) await Tax.delete({ where: { id: row.id } });
  for (const { tax_rate, percentage, taxed, tax } of rows) {
    const values = { percentage, taxed_amount: taxed, tax };
    const row = there.find((one) => one.tax_rate === tax_rate);
    if (!row) await Tax.insert({ [field]: id, tax_rate, ...values });
    else if (Object.entries(values).some(([name, value]) => Number(row[name]) !== value)) await Tax.update({ id: row.id, ...values });
  }
};
`;
