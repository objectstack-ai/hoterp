import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import type { OrderObject } from './orders.js';
import type { SALES_ORDER, PURCHASE_ORDER } from './drafts.js';
import { ORDER_LINE_QUANTITY, QUANTITIES } from './quantities.js';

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

export const PRICING = `
const OTHER_DECIMALS = ${JSON.stringify(OTHER_DECIMALS)};
const decimalsOf = (currency) => OTHER_DECIMALS[currency] ?? 2;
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
  // The platform refuses what is not a number or below zero, after the hook.
  if (!factors.every((factor) => Number.isSafeInteger(factor) && factor >= 0)) return null;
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
 * of the order. The line is as it will be in `line`, its item in `item`, and the order is held.
 *
 * - A price is looked for when the line is made, by whomever, and when a person saves it without one. When a person changes its item or its unit and
 *   enters no new price with that, the price is replaced, and is empty when there is none. A price that comes along unchanged is not a new one: a form may
 *   send every field.
 * - What an action writes to a line that is there gets no price, and writes nothing to the order: it can be a confirmed one.
 * - The line is read again with the others, after the order is held: `ctx.previous` is from before that, and somebody else may have changed the
 *   line meanwhile.
 * - A deleted line leaves the total too.
 */
export const priceOnLine = ({ object, field }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => `
      if (line.${field} && (!ctx.previous || byPerson) && (item || ctx.event === 'beforeDelete')) {
        ${QUANTITIES}${ORDER_LINE_QUANTITY}${PRICING}
        const Order = ctx.api.object('${object}');
        const order = await Order.findOne({ where: { id: line.${field} } });
        const fields = ['id', 'item', 'unit', 'quantity', 'price', 'discount', 'amount', 'confirmed', 'unit_changed', 'base_units_per_unit'];
        const lines = order ? await ctx.api.object('${object}_line').find({ where: { ${field}: order.id }, fields, limit: 5000 }) : [];
        const now = lines.find((other) => other.id === ctx.previous?.id);
        const amounts = lines.filter((other) => other !== now).map((other) => other.amount);
        if (order && item) {
          const next = { ...now, ...ctx.input, item: item.id, unit: line.unit };
          const none = next.price == null || next.price === '';
          const ofAnother = now && (next.item !== now.item || next.unit !== now.unit) && Number(next.price) === Number(now.price);
          if (none || ofAnother) {
            const unit = next.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: next.unit } });
            const base_units_per_unit = baseUnitsOf(next, item, unit);
            [next.price] = await findPrices('${object}', order, [{ item: item.id, unit: next.unit, base_unit: item.base_unit, base_units_per_unit }]);
            ctx.input.price = next.price;
          }
          ctx.input.amount = amountOf(next, order.currency);
          amounts.push(ctx.input.amount);
        }
        const total = order && totalOf(amounts, order.currency);
        if (order && (order.total == null || Number(order.total) !== total)) await Order.update({ total }, { multi: true, where: { id: order.id } });
      }
`;
