import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { LONGEST_DESCRIPTION } from '../objects/order-lines.js';
import type { OrderObject } from '../logic/goods/orders.js';
import type { SALES_ORDER, PURCHASE_ORDER } from './drafts.js';

/**
 * What an order line costs: rules 27 and 28 of docs/stages/02/design.md. The source text goes behind `QUANTITIES`. ⛔ Never copy it by hand.
 *
 * Copy (card 5) and *Order* (card 8) use these functions, because the lines they make pass the line hook by. ⛔ An action that a clerk or a stock manager
 * may press does not hold this text: it names prices, and the button would be gone for them (design, *Measured*).
 *
 * Prices are counted in whole hundred-thousandths like quantities, discounts in hundredths of a percent and amounts in the smallest coin of the
 * currency. Products are BigInt, so nothing is rounded before the one time that the rule rounds.
 */
export interface Pricing {
  /**
   * Rule 28: the price for each line, in the order of the lines, and null where there is none. It looks for what an empty price gets, so the caller
   * asks only for lines that need one.
   */
  findPrices(object: OrderObject, order: PricedOrder, lines: LineToPrice[]): Promise<(number | null)[]>;
  /** Rule 27: quantity × price less the discount, rounded to the decimals of the currency. Null without a price. */
  amountOf(line: { quantity: number; price: number | null; discount: number | null }, currency: string): number | null;
  /** The sum of the amounts, exactly. A line without one is left out. */
  totalOf(amounts: (number | null)[], currency: string): number;
}
/** What of an order decides its prices. A sales order has a customer and a purchase order a supplier. */
export interface PricedOrder {
  customer?: string;
  supplier?: string;
  currency: string;
  order_date: string;
}
export interface LineToPrice {
  item: string;
  unit: string;
  /** The item's base unit, as the line stores it: a price can be for that one. */
  base_unit: string;
  /** What `baseUnitsOf` answers. Undefined when the item has no such unit any more: then only a price for the unit itself counts. */
  base_units_per_unit?: number;
}

/** Most currencies have two, so only the others are in the text. */
const OTHER_DECIMALS = Object.fromEntries(Object.entries(CURRENCY_FRACTION_DIGITS).filter(([, digits]) => digits !== 2));

/** `decimalsOf(currency)`: how many decimals an amount in it has. Part of `PRICING`; a body without that text takes it alone, before `AMOUNTS` (src/money/amounts.ts). */
export const DECIMALS_OF = `
const OTHER_DECIMALS = ${JSON.stringify(OTHER_DECIMALS)};
const decimalsOf = (currency) => OTHER_DECIMALS[currency] ?? 2;
`;

export const PRICING = `${DECIMALS_OF}
/** Half goes away from zero, and nothing here is below zero. */
const roundedTo = (step, product) => (product + step / 2n) / step;
const findPrices = async (object, order, lines) => {
  const sales = object === 'erp_sales_order';
  const items = [...new Set(lines.map((line) => line.item))];
  // The best price of an item, a unit and a customer, or '-' for everybody: of several the latest.
  const best = new Map();
  for (let i = 0; i < items.length; i += 50) {
    const where = { item: { $in: items.slice(i, i + 50) }, currency: order.currency };
    if (sales) Object.assign(where, { customer_key: { $in: [order.customer, '-'] }, valid_from: { $lte: String(order.order_date).slice(0, 10) } });
    else Object.assign(where, { supplier: order.supplier });
    for (let last = ''; ; ) {
      const found = await ctx.api.object(sales ? 'erp_sales_price' : 'erp_supplier_item')
        .find({ where: { ...where, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
      for (const { item, unit, customer_key = '-', valid_from = '', price } of found) {
        const key = item + '|' + unit + '|' + customer_key;
        const from = String(valid_from).slice(0, 10);
        if (price != null && (!best.has(key) || best.get(key).from < from)) best.set(key, { from, price });
      }
      if (found.length < 1000) break;
      last = found[found.length - 1].id;
    }
  }
  return lines.map(({ item, unit, base_unit, base_units_per_unit }) => {
    for (const whose of sales ? [order.customer, '-'] : ['-']) {
      const own = best.get(item + '|' + unit + '|' + whose);
      if (own) return fromWhole(whole(own.price));
      const base = base_units_per_unit == null ? undefined : best.get(item + '|' + base_unit + '|' + whose);
      if (base) return fromWhole(Number(roundedTo(100000n, BigInt(whole(base.price)) * BigInt(whole(base_units_per_unit)))));
    }
    return null;
  });
};
const amountOf = ({ quantity, price, discount }, currency) => {
  if (price == null) return null;
  const decimals = decimalsOf(currency);
  const factors = [whole(quantity), whole(price), 10000 - Math.round(Number(discount ?? 0) * 100)];
  // The platform refuses what is not a number, is below zero, is ten thousand million or more, or has too many decimals, after the hook.
  if (!factors.every((factor) => factor >= 0 && factor < 1e15)) return null;
  if (factors[0] / 1e5 !== Number(quantity) || factors[1] / 1e5 !== Number(price) || (10000 - factors[2]) / 100 !== Number(discount ?? 0)) return null;
  // Counted in fourteen decimals: five of the quantity, five of the price, four of the discount.
  return Number(roundedTo(10n ** BigInt(14 - decimals), factors.reduce((product, factor) => product * BigInt(factor), 1n))) / 10 ** decimals;
};
const totalOf = (amounts, currency) => {
  const coins = 10 ** decimalsOf(currency);
  return Number(amounts.reduce((sum, amount) => sum + (amount == null ? 0n : BigInt(Math.round(Number(amount) * coins))), 0n)) / coins;
};
`;

