import type { OrderObject } from './orders.js';
import type { SALES_ORDER, PURCHASE_ORDER } from './drafts.js';

/**
 * What an order line costs: rules 27 and 28 of docs/stages/02/design.md. The source text goes behind `QUANTITIES` and `ORDER_LINE_QUANTITY`, as it does
 * in the hooks of the order lines. ⛔ Never copy it by hand.
 *
 * **Card 4 (#89) writes these functions**, with this signature or with one it says why. Copy (card 5) and *Order* (card 8) use them, because the lines they
 * make pass the line hook by.
 */
export interface Pricing {
  /**
   * Rule 28: the price for each line, in the order of the lines, and null where there is none. It looks for what an empty price gets, so the caller
   * asks only for lines that need one. `base_units_per_unit` is what `baseUnitsOf` answers: undefined when the item has
   * lost the unit, and then a price for the base unit is passed over.
   */
  findPrices(object: OrderObject, order: PricedOrder, lines: { item: string; unit: string; base_unit: string; base_units_per_unit: number | undefined }[]): Promise<(number | null)[]>;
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

export const PRICING = `
const findPrices = async (object, order, lines) => { throw { code: 'NOT_BUILT_YET' }; };
const amountOf = (line, currency) => { throw { code: 'NOT_BUILT_YET' }; };
const totalOf = (amounts, currency) => { throw { code: 'NOT_BUILT_YET' }; };
`;

/**
 * For the hook of an order's line, after `itemOfLine` and `keptOnLine`: the price of a line that a person saves without one, the amount, and the total
 * of the order. **Card 4 (#89) writes it.** The line is as it will be in `line`, as it is now in `before`, its item
 * in `item`, and the order is held.
 *
 * - What an action writes to a line that is there gets no price (rule 28), and writes nothing to the order: it can be a confirmed one.
 * - A deleted line leaves the total too.
 */
export const priceOnLine = ({ object }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => `
      // Still to come, by card 4: rules 27 and 28 for the line and the total of ${object}.
`;
