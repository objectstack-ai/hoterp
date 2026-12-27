import type { AppRecord } from '@objectstack/spec/data';
import { divided, fromCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';
import { priceInUnit, sumOf, taxOf, type Taxed } from './amounts.js';
import { billedLines } from './billed-lines.js';

/**
 * What an approval of credit is for, and what a Confirm is held against: rule 85 of docs/stages/03/design.md. It is the total with tax that Confirm gives the order, but goods that are billed count at
 * the price and the percentage of their bill wherever *Bill* would give a lower one today. So a line that was made cheaper after its bill makes no room for new goods.
 */

/** A line of the order as Confirm leaves it. */
export type LineAsConfirmed = Pick<AppRecord<'erp_sales_order_line'>, 'id' | 'quantity' | 'base_quantity' | 'base_units_per_unit' | 'price' | 'discount' | 'amount' | 'tax_rate' | 'billed_quantity'>;

/** Of an amount in fourteen decimals: five of the quantity, five of the price, four of the discount. A part of a line that is billed or credited in part is a fraction of that. */
type Exact = { count: bigint; of: bigint };
const plus = (a: Exact, b: Exact): Exact => (a.of === b.of ? { count: a.count + b.count, of: a.of } : { count: a.count * b.of + b.count * a.of, of: a.of * b.of });
const big = (value: number | null | undefined) => BigInt(whole(value ?? 0));
/** The price of one, less the discount, in nine decimals. */
const each = ({ price, discount }: { price?: number | null; discount?: number | null }) => big(price) * BigInt(10000 - Math.round(Number(discount ?? 0) * 100));
/** So much of `all`. */
const partOf = (count: bigint, part: bigint, all: bigint): Exact => (part === all ? { count, of: 1n } : { count: count * part, of: all });

/** `total` is that of the order without tax, and `taxed` what each rate is on. `lines` are those of the order: the ones of which nothing is billed may be left out. */
export const approvedTotal = async (ctx: Ctx, { currency, total, taxed, lines }: { currency: string; total: number; taxed: Record<string, number>; lines: LineAsConfirmed[] }) => {
  const some = lines.filter((line) => whole(line.billed_quantity ?? 0) > 0);
  const { billed, credits } = await billedLines(ctx, some.map(({ id }) => id));
  const rates = await byId(ctx, 'erp_tax_rate', [...Object.keys(taxed), ...some.map((line) => line.tax_rate), ...billed.map((line) => line.tax_rate)], ['percentage']);
  // The percentages of now by the id of the rate. That of a bill gets a key of its own where it is another one.
  const percentages = new Map([...rates].map(([id, { percentage }]) => [id, Number(percentage)]));
  const billedAt = new Map<string, number>();
  for (const bills of inChunks([...new Set(billed.map((line) => line.sales_bill))], 100))
    for (const row of await allOf(ctx, 'erp_sales_bill_tax', { sales_bill: { $in: bills } }, ['sales_bill', 'tax_rate', 'percentage'])) billedAt.set(`${row.sales_bill} ${row.tax_rate}`, Number(row.percentage));
  const now = (rate: string | null | undefined) => (rate ? percentages.get(rate)! : 0);

  const amounts: Taxed[] = Object.entries(taxed).map(([tax_rate, amount]) => ({ tax_rate, amount }));
  const totals: number[] = [total];
  const coin = 10n ** BigInt(14 - decimalsOf(currency));
  for (const line of some) {
    const parts = new Map<string, Exact>();
    const add = (rate: string, part: Exact) => parts.set(rate, parts.has(rate) ? plus(parts.get(rate)!, part) : part);
    let rest = big(line.base_quantity);
    let dearer = false;
    for (const own of billed.filter(({ order_line }) => order_line === line.id)) {
      const all = big(own.base_quantity);
      const left = (credits.get(own.id) ?? []).reduce((count, credit) => (credit.price_only ? count : count - big(credit.base_quantity)), all);
      if (left <= 0n) continue;
      const today = big(own.quantity) * each({ price: priceInUnit(Number(line.price ?? 0), Number(line.base_units_per_unit), Number(own.base_units_per_unit)), discount: line.discount });
      const then = big(own.quantity) * each(own);
      const percentage = own.tax_rate ? billedAt.get(`${own.sales_bill} ${own.tax_rate}`) ?? now(own.tax_rate) : 0;
      if (today >= then && now(line.tax_rate) >= percentage) continue;
      dearer = true;
      rest -= left;
      const rate = !own.tax_rate || percentage === now(own.tax_rate) ? own.tax_rate ?? '' : `${own.tax_rate} ${percentage}`;
      percentages.set(rate, percentage);
      add(rate, partOf(then, left, all));
    }
    if (!dearer) continue;
    if (rest > 0n) add(line.tax_rate ?? '', partOf(big(line.quantity) * each(line), rest, big(line.base_quantity)));
    const exact = [...parts.values()].reduce(plus);
    const amount = divided(exact.count, exact.of * coin);
    // Rounded once for the whole line. Of a line with goods at two percentages, the cent that this changes is on that of the rest.
    const last = parts.has(line.tax_rate ?? '') ? line.tax_rate ?? '' : [...parts.keys()].pop()!;
    let left = amount;
    for (const [tax_rate, part] of parts) {
      if (tax_rate === last) continue;
      const own = divided(part.count, part.of * coin);
      left -= own;
      amounts.push({ tax_rate, amount: fromCoins(own, currency) });
    }
    amounts.push({ tax_rate: last, amount: fromCoins(left, currency) });
    // In place of what the order has for the line.
    amounts.push({ tax_rate: line.tax_rate, amount: -(line.amount ?? 0) });
    totals.push(fromCoins(amount, currency), -(line.amount ?? 0));
  }
  return sumOf([...totals, ...taxOf(amounts, percentages, currency).rows.map(({ tax }) => tax)], currency);
};
