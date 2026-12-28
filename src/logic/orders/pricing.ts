import { rowsOf, type Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { fromWhole, whole } from '../quantities.js';

/**
 * What an order line costs: rules 27 and 28 of docs/stages/02/design.md.
 *
 * Copy and *Order* use these functions, because the lines they make pass the line hook by. ⛔ An action that a clerk or a stock manager
 * may press does not use them: it would name prices, and the button would be gone for them (design, *Measured*).
 *
 * Prices are counted in whole hundred-thousandths like quantities, discounts in hundredths of a percent and amounts in the smallest coin of the
 * currency. Products are BigInt, so nothing is rounded before the one time that the rule rounds.
 */

/** What of an order decides its prices. A sales order has a customer and a purchase order a supplier. */
interface PricedOrder {
  customer?: string | null;
  supplier?: string | null;
  currency: string | null;
  order_date: string;
}

interface LineToPrice {
  item: string;
  unit: string;
  /** The item's base unit, as the line stores it: a price can be for that one. */
  base_unit: string;
  /** What `baseUnitsOf` answers. Undefined when the item has no such unit any more: then only a price for the unit itself counts. */
  base_units_per_unit?: number;
  /** For lines of several days at once: the day whose price it gets, instead of the order's. */
  on?: string;
}

/** Half goes away from zero, and nothing here is below zero. */
const roundedTo = (step: bigint, product: bigint) => (product + step / 2n) / step;

/**
 * Rule 28: the price for each line, in the order of the lines, and null where there is none. It looks for what an empty price gets, so the caller
 * asks only for lines that need one.
 */
export const findPrices = async (ctx: Ctx, object: 'erp_sales_order' | 'erp_purchase_order', order: PricedOrder, lines: LineToPrice[]): Promise<(number | null)[]> => {
  const sales = object === 'erp_sales_order';
  const items = [...new Set(lines.map((line) => line.item))];
  const dayOfLine = ({ on }: LineToPrice) => on ?? dayText(order.order_date);
  const newest = lines.map(dayOfLine).reduce((last, day) => (day > last ? day : last), '');
  // The prices of an item, a unit and a customer, or '-' for everybody.
  const prices = new Map<string, { from: string; price: number }[]>();
  for (let i = 0; i < items.length; i += 50) {
    const where = { item: { $in: items.slice(i, i + 50) }, currency: order.currency };
    if (sales) Object.assign(where, { customer_key: { $in: [order.customer, '-'] }, valid_from: { $lte: newest } });
    else Object.assign(where, { supplier: order.supplier });
    for (let last = ''; ; ) {
      const found = await rowsOf(ctx, sales ? 'erp_sales_price' : 'erp_supplier_item')
        .find({ where: { ...where, id: { $gt: last } }, fields: ['id', 'item', 'unit', 'price', ...(sales ? ['customer_key', 'valid_from'] : [])], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
      for (const { item, unit, customer_key = '-', valid_from = '', price } of found) {
        const key = item + '|' + unit + '|' + customer_key;
        if (price != null) prices.set(key, [...(prices.get(key) ?? []), { from: dayText(valid_from), price }]);
      }
      if (found.length < 1000) break;
      last = found[found.length - 1].id;
    }
  }
  /** Of several the latest that is valid on that day. */
  const best = (key: string, day: string) => (prices.get(key) ?? []).reduce<{ from: string; price: number } | undefined>((found, one) => (one.from <= day && !(found && found.from >= one.from) ? one : found), undefined);
  return lines.map((line) => {
    const { item, unit, base_unit, base_units_per_unit } = line;
    const day = dayOfLine(line);
    for (const whose of sales ? [order.customer, '-'] : ['-']) {
      const own = best(item + '|' + unit + '|' + whose, day);
      if (own) return fromWhole(whole(own.price));
      const base = base_units_per_unit == null ? undefined : best(item + '|' + base_unit + '|' + whose, day);
      if (base) return fromWhole(Number(roundedTo(100000n, BigInt(whole(base.price)) * BigInt(whole(base_units_per_unit)))));
    }
    return null;
  });
};

/** Rule 27: quantity × price less the discount, rounded to the decimals of the currency. Null without a price. */
export const amountOf = ({ quantity, price, discount }: { quantity: number; price: number | null; discount?: number | null }, currency: string | null): number | null => {
  if (price == null) return null;
  const decimals = decimalsOf(currency);
  const factors = [whole(quantity), whole(price), 10000 - Math.round(Number(discount ?? 0) * 100)];
  // The platform refuses what is not a number, is below zero, is ten thousand million or more, or has too many decimals, after the hook.
  if (!factors.every((factor) => factor >= 0 && factor < 1e15)) return null;
  if (factors[0] / 1e5 !== Number(quantity) || factors[1] / 1e5 !== Number(price) || (10000 - factors[2]) / 100 !== Number(discount ?? 0)) return null;
  // Counted in fourteen decimals: five of the quantity, five of the price, four of the discount.
  return Number(roundedTo(10n ** BigInt(14 - decimals), factors.reduce((product, factor) => product * BigInt(factor), 1n))) / 10 ** decimals;
};

/** The sum of the amounts, exactly. A line without one is left out. */
export const totalOf = (amounts: (number | null)[], currency: string | null): number => {
  const coins = 10 ** decimalsOf(currency);
  return Number(amounts.reduce((sum, amount) => sum + (amount == null ? 0n : BigInt(Math.round(Number(amount) * coins))), 0n)) / coins;
};
