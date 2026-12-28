import { rowsOf, isByPerson, type LineHook, type Row } from '../context.js';
import type { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { baseUnitsOf } from '../orders/line-quantity.js';
import { amountOf, findPrices, totalOf } from '../orders/pricing.js';
import { askedQuantity } from '../quantities.js';
import { byId } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { writeAlike } from '../write-each.js';
import { agreedPrice, blanketOf, findBlanketLines, partyOf, type BlanketFor, type OrderObject } from './finding.js';

/** A line of an order that no blanket order line has been looked for yet: for one of its items, with what its unit holds, undefined where the item has no such unit any more. */
export interface LineToFind {
  line_number: number;
  item: string;
  quantity: number;
  unit: string;
  base_unit: string;
  base_units_per_unit?: number;
}
type Found = { blanket_order_line: string | null; blanket_order: string | null; /** Null where the agreed price does not go on the line. */ price: number | null; discount: number };

/** For lines of one order that are made or found anew together, in their order: the blanket order line of each, and the agreed price for its unit (rules 324 and 327 of docs/stages/07/design.md). */
export const blanketForLines = async (ctx: LineHook | Parameters<typeof findBlanketLines>[0], object: OrderObject, order: BlanketFor, lines: LineToFind[], items: Map<string, Row>): Promise<Found[]> => {
  const wanted = lines.map((line) => {
    const { base_units_per_unit: each } = line;
    return { item: line.item, asks: askedQuantity(line as never, items.get(line.item) as never, each == null ? undefined : ({ base_units_per_unit: each } as never)) };
  });
  const found = await findBlanketLines(ctx, object, order, wanted);
  return found.map((from, i) => ({
    blanket_order_line: from?.id ?? null, blanket_order: from?.[blanketOf(object)] ?? null, discount: Number(from?.discount ?? 0),
    price: from && lines[i].base_units_per_unit != null ? agreedPrice(from as Parameters<typeof agreedPrice>[0], lines[i].base_units_per_unit!) : null,
  }));
};

/**
 * For the hook of an order, before `taxOnOrder`: a draft that gets another customer or supplier has its lines looked for anew, each as a new one (rule 324). What finds one gets its price, and what named
 * one and finds none that of rule 28, without a discount. The other lines keep theirs (rule 30). An order that was confirmed keeps its customer or supplier, so no line here takes anything.
 */
export const blanketOnOrder = async (ctx: LineHook, { id, before }: { id?: string; before: any }, { object, field }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  if (ctx.event !== 'beforeUpdate' || !isByPerson(ctx)) return;
  const next = { ...before, ...ctx.input };
  const party = partyOf(object);
  if (!next[party] || next[party] === before[party]) return;
  const lines = (await rowsOf(ctx, `${object}_line`).find({
    where: { [field]: id }, fields: ['id', 'line_number', 'item', 'quantity', 'unit', 'base_unit', 'price', 'discount', 'amount', 'blanket_order_line'], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000,
  })) as (Row & LineToFind)[];
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
  const units = await unitsOf(ctx, lines.filter((line) => line.unit !== line.base_unit).map((line) => line.item));
  for (const line of lines) line.base_units_per_unit = baseUnitsOf(line, items.get(line.item)!, units.get(line.item + '|' + line.unit));
  const found = await blanketForLines(ctx, object, next, lines, items);
  const lost = lines.filter((line, i) => line.blanket_order_line && found[i].price == null);
  const prices = lost.length ? await findPrices(ctx, object, next, lost) : [];
  // The field lets them pass their hook by, as those that get another tax rate: ⛔ a new value each time, see `taxOnOrder`.
  const rate_found = Date.now() + ' ' + Math.random();
  const changed: { id: string; values: Record<string, unknown> }[] = [];
  for (const [i, line] of lines.entries()) {
    const { blanket_order_line, blanket_order, price, discount } = found[i];
    if (!line.blanket_order_line && !blanket_order_line) continue;
    Object.assign(line, price != null ? { price, discount } : line.blanket_order_line ? { price: prices[lost.indexOf(line)], discount: 0 } : {});
    line.amount = amountOf(line as never, next.currency);
    changed.push({ id: line.id, values: { blanket_order_line, blanket_order, price: line.price, discount: line.discount, amount: line.amount, rate_found } });
  }
  if (!changed.length) return;
  await writeAlike(ctx, `${object}_line`, changed);
  ctx.input.total = totalOf(lines.map((line) => line.amount), next.currency);
};
