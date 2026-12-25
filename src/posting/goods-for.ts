import type { OrderLine, OrderObject, TakenOrder } from './orders.js';
import type { Lock } from './posting.js';
import type { Release } from './reserved.js';

/**
 * Goods that come in for somebody: rules 42 and 45 of docs/stages/02/design.md, and 126 and 128 of docs/stages/04/design.md. A purchase order line and a work order
 * can name the line of a sales order that they are for, or the material of a work order. What they bring in is reserved for it at once, and what goes back releases
 * it. The source text goes behind the posting routine and `ORDERS`. ⛔ Never copy it by hand.
 *
 * ```ts
 * const goodsFor = await takeGoodsFor(naming);                          // step 2: the orders of what these name, after those of the document itself
 * const meant = meantFor(goods, goodsFor, warehouse, today);
 * const reservations = toReserve(meant);                                // goods that come in, or `toRelease(meant)` for goods that go out again
 * await postRows({
 *   …, locks: locksOf(goods, warehouse), releases: toRelease(meant),    // the locks for goods that come in, the releases for goods that go out
 *   check: async () => writeReservations(reservations),                 // or `afterRelease(meant, releases)`, which is only known here
 * });
 * ```
 */
export interface GoodsFor {
  /** What these name, by id, with the order of each as it is now, or with that of `orders` once those are held. */
  readGoodsFor(naming: Naming[], orders?: Map<string, TakenOrder>): Promise<Map<string, NamedLine>>;
  /** The orders of what `readGoodsFor` answers, for `takeOrders`: in whatever state they are. */
  ordersOf(named: Map<string, NamedLine>): { object: OrderObject; ids: string[] }[];
  /**
   * The same, with the orders held in whatever state they are: sales orders, then work orders. One that somebody has just deleted is not in the answer, and the
   * goods are for nobody then. `also` are orders that somebody else needs held, because those of one kind are taken together, by id.
   */
  takeGoodsFor(naming: Naming[], also?: { object: OrderObject; ids: string[]; states?: string[] }[]): Promise<Map<string, NamedLine>>;
  /**
   * The goods that are for a line or a material, each with that as it is now: of the same item, and moved in its warehouse. What has expired or is
   * blocked is not among them, because it is neither reserved nor given back (rule 215 of docs/stages/06-quality/design.md).
   */
  meantFor(goods: Goods[], named: Map<string, NamedLine>, warehouse: string, today: string): MeantFor[];
  /** Rule 45: the places of these goods, which who reserves has to hold. For `createMissingBalances` and `postRows`. */
  locksOf(goods: Goods[], warehouse: string): Lock[];
  /** Rule 45: the new reservation of each line that gets more. Only a confirmed sales order and a released work order take any. */
  toReserve(meant: MeantFor[]): Reservation[];
  /**
   * Rule 42, for goods that go out again: the most each line may give back, in the document's order. `postRows` lowers it to what it needs, so call
   * `afterRelease` in its `check`.
   */
  toRelease(meant: MeantFor[]): Release[];
  /** What the lines have reserved when the posting has taken what it needs. */
  afterRelease(meant: MeantFor[], releases: Release[]): Reservation[];
  writeReservations(reservations: Reservation[]): Promise<void>;
}

/** What says who goods are for: a purchase order line, or a work order. */
export interface Naming {
  sales_order_line?: string | null;
  work_order_material?: string | null;
}
/** What it names, the object that is in, and its order. */
export type NamedLine = Pick<OrderLine, 'id' | 'item' | 'warehouse' | 'reserved_quantity'> & { object: string; order: TakenOrder };

/** What a document moves in stock, of one item. */
export interface Goods {
  /** The purchase order line or the work order that brings it, with the item and its base unit. */
  source: Naming & { item: string; base_unit: string };
  /** The record of its batch, if it has one. */
  batch: Record<string, unknown> | null;
  /** In the base unit, as a whole number above zero. */
  quantity: number;
}
export interface MeantFor extends Goods {
  line: NamedLine;
}
/** `reserved` is a whole number. */
export interface Reservation {
  object: string;
  id: string;
  reserved: number;
}

