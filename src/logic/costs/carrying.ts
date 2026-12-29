import type { Ctx } from '../context.js';
import { usesItsOwn, type Making } from './circles.js';
import { FOR_ORDERS, makingsOf, ordersBehind } from './order-making.js';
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
export interface Judge {
  /** Whether the order used what it had made, by what is dated through that day: then it is not settled. */
  keeps(order: string, on: string): boolean;
  /** Every day on which that can change. */
  days: string[];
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

/** The items that were made from the product and from which it was made, itself among them: what goes round. Nothing when it does not. */
export const goesRound = ({ into }: Carrying, product: string) => {
  const reached = new Set<string>();
  for (let items = [product]; items.length;) items = items.flatMap((item) => [...(into.get(item) ?? [])].filter((one) => !reached.has(one) && reached.add(one)));
  if (!reached.has(product)) return new Set<string>();
  const round = new Set([product]);
  for (let more = true; more;) {
    more = false;
    for (const item of reached) if (!round.has(item) && [...(into.get(item) ?? [])].some((one) => round.has(one))) more = Boolean(round.add(item));
  }
  return round;
};

/** What decides for this order, or nothing when it cannot have used what it had made. */
export const judgeOf = async (ctx: Ctx, carrying: Carrying, order: Making): Promise<Judge | null> => {
  const later = usedLater(order);
  const round = later.size ? goesRound(carrying, order.product) : later;
  if (![...later].some((item) => round.has(item))) return null;
  // An item that only becomes itself goes through no other order.
  if (round.size === 1) return judge([order]);
  const key = [...round].sort().join(' ');
  if (!carrying.judges.has(key)) {
    const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', round, ['source_object', 'source_record'], { source_object: { $in: [...FOR_ORDERS] }, quantity: { $lt: 0 }, reverses: null });
    const orders = await rowsBy(ctx, 'erp_work_order', 'id', new Set((await ordersBehind(ctx, rows)).values()), ['product']);
    carrying.judges.set(key, judge([...(await makingsOf(ctx, orders.filter(({ product }) => round.has(product)).map(({ id }) => id))).values()].map(({ making }) => making)));
  }
  return carrying.judges.get(key)!;
};
const judge = (orders: Making[]): Judge => ({
  keeps: usesItsOwn(orders),
  days: [...new Set(orders.flatMap(({ made, used }) => [...made, ...used].flatMap(({ day, reversed }) => (reversed ? [day, reversed] : [day]))))].sort(),
});
