import { PRICING } from '../posting/pricing.js';
import { goodsDays } from './goods-days.js';
import { billNamesLine, goodsOfLine, outsideOfLine, pricesOfPlain, ratesOfOtherParty, WITHOUT_GOODS } from './goods-on-line.js';
import { TAX_ROWS } from './tax-rows.js';

/**
 * What only bills to customers need as they are saved: rules 51 to 53 and 60 of docs/stages/03/design.md. **Card 3 owns this file.** The hooks have the text already in its place
 * (src/hooks/sales-bill.hook.ts), and so have the actions of stages 1 and 2 that ask what is billed. ⛔ Never copy one by hand.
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

/** For the hook of a sales order's line. */
export const SALES_BILL_NAMES_LINE = billNamesLine('sales');
/**
 * Behind `goodsDays`, for both texts below and for Reverse of a credit. `billsNaming(side, field, ids, except)`: the numbers of the posted bills with these goods lines, in one text for each line. `billedUntil(states, isSo)`: why goods
 * cannot be taken back when that is so on one of these days, or nothing when it is so on none. `billed` when it is so today, and else `billed_then` with the last such day: from the next one on it is
 * possible.
 */
export const BILLS_NAMING = `
    const billedUntil = (states, isSo) => {
      const until = lastDayOn(states, isSo, today);
      return until && (until === today ? { reason: 'billed' } : { reason: 'billed_then', date: until });
    };
    const billsNaming = async (side, field, ids, except = []) => {
      const [object, bill] = ['erp_' + side + '_bill', side + '_bill'];
      const found = await rowsNaming(object + '_line', field, ids, [field, bill]);
      const posted = await byId(object, found.map((line) => line[bill]), ['status', 'kind', 'bill_number']);
      const numbers = new Map(ids.map((id) => [id, new Set()]));
      for (const line of found) {
        const { status, kind, bill_number } = posted.get(line[bill]);
        if (status === 'posted' && kind !== 'credit' && !except.includes(line[bill])) numbers.get(line[field]).add(bill_number);
      }
      return new Map([...numbers].map(([id, some]) => [id, [...some].sort().slice(0, 20).join(', ')]));
    };`;

/**
 * For Reverse of a delivery or a return of one, when its orders are held and before anything is written: rule 40 as stage 3 has it. `lines`, `named` (the order lines, by id, as they are now), `moved`
 * (`{ order_line, change }`, as they will be), `items`, `date`, `today`, `document` and `isReturn`. Refuses with `GOODS_ARE_BILLED`.
 *
 * On no day from the reversal's date on may more be *to credit* on a line than before. What was billed and delivered counts by its dates, as in rule 52, and what is still to be replaced as it is
 * today: no document says on which day an order line was open. The reversal of a return takes goods off *to credit* and never adds any.
 */
export const BILLED_AT_REVERSAL = `
  // Nobody bills these orders meanwhile. Of a line that nothing was ever billed of, nothing is to credit.
  const maybeBilled = isReturn ? [] : moved.filter(({ order_line }) => date < today || whole(order_line.billed_quantity ?? 0) > 0);
  if (maybeBilled.length) {${goodsDays('sales')}${BILLS_NAMING}
    const ids = maybeBilled.map(({ order_line }) => order_line.id);
    const days = await goodsByDay({ orderLines: ids, movementLines: [] });
    const coming = (line) => Math.min(whole(line.to_replace_quantity), whole(line.open_quantity));
    const found = [];
    for (const { order_line, change } of maybeBilled) {
      const after = { ...order_line, ...change };
      const gone = whole(order_line.delivered_quantity) - whole(after.delivered_quantity);
      const toCredit = (state, line, less) => Math.max(0, state.billed - (state.moved - less) - coming(line));
      const states = daysFrom(days.get(goodsKey({ order_line: order_line.id })), date);
      const until = billedUntil(states, (state) => toCredit(state, after, gone) > toCredit(state, order_line, 0));
      if (!until) continue;
      const { reason, ...then } = until;
      const params = {
        line: lines.filter((line) => line.order_line === order_line.id).map(({ line_number }) => line_number).join(', '),
        goods: items.get(order_line.item).code, order_line: order_line.id,
      };
      found.push({ reason, params: { ...params, ...then } });
    }
    if (found.length) {
      const bills = await billsNaming('sales', 'order_line', ids);
      refuseAll('GOODS_ARE_BILLED', found.map(({ reason, params: { order_line, ...params } }) => ({ reason, params: reason === 'billed' ? { ...params, bills: bills.get(order_line) } : params })), { document });
    }
  }`;
/**
 * For Reverse of a stock movement, when it is held and before anything is written. `id`, `original`, `document`, `date` and `today`. Refuses with `GOODS_ARE_BILLED`.
 *
 * All of the movement comes back. Goods that were sold may be billed on no day from the reversal's date on: rule 52 holds without an order as well, so the bill is reversed first, and not as of a
 * later day. A supplier may bill ahead (rule 70), so goods that were bought come back whatever is billed.
 */
export const BILLED_ON_MOVEMENT = `
  const maybeBilled = original.reason !== 'sale' || !original.customer ? [] : await Line.find({
    where: { stock_movement: id, ...(date < today ? {} : { billed_quantity: { $gt: 0 } }) }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500,
  });
  if (maybeBilled.length) {${goodsDays('sales')}${BILLS_NAMING}
    const days = await goodsByDay({ orderLines: [], movementLines: maybeBilled.map((line) => line.id) });
    const found = maybeBilled.flatMap((line) => {
      const states = daysFrom(days.get(goodsKey({ movement_line: line.id })), date, { moved: -whole(line.base_quantity) });
      const until = billedUntil(states, ({ billed, moved }) => billed > moved);
      return until ? [{ line, ...until }] : [];
    });
    if (found.length) {
      const goods = await byId('erp_item', found.map(({ line }) => line.item), ['code']);
      const bills = await billsNaming('sales', 'movement_line', found.map(({ line }) => line.id));
      refuseAll('GOODS_ARE_BILLED', found.map(({ reason, line, ...then }) => ({
        reason, params: { line: String(line.line_number), goods: goods.get(line.item).code, ...(reason === 'billed' ? { bills: bills.get(line.id) } : then) },
      })), { document });
    }
  }`;
