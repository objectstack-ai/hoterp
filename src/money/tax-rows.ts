/**
 * The rows of *Tax by Rate* and the totals of a bill, for whoever changes several lines of it at once: Post, Bill and a change of the customer. The source text goes behind `AMOUNTS`.
 * ⛔ Never copy it by hand. A line that a person saves does the same for itself, in `billLineAmounts` (as-saved.ts).
 */
export interface TaxRows {
  /**
   * Rule 53 with the percentages that the rates have now, for all lines of the bill in line order. `typed` has the tax of a rate where a person typed it over (rule 69).
   * `ofLines` has the tax of every line, in the same order.
   *
   * A row whose tax was typed over says so in `typed`, and in `computed` what the lines come to.
   */
  taxesOn(
    lines: { amount: number | null; tax_rate?: string | null }[], currency: string, typed?: Map<string, number>,
  ): Promise<{ rows: TaxRow[]; ofLines: number[]; totals: { net: number; tax: number; total: number } }>;
  /**
   * The same for a credit: a line that names a `credited_line` comes with its tax, which it takes from there (rule 57), and only the others are worked out as on a bill. The tax of a rate is the sum
   * of its lines' tax, or what is in `typed`. That changes what is owed and not `ofLines`; `owed` has the tax of every line with it, shared over the lines of its rate (rule 72).
   */
  creditTaxesOn(
    lines: { amount: number | null; tax: number | null; tax_rate?: string | null; credited_line?: unknown }[], currency: string, typed?: Map<string, number>,
  ): Promise<{ rows: TaxRow[]; ofLines: number[]; owed: number[]; totals: { net: number; tax: number; total: number } }>;
  /**
   * What a person typed over on the draft `id`, for `typed` above: of a rate that is still on the same amount, for else it counts no more. `rows` are those that the lines come to. Nothing on a bill to
   * a customer, where no tax is typed over.
   */
  typedTaxes(document: { object: string; field: string }, id: string, rows: TaxRow[]): Promise<Map<string, number>>;
  /** Writes them. A row that is there stays, and one that says the same already is not written. */
  writeTaxRows(document: { object: string; field: string }, id: string, rows: TaxRow[]): Promise<void>;
}
interface TaxRow { tax_rate: string; percentage: number; taxed: number; tax: number; typed?: boolean; computed?: number }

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
  const percentages = await percentagesOf(lines);
  const { rows, ofLines } = taxOf(lines, percentages, currency, typed);
  if (typed?.size) {
    const computed = taxOf(lines, percentages, currency).rows;
    rows.forEach((row, i) => { if (typed.has(row.tax_rate)) Object.assign(row, { typed: true, computed: computed[i].tax }); });
  }
  return withTotals(lines, rows, ofLines, currency);
};
const creditTaxesOn = async (lines, currency, typed = new Map()) => {
  const percentages = await percentagesOf(lines);
  const ofOthers = taxOf(lines.map((line) => (line.credited_line ? { amount: 0 } : line)), percentages, currency).ofLines;
  const ofLines = lines.map((line, i) => (line.credited_line ? Number(line.tax ?? 0) : ofOthers[i]));
  const rows = [...new Set(lines.map(({ tax_rate }) => tax_rate).filter(Boolean))].map((tax_rate) => {
    const sum = (values) => sumOf(values.filter((_, i) => lines[i].tax_rate === tax_rate), currency);
    const row = { tax_rate, percentage: percentages.get(tax_rate), taxed: sum(lines.map(({ amount }) => amount)), tax: sum(ofLines) };
    return typed.has(tax_rate) ? { ...row, tax: typed.get(tax_rate), typed: true, computed: row.tax } : row;
  });
  const shared = typed.size ? taxOf(lines, percentages, currency, typed).ofLines : ofLines;
  const owed = ofLines.map((tax, i) => (typed.has(lines[i].tax_rate) ? shared[i] : tax));
  return { ...withTotals(lines, rows, ofLines, currency), owed };
};
const typedTaxes = async ({ object, field }, id, rows) => {
  if (object !== 'erp_purchase_bill') return new Map();
  const typed = await ctx.api.object(object + '_tax').find({ where: { [field]: id, tax_typed: true }, limit: 1000 });
  return new Map(typed.filter((row) => rows.some((one) => one.tax_rate === row.tax_rate && one.taxed === Number(row.taxed_amount))).map((row) => [row.tax_rate, Number(row.tax)]));
};
const writeTaxRows = async ({ object, field }, id, rows) => {
  const Tax = ctx.api.object(object + '_tax');
  const there = await Tax.find({ where: { [field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
  for (const row of there) if (!rows.some(({ tax_rate }) => tax_rate === row.tax_rate)) await Tax.delete({ where: { id: row.id } });
  for (const { tax_rate, percentage, taxed, tax, typed = false } of rows) {
    // Only the tax of a supplier can be typed over.
    const values = { percentage, taxed_amount: taxed, tax, ...(object === 'erp_purchase_bill' ? { tax_typed: typed } : {}) };
    const row = there.find((one) => one.tax_rate === tax_rate);
    if (!row) await Tax.insert({ [field]: id, tax_rate, ...values });
    else if (Object.entries(values).some(([name, value]) => Number(row[name] ?? 0) !== Number(value))) await Tax.update({ id: row.id, ...values });
  }
};
`;
