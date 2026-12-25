import { PRICING } from '../posting/pricing.js';
import { goodsOfLine, outsideOfLine, pricesOfPlain, ratesOfOtherParty, WITHOUT_GOODS } from './goods-on-line.js';
import { TAX_ROWS } from './tax-rows.js';

/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The hooks have the text already in its place
 * (src/hooks/sales-bill.hook.ts). What the actions ask is in src/logic/money/sales-bills.ts. ⛔ Never copy one by hand.
 */

/** For the hook of the bill, last. */
export const SALES_BILL_SAVED = TAX_ROWS + ratesOfOtherParty('sales');

/**
 * For the hook of a line, between `billLineAsSaved` and `billLineAmounts`: `line`, `before`, `byPerson`, and `bill`, null where there is nothing to do. What it writes goes to `line` and to
 * `ctx.input`.
 *
 * - A line that names an **order line** has its item, description, price, discount and tax rate, as last confirmed and whatever is entered: a price for the unit of this line. They are read when the line gets the order
 *   line or another unit, and stay then. So Post can tell that they have changed on the order since (rule 52). Only what was *settled outside* may have a price and a discount of its own (rule 60).
 * - A **plain line** has the item of the movement. Its price is searched as on an order, with the date of the movement, when there is none, and when the unit changes and no new one is entered.
 *   It takes the tax rate of the customer, else that of the item, and either can be changed.
 * - A line **without goods** takes the tax rate of the customer.
 * - Neither gets a rate anew that is inactive.
 * - *In Base Units* is written for goods, by what the unit held when the order was confirmed or the movement posted.
 */
export const GOODS_ON_SALES_LINE = `${outsideOfLine}
      if (bill && ctx.event !== 'beforeDelete' && !line.credited_line) {${PRICING}${pricesOfPlain('sales')}${goodsOfLine('sales')}
        if (item) {
          await fillIn();
          const { base_units_per_unit } = line;
          const anew = others || changed('unit');
          if (goods === 'order_line') {
            const inThisUnit = (price, unit) => (price == null || unit == null ? null : priceInUnit(Number(price), unit, base_units_per_unit));
            const values = anew
              ? { price: inThisUnit(named.price, named.holds), discount: Number(named.discount ?? 0), tax_rate: named.tax_rate ?? null, description: named.description ?? null }
              : { price: before.price ?? null, discount: Number(before.discount ?? 0), tax_rate: before.tax_rate ?? null, description: before.description ?? null };
            if (bill.kind === 'settled_outside') {
              // A new line has the discount 0 before anybody enters one.
              if (entered('discount') && (before || Number(line.discount))) values.discount = line.discount;
              else if (before && !others) values.discount = Number(before.discount ?? 0);
              if (entered('price') && line.price != null) values.price = line.price;
              else if (before && !others) values.price = inThisUnit(before.price, Number(before.base_units_per_unit));
            }
            const chooses = await choosesRate();
            if (chooses) delete values.tax_rate;
            put(values);
            if (chooses) {
              await rateOfParty();
              await refuseInactiveRate();
            }
          } else {
            await rateOfParty();
            if (line.price == null || (anew && !entered('price'))) {
              const movement = await ctx.api.object('erp_stock_movement').findOne({ where: { id: named.stock_movement } });
              const [price] = await pricesOfPlain(bill, [{ moved: named, movement_date: movement.movement_date, values: line }]);
              put({ price });
            }
          }
        } else if (!goods) {${WITHOUT_GOODS}
        }
        if (goods !== 'order_line') await refuseInactiveRate();
      }
`;

/**
 * For the hook of a sales order's line, as it is deleted by a person or an action: rule 31 as stage 3 has it. `before` is the line and `paramsOfLine` answers the parameters of `LINE_IS_NAMED` but
 * `other`, the number of a bill or credit that names the line, whatever its state.
 */
export const SALES_BILL_NAMES_LINE = `
        const billing = await ctx.api.object('erp_sales_bill_line').findOne({ where: { order_line: before.id }, fields: ['id', 'sales_bill'] });
        if (billing) {
          const { bill_number: other } = await ctx.api.object('erp_sales_bill').findOne({ where: { id: billing.sales_bill } });
          throw { code: 'LINE_IS_NAMED', params: { ...(await paramsOfLine()), other } };
        }`;
