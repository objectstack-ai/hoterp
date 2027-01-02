import { LONGEST_DESCRIPTION } from '../../objects/longest-description.js';
import { rowsOf, type LineHook, type Row } from '../context.js';
import type { itemOfLine, LineOfDraft, PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { baseUnitsOf } from './line-quantity.js';
import { amountOf, findPrices, totalOf } from './pricing.js';

/**
 * For the hook of an order's line, after `itemOfLine` and `keptOnLine`: the price of a line that is saved without one, the amount, and the total
 * of the order, which is held.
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
 * - The price of a blanket order comes first: the hook before this one has put it on the line, or has emptied the price where there is none (../blanket/on-order-line.ts).
 *
 * ⛔ It does not write the order. `taxOnOrderLine` (../money/tax-on-orders.ts) gets what this answers, and writes the total and the tax at once.
 */
type Item = Awaited<ReturnType<typeof itemOfLine>>;
/** An order with what a line leaves of its total. Nothing when the line changes no order. */
export interface PricedLine {
  order: Row;
  total: number;
  /** Of this line. */
  amount: number | null;
  /** The other lines, undefined where they cannot be read. */
  others?: { amount: number | null; tax_rate: string | null }[];
}

export const priceOnLine = async (ctx: LineHook, { line, byPerson, before }: LineOfDraft, item: Item, { object, field }: typeof SALES_ORDER | typeof PURCHASE_ORDER): Promise<PricedLine | undefined> => {
  if (!line[field] || (ctx.previous && !byPerson) || (!item && ctx.event !== 'beforeDelete')) return undefined;
  const order = (await rowsOf(ctx, object).findOne({ where: { id: line[field] } })) as any;
  if (!order) return undefined;
  if (item) {
    const none = line.price == null || line.price === '';
    const ofAnother = before?.price != null && (line.item !== before.item || line.unit !== before.unit) && Number(line.price) === Number(before.price) && !line.blanket_order_line;
    if (none || ofAnother) {
      const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
      const base_units_per_unit = baseUnitsOf(line, item, unit);
      [ctx.input.price] = await findPrices(ctx, object, order, [{ item: item.id, unit: line.unit, base_unit: item.base_unit, base_units_per_unit }]);
      line.price = ctx.input.price;
    }
    ctx.input.amount = amountOf(line, order.currency);
  }
  const amount = item && String(line.description ?? '').length <= LONGEST_DESCRIPTION ? ctx.input.amount : null;
  return { order, amount, ...(await totalWithLine(ctx, { object, field }, order, before, amount, ['tax_rate'])) };
};
/**
 * The total of a document that is held, with the line that is saved, and its other lines where they can be read: see above. `before` is the line as it is, undefined for a new one, and `more` what else is
 * wanted of the others.
 */
export const totalWithLine = async (
  ctx: LineHook, { object, field }: { object: string; field: string }, document: Row, before: { id: string; amount?: number | null } | undefined, amount: number | null, more: string[] = [],
): Promise<Pick<PricedLine, 'total' | 'others'>> => {
  const lines = await rowsOf(ctx, `${object}_line`).find({ where: { [field]: document.id }, fields: ['id', 'amount', 'line_number', ...more], limit: 5000 });
  const last = (document.last_line_number || 0) - (ctx.previous ? 0 : 1); // the newest line but this one
  const others = ctx.restored || !last || lines.some(({ line_number }) => line_number === last)
    ? (lines.filter(({ id }) => id !== before?.id) as unknown as PricedLine['others'])
    : undefined;
  const amounts = others ? others.map((other) => other.amount) : [document.total, before?.amount == null ? null : -before.amount];
  return { others, total: totalOf([...amounts, amount], document.currency) };
};
