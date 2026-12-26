import type { Side } from '../../objects/money.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';

/**
 * What of goods lines had been delivered and billed by which day: rules 40, 52, 58 and 59 of docs/stages/03/design.md. ⛔ Call it after the orders and movements of the lines are held, or the days
 * change meanwhile.
 */
export interface GoodsDay {
  date: string;
  /** Net: what came back is taken off. */
  moved: number;
  /** All that went out, whatever came back. */
  gone: number;
  billed: number;
}
/** A record that names goods as the line of a bill does, by its `order_line` or `movement_line`. */
type Goods = Record<string, any>;

const SIDES = {
  sales: { order_line: 'erp_sales_order_line', bill: 'erp_sales_bill', bill_field: 'sales_bill', document: 'erp_delivery', field: 'delivery', date: 'delivery_date' },
  purchase: { order_line: 'erp_purchase_order_line', bill: 'erp_purchase_bill', bill_field: 'purchase_bill', document: 'erp_purchase_receipt', field: 'purchase_receipt', date: 'receipt_date' },
} satisfies Record<Side, unknown>;

/** Every row whose `field` names one of these records. */
export const rowsNaming = async (ctx: Ctx, object: string, field: string, ids: Iterable<string>, fields: string[]) => {
  const found: Row[] = [];
  for (const some of inChunks([...new Set(ids)], 100))
    for (let page: Row[] | undefined; !page || page.length === 2000; found.push(...page)) {
      const after: object = page ? { id: { $gt: page[page.length - 1].id } } : {};
      page = (await rowsOf(ctx, object).find({ where: { [field]: { $in: some }, ...after }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000 })) as Row[];
    }
  return found;
};

/** The key of the goods that a line of a bill names, or null for a line without goods. */
export const goodsKey = ({ order_line, movement_line }: Goods) => (order_line ? 'order ' + order_line : movement_line ? 'movement ' + movement_line : null);

/**
 * Every day on which something of these goods lines moved or was billed, by `goodsKey` and earliest first, in the base unit as whole numbers. Documents that were reversed count on their
 * day, and their reversals the other way round on theirs. Drafts do not count.
 */
export const goodsByDay = async (ctx: Ctx, side: Side, { orderLines, movementLines }: { orderLines: string[]; movementLines: string[] }): Promise<Map<string, GoodsDay[]>> => {
  const { bill, bill_field, document, field, date: dated } = SIDES[side];
  const days = new Map<string, Map<string, Omit<GoodsDay, 'date'>>>();
  const add = (goods: Goods, date: unknown, change: Partial<Omit<GoodsDay, 'date'>>) => {
    const key = goodsKey(goods)!;
    if (!days.has(key)) days.set(key, new Map());
    const day = dayText(date);
    const { moved, gone, billed } = days.get(key)!.get(day) ?? { moved: 0, gone: 0, billed: 0 };
    days.get(key)!.set(day, { moved: moved + (change.moved ?? 0), gone: gone + (change.gone ?? 0), billed: billed + (change.billed ?? 0) });
  };
  const lines = await rowsNaming(ctx, `${document}_line`, 'order_line', orderLines, ['order_line', field, 'base_quantity']);
  const documents = await rowsById(ctx, document, lines.map((line) => line[field]), ['status', 'kind', dated]);
  for (const line of lines) {
    const { status, kind, [dated]: date } = documents.get(line[field])!;
    if (status === 'draft') continue;
    const quantity = whole(line.base_quantity) * (status === 'reversal' ? -1 : 1);
    add(line, date, kind === 'return' ? { moved: -quantity } : { moved: quantity, gone: quantity });
  }
  const plain = await byId(ctx, 'erp_stock_movement_line', movementLines, ['stock_movement', 'base_quantity']);
  const movements = await byId(ctx, 'erp_stock_movement', [...plain.values()].map((line) => line.stock_movement), ['status', 'movement_date']);
  const undone = new Map((await rowsNaming(ctx, 'erp_stock_movement', 'reverses', movements.keys(), ['reverses', 'movement_date'])).map((row) => [row.reverses, row.movement_date]));
  for (const { id, stock_movement, base_quantity } of plain.values()) {
    const { status, movement_date } = movements.get(stock_movement)!;
    if (status !== 'posted' && status !== 'reversed') continue;
    const quantity = whole(base_quantity);
    add({ movement_line: id }, movement_date, { moved: quantity, gone: quantity });
    if (undone.has(stock_movement)) add({ movement_line: id }, undone.get(stock_movement), { moved: -quantity, gone: -quantity });
  }
  const fields = ['order_line', 'movement_line', bill_field, 'base_quantity', 'price_only'];
  const billed = [
    ...(await rowsNaming(ctx, `${bill}_line`, 'order_line', orderLines, fields)), ...(await rowsNaming(ctx, `${bill}_line`, 'movement_line', movementLines, fields)),
  ].filter((line) => !line.price_only);
  const bills = await rowsById(ctx, bill, billed.map((line) => line[bill_field]), ['status', 'kind', 'bill_date']);
  for (const line of billed) {
    const { status, kind, bill_date } = bills.get(line[bill_field])!;
    if (status === 'draft') continue;
    add(line, bill_date, { billed: whole(line.base_quantity ?? 0) * (kind === 'credit' ? -1 : 1) * (status === 'reversal' ? -1 : 1) });
  }
  return new Map([...days].map(([key, changes]) => [key, [...changes].map(([date, change]) => ({ date, ...change })).sort((a, b) => (a.date < b.date ? -1 : 1))]));
};

/**
 * The state at the end of each day from `date` on, with `more` on it: the first is `date` itself, then every later day on which something happened. The last one is how it stands today.
 */
export const daysFrom = (days: GoodsDay[] | undefined, date: string, more: { moved?: number; billed?: number } = {}): GoodsDay[] => {
  const state = { moved: more.moved ?? 0, gone: more.moved ?? 0, billed: more.billed ?? 0 };
  const found: GoodsDay[] = [{ date, ...state }];
  for (const day of days ?? []) {
    for (const field of ['moved', 'gone', 'billed'] as const) state[field] += day[field];
    if (day.date > date) found.push({ date: day.date, ...state });
    else found[0] = { date, ...state };
  }
  return found;
};

/**
 * The last day on which something is so, by the states of `daysFrom` or others like them, each of which holds until the day before the next: from the day after on, a document is possible that is
 * refused because of it. It is `today` when it still is so, and undefined when it is so on none of these days.
 */
export const lastDayOn = <State extends { date: string }>(states: State[], isSo: (state: State) => boolean, today: string): string | undefined => {
  const last = states.map(isSo).lastIndexOf(true);
  if (last < 0) return undefined;
  return last === states.length - 1 ? today : new Date(Date.parse(states[last + 1].date) - 86_400_000).toISOString().slice(0, 10);
};
