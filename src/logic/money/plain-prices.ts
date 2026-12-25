import type { Side } from '../../objects/money.js';
import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency, organizationOf } from '../exchange-rates.js';
import { findPrices } from '../orders/pricing.js';
import { priceInUnit } from './amounts.js';

interface PlainGoods {
  /** The line of the movement. */
  moved: Row;
  movement_date: unknown;
  /** The item and the unit it is billed in. */
  values: { item: string; unit: string; base_unit: string; base_units_per_unit: number };
}
/**
 * The price that *Bill* gives goods that moved without an order, in the order given, and null where there is none. `bill` has the currency and the customer or supplier.
 *
 * It is searched as on an order of the day of the movement (rule 28 of docs/stages/02/design.md). What a supplier brought has its unit cost for a price, on a bill in the currency of the company
 * (rule 69 of docs/stages/03/design.md).
 *
 * The same as the text `pricesOfPlain` of src/money/goods-on-line.ts, which the hook of a bill's line still needs. test/shared-code.test.ts holds the two together.
 */
export const pricesOfPlain = async (ctx: Ctx, side: Side, { party, currency }: { party: string; currency: string }, goods: PlainGoods[]): Promise<(number | null)[]> => {
  const prices: (number | null)[] = goods.map(() => null);
  if (side === 'purchase' && currency === (await companyCurrency(ctx, organizationOf(ctx))))
    goods.forEach(({ moved, values }, i) => {
      if (moved.unit_cost != null) prices[i] = priceInUnit(Number(moved.unit_cost), Number(moved.base_units_per_unit), values.base_units_per_unit);
    });
  const dates = new Map<string, number[]>();
  goods.forEach(({ movement_date }, i) => {
    const order_date = dayText(movement_date);
    if (prices[i] == null) dates.set(order_date, [...(dates.get(order_date) ?? []), i]);
  });
  const [object, whose] = side === 'sales' ? (['erp_sales_order', 'customer'] as const) : (['erp_purchase_order', 'supplier'] as const);
  for (const [order_date, some] of dates)
    (await findPrices(ctx, object, { [whose]: party, currency, order_date }, some.map((i) => goods[i].values))).forEach((price, at) => { prices[some[at]] = price; });
  return prices;
};
