import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { usesItsOwn, type Making, type Turning } from './circles.js';
import { FOR_ORDERS, makingsOf, ordersBehind } from './order-making.js';
import { rowsBy } from './reading.js';

/**
 * Rule 131 of docs/stages/04/design.md, *How the job finds such orders*. `erp_item_made_from` says which items were ever used to make which others, so that the documents of others are read only for an order that used an item
 * on a later day than that of its first report into which its product can have gone. The documents decide.
 */
export interface Carrying {
  /** By item, what was ever made from it, as far as it was asked for. */
  into: Map<string, Map<string, string>>;
  /** By the items of a circle, the orders in it. */
  judges: Map<string, Judge>;
}
interface Judge {
  /** Whether each of them used what it had made. Null until somebody asks. */
  orders: ReturnType<typeof usesItsOwn> | null;
  /** Those that the job has worked out and for which it can hold. */
  others: string[] | null;
}
export const newCarrying = (): Carrying => ({ into: new Map(), judges: new Map() });

const ALWAYS = '9999-12-31';
const taken = ({ used }: Making) => used.filter(({ quantity }) => quantity < 0n);
const firstMade = ({ made }: Making) => made.map(({ day }) => day).sort()[0];
/** The items that it used on a later day than that of its first report, whether they were brought back or not. */
export const usedLater = (order: Making) => {
  const first = firstMade(order);
  return new Set(first ? taken(order).filter(({ day }) => day > first).map(({ item }) => item) : []);
};

/** Adds what these orders were made from, each pair with the earliest day by which that was so, and reads into what their products can have gone. */
export const keepMadeFrom = async (ctx: Ctx, { into }: Carrying, orders: Making[], organization_id: string | null | undefined) => {
  const MadeFrom = ctx.api.object('erp_item_made_from');
  const made = orders.filter((order) => order.made.length);
  const pairs = new Map<string, { item: string; product: string; since: string }>();
  for (const order of made) {
    const first = firstMade(order)!;
    for (const { item, day } of taken(order)) {
      const [key, since] = [`${item} ${order.product}`, day > first ? day : first];
      if (!(pairs.get(key)?.since! <= since)) pairs.set(key, { item, product: order.product, since });
    }
  }
  for (const row of await rowsBy(ctx, 'erp_item_made_from', 'product', made.map(({ product }) => product), ['item', 'product', 'since'])) {
    const key = `${row.item} ${row.product}`;
    const pair = pairs.get(key);
    if (!pair) continue;
    pairs.delete(key);
    if (dayText(row.since) <= pair.since) continue;
    await MadeFrom.update({ since: pair.since }, { multi: true, where: { id: row.id } });
    into.get(pair.item)?.set(pair.product, pair.since);
  }
  for (const pair of pairs.values()) {
    await MadeFrom.insert({ ...pair, ...(organization_id && { organization_id }) });
    into.get(pair.item)?.set(pair.product, pair.since);
  }
  await readInto(ctx, into, new Set(made.map(({ product }) => product)));
};
/** Reads what was ever made from these items, and from that, and so on. */
export const readInto = async (ctx: Ctx, into: Carrying['into'], from: Set<string>) => {
  for (let items = from; items.size;) {
    const asked = [...items].filter((item) => !into.has(item));
    for (const item of asked) into.set(item, new Map());
    for (const { item, product, since } of await rowsBy(ctx, 'erp_item_made_from', 'item', asked, ['item', 'product', 'since'])) into.get(item)!.set(product, dayText(since));
    items = new Set(asked.flatMap((item) => [...into.get(item)!.keys()].filter((product) => !into.has(product))));
  }
};

/** What was made from this item by a day, and from that, and so on. */
const madeOf = ({ into }: Carrying, item: string, on: string) => {
  const reached = new Set<string>();
  for (let items = [item]; items.length;) items = items.flatMap((one) => [...(into.get(one) ?? [])].flatMap(([product, since]) => (since <= on && !reached.has(product) ? [...reached.add(product)].slice(-1) : [])));
  return reached;
};
/** The items that were made from the product and from which it was made, itself among them: what goes round. Nothing when it does not. */
const goesRound = (carrying: Carrying, product: string) => {
  const reached = madeOf(carrying, product, ALWAYS);
  if (!reached.has(product)) return new Set<string>();
  const round = new Set([product]);
  for (let more = true; more;) {
    more = false;
    for (const item of reached) if (!round.has(item) && [...(carrying.into.get(item) ?? new Map()).keys()].some((one) => round.has(one))) more = Boolean(round.add(item));
  }
  return round;
};
/** The first day by which one of these items can have been made from the product, by the pairs. */
const leadsTo = (carrying: Carrying, product: string, items: Set<string>, round: Set<string>) => {
  const days = [...new Set([...round].flatMap((item) => [...(carrying.into.get(item) ?? new Map<string, string>()).values()]))].sort();
  return days.find((day) => items.has(product) || [...madeOf(carrying, product, day)].some((item) => items.has(item)));
};

/**
 * Who decides whether this order used what it had made: nobody when, by the pairs, it cannot have. And the other orders for which this one can decide it, and that the job has worked out already. Every document that is posted
 * is asked by then, so the same list means the same answer and is worked out once in a run.
 */
export const judgeOf = async (ctx: Ctx, carrying: Carrying, order: Making): Promise<{ turnings: Turning[]; others: string[] }> => {
  const round = goesRound(carrying, order.product);
  const later = new Set([...usedLater(order)].filter((item) => round.has(item)));
  // An item that only becomes itself goes through no other order.
  if (round.size <= 1) return { turnings: later.size ? usesItsOwn([order]).turnings(order.id, '') : [], others: [] };
  if (!later.size && !order.used.some(({ item }) => round.has(item))) return { turnings: [], others: [] };
  const key = [...round].sort().join(' ');
  const found = carrying.judges.get(key) ?? carrying.judges.set(key, { orders: null, others: null }).get(key)!;
  const judge = async () => {
    if (!found.orders) {
      const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', round, ['source_object', 'source_record'], { source_object: { $in: [...FOR_ORDERS] }, quantity: { $lt: 0 }, reverses: null });
      const orders = await rowsBy(ctx, 'erp_work_order', 'id', new Set((await ordersBehind(ctx, rows)).values()), ['product']);
      found.orders = usesItsOwn([...(await makingsOf(ctx, orders.filter(({ product }) => round.has(product)).map(({ id }) => id))).values()].map(({ making }) => making));
    }
    return found.orders;
  };
  if (!found.others) {
    const seen = await rowsBy(ctx, 'erp_work_order_cost', 'item', round, ['work_order'], { used_later: true });
    const orders = seen.length ? await judge() : null;
    found.others = seen.map(({ work_order }) => work_order).filter((id) => orders!.could(id));
  }
  return { turnings: later.size ? (await judge()).turnings(order.id, leadsTo(carrying, order.product, later, round) ?? '') : [], others: found.others };
};