export const GOODS_FOR = `
const NAMED = {
  sales_order_line: { object: 'erp_sales_order_line', of: 'sales_order', waits: 'confirmed' },
  work_order_material: { object: 'erp_work_order_material', of: 'work_order', waits: 'released' },
};
const readGoodsFor = async (naming, orders) => {
  const found = new Map();
  for (const [link, { object, of }] of Object.entries(NAMED)) {
    const lines = [...(await byId(object, naming.map((one) => one[link]))).values()];
    const theirs = orders || (await byId('erp_' + of, lines.map((line) => line[of])));
    // Without the order that somebody has deleted between the two reads.
    for (const line of lines) if (theirs.has(line[of])) found.set(line.id, { ...line, object, link, order: theirs.get(line[of]) });
  }
  return found;
};
const ordersOf = (named) => Object.values(NAMED).map(({ object, of }) => (
  { object: 'erp_' + of, ids: [...named.values()].filter((line) => line.object === object).map((line) => line[of]) }));
const takeGoodsFor = async (naming, also = []) => {
  for (let tries = 1; ; tries++) {
    const found = await readGoodsFor(naming);
    if (!found.size && !also.length) return found;
    try {
      return await readGoodsFor(naming, await takeOrders([...ordersOf(found), ...also]));
    } catch (refusal) {
      // A draft order that somebody has just deleted. The next look finds its lines no more, and the goods are for nobody.
      if (!refusal || refusal.code !== 'DOCUMENT_NOT_FOUND' || tries === 10) throw refusal;
    }
  }
};
const isFor = (source) => source.sales_order_line || source.work_order_material;
const meantFor = (goods, named, warehouse, today) => goods.flatMap((some) => {
  const line = named.get(isFor(some.source));
  if (!line || line.item !== some.source.item || line.warehouse !== warehouse) return [];
  const { expires_on, blocked_since } = some.batch || {};
  return blocked_since || (expires_on && String(expires_on).slice(0, 10) < today) ? [] : [{ ...some, line }];
});
const locksOf = (goods, warehouse) => goods.filter(({ source }) => isFor(source)).map(({ source: { item, base_unit } }) => ({ item, warehouse, unit: base_unit }));
const reservedOf = (line) => whole(line.reserved_quantity || 0);
const reservationsOf = (meant, counts) => {
  const lines = new Map(meant.map(({ line }) => [line.id, line]));
  return [...counts].map(([id, reserved]) => ({ object: lines.get(id).object, id, reserved }));
};
const toReserve = (meant) => {
  const counts = new Map();
  for (const { line, quantity } of meant) {
    if (line.order.status !== NAMED[line.link].waits) continue;
    const reserved = counts.get(line.id) ?? reservedOf(line);
    const wanted = line.link === 'sales_order_line' ? openOn(line, line.order) : whole(line.still_needed_quantity || 0);
    const more = Math.min(quantity, wanted - reserved);
    if (more > 0) counts.set(line.id, reserved + more);
  }
  return reservationsOf(meant, counts);
};
const toRelease = (meant) => {
  const left = new Map(meant.map(({ line }) => [line.id, reservedOf(line)]));
  return meant.map(({ line: { id, item, warehouse }, quantity }) => {
    const most = Math.min(quantity, left.get(id));
    left.set(id, left.get(id) - most);
    return { item, warehouse, order_line: id, quantity: most, if_needed: true };
  });
};
const afterRelease = (meant, releases) => {
  const lines = new Map(meant.map(({ line }) => [line.id, line]));
  const counts = new Map();
  for (const { order_line, quantity } of releases) if (quantity > 0) counts.set(order_line, (counts.get(order_line) ?? reservedOf(lines.get(order_line))) - quantity);
  return reservationsOf(meant, counts);
};
const writeReservations = async (reservations) => {
  for (const { object, id, reserved } of reservations) await ctx.api.object(object).update({ id, reserved_quantity: fromWhole(reserved) });
};
`;
