import type { Side } from '../objects/money.js';
import { COMPANY_CURRENCY } from '../posting/parties.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { INACTIVE_RATE } from './as-saved.js';
import { LAST_CONFIRMED } from './to-bill.js';

/**
 * What both sides do with the goods that a line of a bill names, as a person saves it: rules 51, 53 and 69 of docs/stages/03/design.md. Source texts, because a body cannot import.
 * ⛔ Never copy them by hand. `GOODS_ON_SALES_LINE` and `GOODS_ON_PURCHASE_LINE` begin with this, `outsideOfLine` before their condition and `goodsOfLine` right after `PRICING`.
 *
 * `goodsOfLine` leaves:
 *
 * - `put(values)`, which writes to `line` and to `ctx.input`; `changed(field)`; and `entered(field)`: a form may send every field, so one that comes along unchanged was not entered.
 * - `goods`, the field that names them, or null; `named`, that order line as it was last confirmed, or that line of a movement, with `holds`; `item`; and `others`, true when the line is new or got
 *   other goods. A line that names two keeps the order line.
 * - `fillIn()`, for a line with an `item`: the item, the unit and what the line is in base units, by what the unit held when the order was confirmed or the movement posted. What names no unit is in the
 *   base unit, as on a delivery.
 * - `rateOfParty()`: the tax rate of the customer or supplier, else that of the item. As on an order: on a new line nothing is the same as not entered, because that is what a form sends, and a rate that
 *   is emptied later stays empty.
 * - `choosesRate()`: whether an order line leaves the rate to whoever saves the line. So it is with what was *settled outside* of an order from before orders had tax: nothing was agreed there
 *   (*Upgrading*). It takes `rateOfParty()` then, and no inactive one.
 */
export const outsideOfLine = `${UNIT_ENTERED}${INACTIVE_RATE}${LAST_CONFIRMED}`;
export const goodsOfLine = (side: Side) => {
  const [{ object, field }, party] = side === 'sales' ? [SALES_ORDER, 'customer'] : [PURCHASE_ORDER, 'supplier'];
  return `
        const put = (values) => { Object.assign(line, values); Object.assign(ctx.input, values); };
        const changed = (field) => (line[field] ?? null) !== (before?.[field] ?? null);
        const entered = (field) => ctx.input[field] !== undefined && (!before || changed(field));
        if (line.order_line && line.movement_line) put({ movement_line: null });
        const goods = line.order_line ? 'order_line' : line.movement_line ? 'movement_line' : null;
        const found = goods && (await ctx.api.object(goods === 'order_line' ? '${object}_line' : 'erp_stock_movement_line').findOne({ where: { id: line[goods] } }));
        const named = found && (goods === 'order_line' ? lastConfirmed(found) : { ...found, holds: found.base_units_per_unit });
        const item = named && (await ctx.api.object('erp_item').findOne({ where: { id: named.item } }));
        const others = !before || changed('order_line') || changed('movement_line');
        const rateOfParty = async () => {
          if (!others || (before ? changed('tax_rate') : line.tax_rate)) return;
          const party = await ctx.api.object('erp_${party}').findOne({ where: { id: bill.${party} } });
          put({ tax_rate: party?.tax_rate || item?.tax_rate || null });
        };
        const choosesRate = async () => {
          if (goods !== 'order_line') return true;
          if (bill.kind !== 'settled_outside') return false;
          return (await ctx.api.object('${object}').findOne({ where: { id: named.${field} }, fields: ['id', 'total_with_tax'] }))?.total_with_tax == null;
        };
        const fillIn = async () => {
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
        };`;
};
/** For a line that names no goods, in its place: the tax rate of the customer or supplier, and nothing is left of goods that it named before. */
export const WITHOUT_GOODS = `
          await rateOfParty();
          if (before?.item) put({ item: null, base_unit: null, base_units_per_unit: null, base_quantity: null });`;

