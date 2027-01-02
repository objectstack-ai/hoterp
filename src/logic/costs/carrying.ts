import type { Ctx } from '../context.js';
import { usesItsOwn, type Making, type Turning } from './circles.js';
import { asMakings, CONVERSION } from './lines-of-conversions.js';
import { FOR_ORDERS, makingsOf, ordersBehind, type Unsettled } from './order-making.js';
import { rowsBy } from './reading.js';

/**
 * Rule 131 of docs/stages/04/design.md, *How the job finds such orders*. `erp_item_made_from` says which items were ever used to make which others, so that the documents of others are read only for an order that used an item
 * on a later day than that of its first report into which its product can have gone. The documents decide.
 */
export interface Carrying {
  /** By item, what was ever made from it, as far as it was asked for. */
  into: Map<string, Set<string>>;
  /** By the items of a circle, the orders in it. */
  judges: Map<string, Judge>;
  /** The orders that were judged while there were reports that the job had not met yet, with what came of it: to be judged once more when it has met more of them. */
  early: Map<string, Early>;
}
interface Early {
  product: string;
  judge: Judge;
  turnings: Turning[];
}
interface Judge {
  /** Whether each of them used what it had made. Null until somebody asks. */
  orders: ReturnType<typeof usesItsOwn> | null;
  /** Those that the job has worked out and for which it can hold. */
  others: string[] | null;
}
export const newCarrying = (): Carrying => ({ into: new Map(), judges: new Map(), early: new Map() });

const taken = ({ used }: Making) => used.filter(({ quantity }) => quantity < 0n);
const firstMade = ({ made }: Making) => made.map(({ day }) => day).sort()[0];
/** The items that it used on a later day than that of its first report, whether they were brought back or not. */
export const usedLater = (order: Making) => {
  const first = firstMade(order);
  return new Set(first ? taken(order).filter(({ day }) => day > first).map(({ item }) => item) : []);
};

/** Adds what these orders were made from, and reads into what their products can have gone. */
export const keepMadeFrom = async (ctx: Ctx, { into }: Carrying, orders: Making[], organization_id: string | null | undefined) => {
  const MadeFrom = ctx.api.object('erp_item_made_from');
  const made = orders.filter((order) => order.made.length);
  const pairs = new Map(made.flatMap((order) => taken(order).map(({ item }) => [`${item} ${order.product}`, { item, product: order.product }] as const)));
  for (const { item, product } of await rowsBy(ctx, 'erp_item_made_from', 'product', made.map(({ product }) => product), ['item', 'product'])) pairs.delete(`${item} ${product}`);
  for (const pair of pairs.values()) {
    await MadeFrom.insert({ ...pair, ...(organization_id && { organization_id }) });
    into.get(pair.item)?.add(pair.product);
  }
  await readInto(ctx, into, new Set(made.map(({ product }) => product)));
};
/** Reads what was ever made from these items, and from that, and so on. */
export const readInto = async (ctx: Ctx, into: Carrying['into'], from: Set<string>) => {
  for (let items = from; items.size;) {
    const asked = [...items].filter((item) => !into.has(item));
    const rows = await rowsBy(ctx, 'erp_item_made_from', 'item', asked, ['item', 'product']);
    for (const item of asked) into.set(item, new Set()); // ⛔ Only now: a read that fails is tried again
    for (const { item, product } of rows) into.get(item)!.add(product);
    items = new Set(asked.flatMap((item) => [...into.get(item)!].filter((product) => !into.has(product))));
  }
};

/** What was made from this item, and from that, and so on. */
const madeOf = ({ into }: Carrying, item: string) => {
  const reached = new Set<string>();
  for (let items = [item]; items.length;) items = items.flatMap((one) => [...(into.get(one) ?? [])].flatMap((product) => (!reached.has(product) ? [...reached.add(product)].slice(-1) : [])));
  return reached;
};
/** These items and all that was ever made from them, and from that, and so on. */
export const madeFrom = async (ctx: Ctx, carrying: Carrying, items: Set<string>) => {
  await readInto(ctx, carrying.into, items);
  return new Set([...items].flatMap((item) => [item, ...madeOf(carrying, item)]));
};
/** The items that were made from the product and from which it was made, itself among them: what goes round. Nothing when it does not. */
const goesRound = (carrying: Carrying, product: string) => {
  const reached = madeOf(carrying, product);
  if (!reached.has(product)) return new Set<string>();
  const round = new Set([product]);
  for (let more = true; more;) {
    more = false;
    for (const item of reached) if (!round.has(item) && [...(carrying.into.get(item) ?? [])].some((one) => round.has(one))) more = Boolean(round.add(item));
  }
  return round;
};
/**
 * Who decides whether this order used what it had made: nobody when, by the pairs, it cannot have. And the other orders for which this one can decide it, and that the job has worked out already. Every document that is posted
 * is asked by then, so the same list means the same answer and is worked out once in a run.
 *
 * `not_met`: the reports that have made nothing yet for what is worked out now (rule 130). The order's own count: they get their cost before its Finish is settled.
 */
