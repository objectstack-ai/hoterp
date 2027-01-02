import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import type { AnyOrder, OrderLine } from '../goods/orders.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { takeBlankets, takesOfLine, type OrderObject, type Takes } from './taken.js';

/** What Confirm of an order takes of blanket orders, and what it refuses: rules 325 and 326 of docs/stages/07/design.md. Apart from taken.ts, which posting uses: an action may have 128 KB. */
type Items = Map<string, Pick<AppRecord<'erp_item'>, 'code' | 'decimals'>>;

/** Rule 326: why the order cannot take that much more of a blanket order line, or nothing. */
const whyNot = async (ctx: Ctx, from: Row, blanket: Row & { ready: boolean }, more: number, lines: OrderLine[], { order, items }: { order: AnyOrder; items: Items }): Promise<Finding[]> => {
  const params = { line: lines.map((line) => line.line_number).join(', '), blanket: String(blanket.order_number) };
  if (!blanket.ready) return [{ reason: { draft: 'changed', closed: 'closed', cancelled: 'cancelled' }[blanket.status as string]!, params }];
  const party = 'customer' in order ? 'customer' : 'supplier';
  if (blanket[party] !== order[party]) return [{ reason: party, params }];
  if (blanket.currency !== order.currency) return [{ reason: 'currency', params }];
  const other = lines.find((line) => line.item !== from.item);
  if (other) {
    const [item, other_item] = [other.item, from.item].map(async (id) => (items.get(id) ?? (await byId(ctx, 'erp_item', [id])).get(id))!.code);
    return [{ reason: 'item', params: { ...params, item: await item, other_item: await other_item } }];
  }
  const [date, first, last] = [order.order_date, blanket.valid_from, blanket.valid_through].map(dayText);
  if (date < first || date > last) return [{ reason: 'period', params: { ...params, date, from: first, through: last } }];
  const left = Math.max(0, whole(from.agreed_quantity) - whole(from.taken_quantity));
  if (more <= left) return [];
  const item = items.get(from.item)!;
  const inWords = (count: number) => inDecimals(count, Number(item.decimals));
  return [{ reason: 'left', params: { ...params, item: item.code, agreed: inWords(whole(from.agreed_quantity)), left: inWords(left), more: inWords(more) } }];
};

/** For Confirm of an order, after its lines are read: `next` of each line gets what it takes and what it was taken from. */
export const takeAtConfirm = async (ctx: Ctx, object: OrderObject, order: AnyOrder, confirmed: { line: OrderLine; next: Row & Pick<OrderLine, 'ordered_quantity'> }[], items: Items) => {
  const lines: Takes[] = [];
  for (const { line, next } of confirmed) {
    const from = line.blanket_order_line;
    if (!from) continue; // the hook lets no line lose the one that was confirmed
    const takes = takesOfLine({ ...line, ...next });
    Object.assign(next, { takes_quantity: fromWhole(takes), confirmed_blanket_order_line: from });
    lines.push({ line, from, takes });
  }
  return takeBlankets(ctx, object, lines, async (asked) => {
    const found: Finding[] = [];
    for (const { from, blanket, more, lines: own } of asked) found.push(...(await whyNot(ctx, from, blanket, more, own, { order, items })));
    if (found.length) refuseAll('BLANKET_NOT_ENOUGH', found, { document: order.order_number });
  });
};