/**
 * `pricesOfPlain(bill, goods)`: the price that *Bill* gives goods that moved without an order, in the order given, and null where there is none. Behind `PRICING` and `AMOUNTS`. `bill` has the currency and
 * the customer or supplier; each of `goods` has `moved`, the line of the movement, `movement_date`, and `values`: the item and the unit it is billed in, as `LineToPrice` of pricing.ts has them.
 *
 * It is searched as on an order of the day of the movement (rule 28). What a supplier brought has its unit cost for a price, on a bill in the currency of the company (rule 69).
 */
export const pricesOfPlain = (side: Side) => {
  const [{ object }, party] = side === 'sales' ? [SALES_ORDER, 'customer'] : [PURCHASE_ORDER, 'supplier'];
  return `${side === 'sales' ? '' : COMPANY_CURRENCY}
const pricesOfPlain = async ({ ${party}, currency }, goods) => {
  const prices = goods.map(() => null);${side === 'sales' ? '' : `
  if (currency === (await companyCurrency()))
    goods.forEach(({ moved, values }, i) => {
      if (moved.unit_cost != null) prices[i] = priceInUnit(Number(moved.unit_cost), Number(moved.base_units_per_unit), values.base_units_per_unit);
    });`}
  const dates = new Map();
  goods.forEach(({ movement_date }, i) => {
    const order_date = String(movement_date).slice(0, 10);
    if (prices[i] == null) dates.set(order_date, [...(dates.get(order_date) ?? []), i]);
  });
  for (const [order_date, some] of dates)
    (await findPrices('${object}', { ${party}, currency, order_date }, some.map((i) => goods[i].values))).forEach((price, at) => { prices[some[at]] = price; });
  return prices;
};
`;
};

/**
 * For the hook of the bill, last: `next`, `before` and `party`. When a draft gets another customer or supplier, every line without an order takes a tax rate anew (rule 53): that of the customer or
 * supplier, else that of its item. Prices stay. A line that names an order keeps its rate, and Post refuses it.
 */
export const ratesOfOtherParty = (side: Side) => {
  const [object, field, party] = side === 'sales' ? ['erp_sales_bill', 'sales_bill', 'customer'] : ['erp_purchase_bill', 'purchase_bill', 'supplier'];
  return `
      if (party && before && next.${party} !== before.${party} && next.kind !== 'opening') {
        const Line = ctx.api.object('${object}_line');
        const lines = await Line.find({ where: { ${field}: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 });
        for (const line of lines.filter(({ order_line, credited_line }) => !order_line && !credited_line)) {
          const item = !party.tax_rate && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : null;
          const tax_rate = party.tax_rate ?? item?.tax_rate ?? null;
          if (tax_rate === (line.tax_rate ?? null)) continue;
          line.tax_rate = tax_rate;
          await Line.update({ id: line.id, tax_rate });
        }
        const { rows, totals } = await (next.kind === 'credit' ? creditTaxesOn : taxesOn)(lines, next.currency);
        await writeTaxRows({ object: '${object}', field: '${field}' }, id, rows);
        Object.assign(ctx.input, totals);
      }
`;
};

/**
 * For the hook of an order's line, as it is deleted by a person or an action: rule 31 as stage 3 has it. `before` is the line and `paramsOfLine` answers the parameters of `LINE_IS_NAMED` but
 * `other`, the number of a bill or credit that names the line, whatever its state.
 */
export const billNamesLine = (side: Side) => `
        const billing = await ctx.api.object('erp_${side}_bill_line').findOne({ where: { order_line: before.id }, fields: ['id', '${side}_bill'] });
        if (billing) {
          const { bill_number: other } = await ctx.api.object('erp_${side}_bill').findOne({ where: { id: billing.${side}_bill } });
          throw { code: 'LINE_IS_NAMED',${side === 'sales' ? '' : " reason: 'received',"} params: { ...(await paramsOfLine()), other } };
        }`;