/**
 * For the hook of an order's line, after `itemOfLine` and `keptOnLine`: the price of a line that is saved without one, the amount, and the total
 * of the order. The line is as it will be in `line`, as it is now in `before`, its item in `item`, and the order is held.
 *
 * - A price is looked for when the line is made, by whomever, and when a person saves it without one. When a person changes its item or its unit and
 *   enters no new price with that, the price is replaced, and is empty when there is none. A price that comes along unchanged is not a new one: a form may
 *   send every field.
 * - What an action writes to a line that is there gets no price, and writes nothing to the order: it can be a confirmed one.
 * - The total is the sum of the lines. ⚠ An import runs this for all its rows before it saves the first (objectstack 19.0.0), so the other new lines
 *   cannot be read yet. That shows by the newest line, which has its number and is not there. Then the total takes only the difference that this
 *   line makes. It does so too when the newest line was deleted, and is right then as well.
 * - What the platform refuses after this counts for nothing, because the rows of an import that are refused leave their write to the order behind.
 * - A deleted line leaves the total too.
 *
 * ⛔ It does not write the order. It leaves `priced`: the order, the total, the amount of this line, and the `others`, which are undefined where they cannot be read. `taxOnOrderLine`
 * (src/money/tax-on-orders.ts) comes after it and writes the total and the tax at once.
 */
export const priceOnLine = ({ object, field }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => `
      let priced;
      if (line.${field} && (!ctx.previous || byPerson) && (item || ctx.event === 'beforeDelete')) {
        const Order = ctx.api.object('${object}');
        const order = await Order.findOne({ where: { id: line.${field} } });
        if (order) {
          const lines = await ctx.api.object('${object}_line').find({ where: { ${field}: order.id }, fields: ['id', 'amount', 'tax_rate', 'line_number'], limit: 5000 });
          if (item) {
            const none = line.price == null || line.price === '';
            const ofAnother = before?.price != null && (line.item !== before.item || line.unit !== before.unit) && Number(line.price) === Number(before.price);
            if (none || ofAnother) {
              const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
              const base_units_per_unit = baseUnitsOf(line, item, unit);
              [ctx.input.price] = await findPrices('${object}', order, [{ item: item.id, unit: line.unit, base_unit: item.base_unit, base_units_per_unit }]);
              line.price = ctx.input.price;
            }
            ctx.input.amount = amountOf(line, order.currency);
          }
          const amount = item && String(line.description ?? '').length <= ${LONGEST_DESCRIPTION} ? ctx.input.amount : null;
          const last = (order.last_line_number || 0) - (ctx.previous ? 0 : 1); // the newest line but this one
          const others = !last || lines.some(({ line_number }) => line_number === last)
            ? lines.filter(({ id }) => id !== before?.id)
            : undefined;
          const amounts = others ? others.map((other) => other.amount) : [order.total, before?.amount == null ? null : -before.amount];
          priced = { Order, order, others, amount, total: totalOf([...amounts, amount], order.currency) };
        }
      }
`;
