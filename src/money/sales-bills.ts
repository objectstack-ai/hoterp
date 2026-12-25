import { PRICING } from '../posting/pricing.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';
import { INACTIVE_RATE } from './as-saved.js';
import { TAX_ROWS } from './tax-rows.js';
import { LAST_CONFIRMED } from './to-bill.js';

/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The hooks have the text already in its place
 * (src/hooks/sales-bill.hook.ts). What the actions ask is in src/logic/money/sales-bills.ts. ⛔ Never copy one by hand.
 */

/**
 * For the hook of the bill, last: `next`, `before` and `party`. When a draft gets another customer, every line without an order takes a tax rate anew (rule 53): that of the customer, else
 * that of its item. Prices stay. A line that names an order keeps the order's, and Post refuses it.
 */
export const SALES_BILL_SAVED = `
      if (party && before && next.customer !== before.customer && next.kind !== 'opening') {${TAX_ROWS}
        const Line = ctx.api.object('erp_sales_bill_line');
        const lines = await Line.find({ where: { sales_bill: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 });
        for (const line of lines.filter(({ order_line, credited_line }) => !order_line && !credited_line)) {
          const item = !party.tax_rate && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : null;
          const tax_rate = party.tax_rate ?? item?.tax_rate ?? null;
          if (tax_rate === (line.tax_rate ?? null)) continue;
          line.tax_rate = tax_rate;
          await Line.update({ id: line.id, tax_rate });
        }
        const { rows, totals } = await (next.kind === 'credit' ? creditTaxesOn : taxesOn)(lines, next.currency);
        await writeTaxRows({ object: 'erp_sales_bill', field: 'sales_bill' }, id, rows);
        Object.assign(ctx.input, totals);
      }
`;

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
export const GOODS_ON_SALES_LINE = `${UNIT_ENTERED}${INACTIVE_RATE}${LAST_CONFIRMED}
      if (bill && ctx.event !== 'beforeDelete' && !line.credited_line) {${PRICING}
        const put = (values) => { Object.assign(line, values); Object.assign(ctx.input, values); };
        const changed = (field) => (line[field] ?? null) !== (before?.[field] ?? null);
        /** A form may send every field, so one that comes along unchanged was not entered. */
        const entered = (field) => ctx.input[field] !== undefined && (!before || changed(field));
        if (line.order_line && line.movement_line) put({ movement_line: null });
        const goods = line.order_line ? 'order_line' : line.movement_line ? 'movement_line' : null;
        const found = goods && (await ctx.api.object(goods === 'order_line' ? 'erp_sales_order_line' : 'erp_stock_movement_line').findOne({ where: { id: line[goods] } }));
        const named = found && (goods === 'order_line' ? lastConfirmed(found) : { ...found, holds: found.base_units_per_unit });
        const item = named && (await ctx.api.object('erp_item').findOne({ where: { id: named.item } }));
        const others = !before || changed('order_line') || changed('movement_line');
        const rateOfParty = async () => {
          // As on an order: on a new line nothing is the same as not entered, because that is what a form sends, and a rate that is emptied later stays empty.
          if (!others || (before ? changed('tax_rate') : line.tax_rate)) return;
          const customer = await ctx.api.object('erp_customer').findOne({ where: { id: bill.customer } });
          put({ tax_rate: customer?.tax_rate || item?.tax_rate || null });
        };
        if (item) {
          // As on a delivery, what names no unit is in the base unit.
          if (!line.unit || (others && !entered('unit'))) line.unit = item.base_unit;
          line.item = item.id;
          await refuseUnitEntered(item);
          const holds = async (unit) => {
            if (unit === item.base_unit) return undefined;
            if (unit === named.unit && named.holds != null) return { base_units_per_unit: named.holds };
            return ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit } });
          };
          const { refusal, base_units_per_unit, base_quantity } = baseQuantity(line, item, await holds(line.unit));
          if (refusal) throw refusal;
          put({ item: item.id, unit: line.unit, base_unit: item.base_unit, base_units_per_unit, base_quantity });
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
            put(values);
          } else {
            await rateOfParty();
            if (line.price == null || (anew && !entered('price'))) {
              const movement = await ctx.api.object('erp_stock_movement').findOne({ where: { id: named.stock_movement } });
              const [price] = await findPrices('erp_sales_order', { customer: bill.customer, currency: bill.currency, order_date: movement.movement_date },
                [{ item: item.id, unit: line.unit, base_unit: item.base_unit, base_units_per_unit }]);
              put({ price });
            }
          }
        } else if (!goods) {
          await rateOfParty();
          if (before?.item) put({ item: null, base_unit: null, base_units_per_unit: null, base_quantity: null });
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
