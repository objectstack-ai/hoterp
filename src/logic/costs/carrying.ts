import type { Ctx } from '../context.js';
import { usesItsOwn, type Making, type Turning } from './circles.js';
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
}
interface Judge {
  /** The documents of these orders. Null until somebody asks. */
  documents: Making[] | null;
  /** The reports that are left out below, because the job has not met them yet. */
  without: string;
  /** Whether each of them used what it had made. */
  orders: ReturnType<typeof usesItsOwn> | null;
  /** Those that the job has worked out and for which it can hold. */
  others: string[] | null;
}
export const newCarrying = (): Carrying => ({ into: new Map(), judges: new Map() });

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
    for (const item of asked) into.set(item, new Set());
    for (const { item, product } of await rowsBy(ctx, 'erp_item_made_from', 'item', asked, ['item', 'product'])) into.get(item)!.add(product);
    items = new Set(asked.flatMap((item) => [...into.get(item)!].filter((product) => !into.has(product))));
  }
};

/** What was made from this item, and from that, and so on. */
const madeOf = ({ into }: Carrying, item: string) => {
  const reached = new Set<string>();
  for (let items = [item]; items.length;) items = items.flatMap((one) => [...(into.get(one) ?? [])].flatMap((product) => (!reached.has(product) ? [...reached.add(product)].slice(-1) : [])));
  return reached;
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
 * is asked by then, so the same list means the same answer.
 *
 * `not_met`: the reports that have made nothing yet for what is worked out now (rule 130). The order's own count: they get their cost before its Finish is settled.
 */
export const judgeOf = async (ctx: Ctx, carrying: Carrying, order: Making, not_met: Unsettled[]): Promise<{ turnings: Turning[]; others: string[] }> => {
  const round = goesRound(carrying, order.product);
  const later = new Set([...usedLater(order)].filter((item) => round.has(item)));
  // An item that only becomes itself goes through no other order.
  if (round.size <= 1) return { turnings: later.size ? usesItsOwn([order]).turnings(order.id) : [], others: [] };
  if (!later.size && !order.used.some(({ item }) => round.has(item))) return { turnings: [], others: [] };
  const key = [...round].sort().join(' ');
  const found = carrying.judges.get(key) ?? carrying.judges.set(key, { documents: null, without: '', orders: null, others: null }).get(key)!;
  const left_out = new Set(not_met.filter((some) => !some.reversed && some.order !== order.id).map(({ row }) => row));
  const without = [...left_out].sort().join(' ');
  if (found.without !== without) Object.assign(found, { without, orders: null, others: null });
  const judge = async () => {
    if (!found.documents) {
      const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', round, ['source_object', 'source_record'], { source_object: { $in: [...FOR_ORDERS] }, quantity: { $lt: 0 }, reverses: null });
      const orders = await rowsBy(ctx, 'erp_work_order', 'id', new Set((await ordersBehind(ctx, rows)).values()), ['product']);
      found.documents = [...(await makingsOf(ctx, orders.filter(({ product }) => round.has(product)).map(({ id }) => id))).values()].map(({ making }) => making);
    }
    return (found.orders ??= usesItsOwn(found.documents.map((one) => ({ ...one, made: one.made.filter(({ row }) => !left_out.has(row)) }))));
  };
  if (!found.others) {
    const seen = await rowsBy(ctx, 'erp_work_order_cost', 'item', round, ['work_order'], { used_later: true });
    const orders = seen.length ? await judge() : null;
    found.others = seen.map(({ work_order }) => work_order).filter((id) => orders!.could(id));
  }
  return { turnings: later.size ? (await judge()).turnings(order.id) : [], others: found.others };
};
