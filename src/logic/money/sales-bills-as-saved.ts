import type { LineHook } from '../context.js';
import type { BillNamesLine } from '../orders/confirmed-before.js';
import { priceInUnit } from './amounts.js';
import type { LineOnBill } from './bills-as-saved.js';
import { billNamesLine, fillInGoods, goodsOfLine, withoutGoods } from './goods-on-line.js';
import { pricesOfPlain } from './plain-prices.js';
import { refuseInactiveRate } from './tax-rates.js';

/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The functions are called where they belong (bills-as-saved.ts,
 * and orders/orders-as-saved.ts for the last). What the actions ask is in sales-bills.ts.
 */

/**
 * For the hook of a line, before its amounts, and nothing where `bill` is null. What it writes goes to `line` and to `ctx.input`.
 *
 * - A line that names an **order line** has its item, description, price, discount and tax rate, as last confirmed and whatever is entered: a price for the unit of this line. They are read when the line gets the order
 *   line or another unit, or its unit holds something else than when it was saved last, and stay then. So Post can tell that they have changed on the order since (rule 52). Only what was *settled outside* may have a price and a discount of its own (rule 60).
 * - A **plain line** has the item of the movement. Its price is searched as on an order, with the date of the movement, when there is none, and when the unit or what it holds changes and no new one is entered.
 *   It takes the tax rate of the customer, else that of the item, and either can be changed.
 * - A line **without goods** takes the tax rate of the customer.
 * - Neither gets a rate anew that is inactive.
 * - *In Base Units* is written for goods, by what the unit held when the order was confirmed or the movement posted.
 */
export const goodsOnSalesLine = async (ctx: LineHook, { bill, ...taken }: LineOnBill) => {
  const { line, before } = taken;
  if (!bill || ctx.event === 'beforeDelete' || line.credited_line) return;
  const of = await goodsOfLine(ctx, 'sales', { ...taken, bill });
  const { put, changed, entered, goods, named, item, others } = of;
  if (item && named) {
    const base_units_per_unit = await fillInGoods(ctx, line, of);
    // The same unit is another one when it holds something else by now (rule 51).
    const anew = others || changed('unit') || Number(before.base_units_per_unit) !== Number(base_units_per_unit);
    if (goods === 'order_line') {
      const inThisUnit = (price: unknown, unit: number | null) => (price == null || unit == null ? null : priceInUnit(Number(price), unit, base_units_per_unit));
      const { tax_rate, ...values } = anew
        ? { price: inThisUnit(named.price, named.holds), discount: Number(named.discount ?? 0), tax_rate: named.tax_rate ?? null, description: named.description ?? null }
        : { price: before.price ?? null, discount: Number(before.discount ?? 0), tax_rate: before.tax_rate ?? null, description: before.description ?? null };
      if (bill.kind === 'settled_outside') {
        // A new line has the discount 0 before anybody enters one.
        if (entered('discount') && (before || Number(line.discount))) values.discount = line.discount;
        else if (before && !others) values.discount = Number(before.discount ?? 0);
        if (entered('price') && line.price != null) values.price = line.price;
        else if (before && !others) values.price = inThisUnit(before.price, Number(before.base_units_per_unit));
      }
      put(values);
      if (!(await of.choosesRate())) put({ tax_rate });
      else {
        await of.rateOfParty();
        await refuseInactiveRate(ctx, line, before);
      }
    } else {
      await of.rateOfParty();
      if (line.price == null || (anew && !entered('price'))) {
        const { movement_date } = (await ctx.api.object('erp_stock_movement').findOne({ where: { id: named.stock_movement } }))!;
        const [price] = await pricesOfPlain(ctx, 'sales', { party: bill.customer, currency: bill.currency }, [{ moved: named, movement_date, values: line as any }]);
        put({ price });
      }
    }
  } else if (!goods) await withoutGoods(of, before);
  if (goods !== 'order_line') await refuseInactiveRate(ctx, line, before);
};

/** For the hook of a sales order's line, as it is deleted. */
export const salesBillNamesLine: BillNamesLine = (...given) => billNamesLine('sales')(...given);
