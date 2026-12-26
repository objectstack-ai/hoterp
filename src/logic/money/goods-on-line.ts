import type { Side } from '../../objects/money.js';
import { rowsOf, type LineHook, type Row } from '../context.js';
import { PURCHASE_BILL, PURCHASE_ORDER, SALES_BILL, SALES_ORDER } from '../drafts.js';
import type { BillNamesLine } from '../orders/confirmed-before.js';
import { baseQuantity } from '../quantities.js';
import { refuseUnitEntered } from '../units-entered.js';
import type { Taxed } from './amounts.js';
import type { LineOnBill } from './bills-as-saved.js';
import { creditTaxesOn, taxesOn, writeTaxRows, type CreditTaxed } from './tax-rows.js';
import { lastConfirmed } from './to-bill.js';

/** What both sides do with the goods that a line of a bill names, as a person saves it: rules 51, 53 and 69 of docs/stages/03/design.md. What only one does is in sales-bills-as-saved.ts and supplier-bills-as-saved.ts. */
const sideOf = (side: Side) =>
  side === 'sales'
    ? { bill: SALES_BILL.object, field: SALES_BILL.field, order: SALES_ORDER.object, order_field: SALES_ORDER.field, party: 'customer' }
    : { bill: PURCHASE_BILL.object, field: PURCHASE_BILL.field, order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, party: 'supplier' };

/** Beginning of the hook of a line that names no `credited_line`. A line that names an order line and a movement keeps the order line. */
export const goodsOfLine = async (ctx: LineHook, side: Side, { line, before, bill }: LineOnBill & { bill: Row }) => {
  const { order, order_field, party } = sideOf(side);
  /** Writes to `line` and to `ctx.input`. */
  const put = (values: object) => { Object.assign(line, values); Object.assign(ctx.input, values); };
  const changed = (field: string) => (line[field] ?? null) !== (before?.[field] ?? null);
  /** A form may send every field, so one that comes along unchanged was not entered. */
  const entered = (field: string) => ctx.input[field] !== undefined && (!before || changed(field));
  if (line.order_line && line.movement_line) put({ movement_line: null });
  /** The field that names them. */
  const goods = line.order_line ? 'order_line' : line.movement_line ? 'movement_line' : null;
  const found = goods && ((await rowsOf(ctx, goods === 'order_line' ? `${order}_line` : 'erp_stock_movement_line').findOne({ where: { id: line[goods] } })) as Row | null);
  // For the tabs of the order (`orderOfLine`).
  put({ [order_field]: (goods === 'order_line' && found?.[order_field]) || null });
  /** The order line as it was last confirmed, or the line of the movement, with what its unit holds. */
  const named: (Row & { holds: number | null }) | null = found && (goods === 'order_line' ? lastConfirmed(found) : { ...found, holds: found.base_units_per_unit });
  const item = named && (await ctx.api.object('erp_item').findOne({ where: { id: named.item } }));
  /** Whether the line is new or got other goods. */
  const others = !before || changed('order_line') || changed('movement_line');
  return {
    put, changed, entered, goods, named, item, others,
    /** The tax rate of the customer or supplier, else that of the item. As on an order: on a new line nothing is the same as not entered, because that is what a form sends, and a rate that is emptied later stays empty. */
    rateOfParty: async () => {
      if (!others || (before ? changed('tax_rate') : line.tax_rate)) return;
      const found = await rowsOf(ctx, `erp_${party}`).findOne({ where: { id: bill[party] } });
      put({ tax_rate: found?.tax_rate || item?.tax_rate || null });
    },
    /**
     * Whether an order line leaves the rate to whoever saves the line. So it is with what was *settled outside* of an order from before orders had tax: nothing was agreed there (*Upgrading*). It takes
     * `rateOfParty` then, and no inactive one.
     */
    choosesRate: async () => {
      if (goods !== 'order_line') return true;
      if (bill.kind !== 'settled_outside') return false;
      return (await rowsOf(ctx, order).findOne({ where: { id: named![order_field] }, fields: ['id', 'total_with_tax'] }))?.total_with_tax == null;
    },
  };
};
type GoodsOfLine = Awaited<ReturnType<typeof goodsOfLine>>;