export const judgeOf = async (ctx: Ctx, carrying: Carrying, order: Making, not_met: Unsettled[]): Promise<{ turnings: Turning[]; others: string[] }> => {
  const round = goesRound(carrying, order.product);
  const later = new Set([...usedLater(order)].filter((item) => round.has(item)));
  // An item that only becomes itself goes through no other order.
  if (round.size <= 1) return { turnings: later.size ? usesItsOwn([order]).turnings(order.id) : [], others: [] };
  if (!later.size && !order.used.some(({ item }) => round.has(item))) return { turnings: [], others: [] };
  const key = keyOf(round);
  // A circle that has grown takes the place of the one before, which nobody asks for any more.
  if (!carrying.judges.has(key)) for (const [old, judge] of carrying.judges) if (round.has(old.split(' ')[0])) judge.orders = null, carrying.judges.delete(old);
  const found = carrying.judges.get(key) ?? carrying.judges.set(key, { orders: null, others: null }).get(key)!;
  const left_out = leftOutFor(order.id, not_met);
  const judge = async () => {
    if (!found.orders) {
      const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', round, ['source_object', 'source_record'], { source_object: { $in: [...FOR_ORDERS] }, quantity: { $lt: 0 }, reverses: null });
      const orders = await rowsBy(ctx, 'erp_work_order', 'id', new Set((await ordersBehind(ctx, rows)).values()), ['product']);
      const converted = await rowsBy(ctx, 'erp_stock_ledger', 'item', round, ['source_record'], { source_object: CONVERSION, quantity: { $gt: 0 }, reverses: null });
      found.orders = usesItsOwn([
        ...[...(await makingsOf(ctx, orders.filter(({ product }) => round.has(product)).map(({ id }) => id))).values()].map(({ making }) => making),
        // What a conversion in force brought in can carry the order as what an order made can.
        ...(converted.length ? await asMakings(ctx, new Set(converted.map(({ source_record }) => source_record))) : []),
      ]);
    }
    return found.orders;
  };
  if (!found.others) {
    const seen = await rowsBy(ctx, 'erp_work_order_cost', 'item', round, ['work_order'], { used_later: true });
    const orders = seen.length ? await judge() : null;
    found.others = seen.map(({ work_order }) => work_order).filter((id) => orders!.could(id));
  }
  const turnings = later.size ? (await judge()).turnings(order.id, left_out) : [];
  if (later.size && left_out.size) carrying.early.set(order.id, { product: order.product, judge: found, turnings });
  return { turnings, others: found.others };
};
const keyOf = (round: Set<string>) => [...round].sort().join(' ');
const leftOutFor = (order: string, not_met: Unsettled[]) => new Set(not_met.filter((some) => !some.reversed && some.order !== order).map(({ row }) => row));
const same = (some: Turning[], others: Turning[]) => some.length === others.length && some.every(({ day, keeps }, i) => day === others[i].day && keeps === others[i].keeps);

/** The orders that were judged early and of which the answer is another one now that the job has met more reports. It reads nothing. When all are met, every one of them. */
export const judgedAnew = (carrying: Carrying, not_met: Unsettled[]): string[] => {
  const keys = new Map<string, string>();
  const keyFor = (product: string) => keys.get(product) ?? keys.set(product, keyOf(goesRound(carrying, product))).get(product)!;
  const anew = [...carrying.early].filter(([id, { product, judge, turnings }]) => {
    if (!not_met.length || carrying.judges.get(keyFor(product)) !== judge || !judge.orders) return true;
    // More reports only let it hold for longer: what is as it will be with all of them stays.
    return !same(turnings, judge.orders.turnings(id)) && !same(turnings, judge.orders.turnings(id, leftOutFor(id, not_met)));
  }).map(([id]) => id);
  for (const id of anew) carrying.early.delete(id);
  return anew;
};
