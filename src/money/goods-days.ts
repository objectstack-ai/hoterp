import type { Side } from '../objects/money.js';

/**
 * What of goods lines had been delivered and billed by which day: rules 40, 52, 58 and 59 of docs/stages/03/design.md. The source text goes behind the posting routine, whose functions it uses.
 * ⛔ Never copy it by hand. Call it after the orders and movements of the lines are held, or the days change meanwhile.
 */
export interface GoodsDays {
  /**
   * Every day on which something of these goods lines moved or was billed, by `goodsKey` and earliest first, in the base unit as whole numbers. Documents that were reversed count on their
   * day, and their reversals the other way round on theirs. Drafts do not count.
   */
  goodsByDay(goods: { orderLines: string[]; movementLines: string[] }): Promise<Map<string, GoodsDay[]>>;
  /** The key of the goods that a line of a bill names, or null for a line without goods. */
  goodsKey(line: Record<string, unknown>): string | null;
  /**
   * The state at the end of each day from `date` on, with `more` on it: the first is `date` itself, then every later day on which something happened. The last one is how it stands today.
   */
  daysFrom(days: GoodsDay[] | undefined, date: string, more?: { moved?: number; billed?: number }): GoodsDay[];
  /**
   * The last day on which something is so, by the states of `daysFrom` or others like them, each of which holds until the day before the next: from the day after on, a document is possible that
   * is refused because of it. It is `today` when it still is so, and undefined when it is so on none of these days.
   */
  lastDayOn<State extends { date: string }>(states: State[], isSo: (state: State) => boolean, today: string): string | undefined;
}
export interface GoodsDay {
  date: string;
  /** Net: what came back is taken off. */
  moved: number;
  /** All that went out, whatever came back. */
  gone: number;
  billed: number;
}

const SIDES = {
  sales: { order_line: 'erp_sales_order_line', bill: 'erp_sales_bill', bill_field: 'sales_bill', document: 'erp_delivery', field: 'delivery', date: 'delivery_date' },
  purchase: { order_line: 'erp_purchase_order_line', bill: 'erp_purchase_bill', bill_field: 'purchase_bill', document: 'erp_purchase_receipt', field: 'purchase_receipt', date: 'receipt_date' },
} satisfies Record<Side, unknown>;

/** `rowsNaming(object, field, ids, fields)`: every row whose `field` names one of these records. Behind the posting routine; part of `goodsDays`. */
export const ROWS_NAMING = `
const rowsNaming = async (object, field, ids, fields) => {
  const found = [];
  for (const some of inChunks([...new Set(ids)], 100))
    for (let page; !page || page.length === 2000; ) {
      const after = page ? { id: { $gt: page[page.length - 1].id } } : {};
      page = await ctx.api.object(object).find({ where: { [field]: { $in: some }, ...after }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000 });
      found.push(...page);
    }
  return found;
};
`;

/** Part of `goodsDays`. It needs nothing, so a body that counts something else by days takes it alone. */
export const LAST_DAY = `
const lastDayOn = (states, isSo, today) => {
  const last = states.map(isSo).lastIndexOf(true);
  if (last < 0) return undefined;
  return last === states.length - 1 ? today : new Date(Date.parse(states[last + 1].date) - 86_400_000).toISOString().slice(0, 10);
};
`;

export const goodsDays = (side: Side) => `${ROWS_NAMING}${LAST_DAY}
const DAYS_OF = ${JSON.stringify(SIDES[side])};
const goodsKey = ({ order_line, movement_line }) => (order_line ? 'order ' + order_line : movement_line ? 'movement ' + movement_line : null);
const goodsByDay = async ({ orderLines, movementLines }) => {
  const days = new Map();
  const add = (key, date, change) => {
    if (!days.has(key)) days.set(key, new Map());
    const day = String(date).slice(0, 10);
    const sum = days.get(key).get(day) || { moved: 0, gone: 0, billed: 0 };
    for (const field of Object.keys(change)) sum[field] += change[field];
    days.get(key).set(day, sum);
  };
  const lines = await rowsNaming(DAYS_OF.document + '_line', 'order_line', orderLines, ['order_line', DAYS_OF.field, 'base_quantity']);
  const documents = await byId(DAYS_OF.document, lines.map((line) => line[DAYS_OF.field]), ['status', 'kind', DAYS_OF.date]);
  for (const line of lines) {
    const { status, kind, [DAYS_OF.date]: date } = documents.get(line[DAYS_OF.field]);
    if (status === 'draft') continue;
    const quantity = whole(line.base_quantity) * (status === 'reversal' ? -1 : 1);
    add(goodsKey(line), date, kind === 'return' ? { moved: -quantity } : { moved: quantity, gone: quantity });
  }
  const plain = await byId('erp_stock_movement_line', movementLines, ['stock_movement', 'base_quantity']);
  const movements = await byId('erp_stock_movement', [...plain.values()].map((line) => line.stock_movement), ['status', 'movement_date']);
  const undone = new Map((await rowsNaming('erp_stock_movement', 'reverses', [...movements.keys()], ['reverses', 'movement_date'])).map((row) => [row.reverses, row.movement_date]));
  for (const { id, stock_movement, base_quantity } of plain.values()) {
    const { status, movement_date } = movements.get(stock_movement);
    if (status !== 'posted' && status !== 'reversed') continue;
    const quantity = whole(base_quantity);
    add(goodsKey({ movement_line: id }), movement_date, { moved: quantity, gone: quantity });
    if (undone.has(stock_movement)) add(goodsKey({ movement_line: id }), undone.get(stock_movement), { moved: -quantity, gone: -quantity });
  }
  const fields = ['order_line', 'movement_line', DAYS_OF.bill_field, 'base_quantity', 'price_only'];
  const billed = [
    ...(await rowsNaming(DAYS_OF.bill + '_line', 'order_line', orderLines, fields)), ...(await rowsNaming(DAYS_OF.bill + '_line', 'movement_line', movementLines, fields)),
  ].filter((line) => !line.price_only);
  const bills = await byId(DAYS_OF.bill, billed.map((line) => line[DAYS_OF.bill_field]), ['status', 'kind', 'bill_date']);
  for (const line of billed) {
    const { status, kind, bill_date } = bills.get(line[DAYS_OF.bill_field]);
    if (status === 'draft') continue;
    add(goodsKey(line), bill_date, { billed: whole(line.base_quantity ?? 0) * (kind === 'credit' ? -1 : 1) * (status === 'reversal' ? -1 : 1) });
  }
  return new Map([...days].map(([key, changes]) => [key, [...changes].map(([date, change]) => ({ date, ...change })).sort((a, b) => (a.date < b.date ? -1 : 1))]));
};
const daysFrom = (days, date, more = {}) => {
  const state = { date, moved: more.moved ?? 0, gone: more.moved ?? 0, billed: more.billed ?? 0 };
  const found = [{ ...state }];
  for (const day of days ?? []) {
    for (const field of ['moved', 'gone', 'billed']) state[field] += day[field];
    if (day.date > date) found.push({ ...state, date: day.date });
    else Object.assign(found[0], { ...state, date });
  }
  return found;
};
`;
