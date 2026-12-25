import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { inChunks } from '../records.js';

/**
 * Tax on a purchase order that the app makes, before its lines are saved: rule 53 of docs/stages/03/design.md. Its lines pass their hook by. Every line gets the rate of
 * the supplier, else that of the item, else none. The answer is what the order keeps: *Tax*, *Total with Tax*, and the sum that each rate is on. The payment terms come
 * from the hook of the order.
 *
 * Counted in the smallest coin of the currency, so nothing is rounded before the one time that the rule rounds, for each rate on its own sum. No amount is below zero here.
 *
 * The same as the texts `TAX_ON_ORDERS` and `TAX_ON_MADE_ORDERS` of src/money/tax-on-orders.ts, which *Order* and the hooks still need. test/shared-code.test.ts holds them together.
 */
export const taxOnMadeOrder = async (
  ctx: Ctx, lines: { item: string; amount: number | null; tax_rate?: string | null }[], supplier: Pick<AppRecord<'erp_supplier'>, 'tax_rate'>, currency: string | null, total: number,
) => {
  const coins = 10 ** decimalsOf(currency);
  const inCoins = (amount: number) => BigInt(Math.round(Number(amount) * coins));
  const items = new Map<string, string | null | undefined>();
  for (const some of inChunks([...new Set(lines.map(({ item }) => item))], 100))
    for (const { id, tax_rate } of await ctx.api.object('erp_item').find({ where: { id: { $in: some } }, fields: ['id', 'tax_rate'], limit: 100 })) items.set(id, tax_rate);
  const sums = new Map<string, bigint>();
  for (const line of lines) {
    line.tax_rate = supplier.tax_rate || items.get(line.item) || null;
    if (line.tax_rate && line.amount != null) sums.set(line.tax_rate, (sums.get(line.tax_rate) ?? 0n) + inCoins(line.amount));
  }
  const found = sums.size ? await ctx.api.object('erp_tax_rate').find({ where: { id: { $in: [...sums.keys()] } }, fields: ['id', 'percentage'], limit: 1000 }) : [];
  const rates = new Map(found.map(({ id, percentage }) => [id, percentage]));
  // A percentage has three decimals at most.
  const taxed = [...sums].map(([id, sum]) => (sum * BigInt(Math.round(Number(rates.get(id)) * 1000)) + 50000n) / 100000n);
  const tax = taxed.reduce((all, one) => all + one, 0n);
  return {
    tax: Number(tax) / coins,
    total_with_tax: Number(inCoins(total) + tax) / coins,
    taxed_by_rate: Object.fromEntries([...sums].map(([id, sum]) => [id, Number(sum) / coins])),
  };
};