/**
 * For a line with an item: the item, the unit and *In Base Units*, by what the unit held when the order was confirmed or the movement posted. What names no unit is in the unit of the line that it names (EX-03-187).
 * Answers what the unit of the line holds.
 */
export const fillInGoods = async (ctx: LineHook, line: LineOnBill['line'], { put, entered, named, item, others }: GoodsOfLine) => {
  const { id, base_unit } = item!;
  if (!line.unit || (others && !entered('unit'))) line.unit = named!.unit ?? base_unit;
  line.item = id;
  await refuseUnitEntered(ctx, line, item!);
  const holds = async (unit: string) => {
    if (unit === base_unit) return undefined;
    if (unit === named!.unit && named!.holds != null) return { base_units_per_unit: named!.holds };
    return ctx.api.object('erp_item_unit').findOne({ where: { item: id, unit } });
  };
  const { refusal, base_units_per_unit, base_quantity } = baseQuantity(line, item!, await holds(line.unit));
  if (refusal) throw refusal;
  put({ item: id, unit: line.unit, base_unit, base_units_per_unit, base_quantity });
  return base_units_per_unit;
};

/** For a line that names no goods: the tax rate of the customer or supplier, and nothing is left of goods that it named before. */
export const withoutGoods = async ({ put, rateOfParty }: GoodsOfLine, before?: Row) => {
  await rateOfParty();
  if (before?.item) put({ item: null, base_unit: null, base_units_per_unit: null, base_quantity: null });
};

/**
 * For the hook of the bill, last. When a draft gets another customer or supplier, every line without an order takes a tax rate anew (rule 53): that of the customer or supplier, else that of its item.
 * Prices stay. A line that names an order keeps its rate, and Post refuses it.
 */
export const ratesOfOtherParty = async (ctx: LineHook, side: Side, { id, before, next, party }: { id?: string; before?: Row; next?: Row; party?: Row | null }) => {
  const { bill: object, field, party: whose } = sideOf(side);
  if (!party || !before || !next || next[whose] === before[whose] || next.kind === 'opening') return;
  const Line = rowsOf(ctx, `${object}_line`);
  const lines = (await Line.find({ where: { [field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 })) as Row[];
  for (const line of lines.filter(({ order_line, credited_line }) => !order_line && !credited_line)) {
    const item = !party.tax_rate && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : null;
    const tax_rate = party.tax_rate ?? item?.tax_rate ?? null;
    if (tax_rate === (line.tax_rate ?? null)) continue;
    line.tax_rate = tax_rate;
    await Line.update({ id: line.id, tax_rate });
  }
  const { rows, totals } = await (next.kind === 'credit' ? creditTaxesOn(ctx, lines as unknown as CreditTaxed[], next.currency) : taxesOn(ctx, lines as unknown as Taxed[], next.currency));
  await writeTaxRows(ctx, { object, field }, id!, rows);
  Object.assign(ctx.input, totals);
};

/** For the hook of an order's line, as it is deleted by a person or an action. `other` is the number of a bill or credit that names the line, whatever its state. */
export const billNamesLine = (side: Side): BillNamesLine => async (ctx, order_line, paramsOfLine) => {
  const { bill, field } = sideOf(side);
  const billing = await rowsOf(ctx, `${bill}_line`).findOne({ where: { order_line }, fields: ['id', field] });
  if (!billing) return;
  const { bill_number: other } = (await rowsOf(ctx, bill).findOne({ where: { id: billing[field] } }))!;
  throw { code: 'LINE_IS_NAMED', ...(side === 'sales' ? {} : { reason: 'received' }), params: { ...(await paramsOfLine()), other } };
};
