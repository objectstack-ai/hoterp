import { ORDERS, type OrderLine, type OrderObject, type TakenOrder } from './orders.js';
import { ORDER_LINE_QUANTITY } from './quantities.js';
import type { Lock } from './posting.js';
import type { Release } from './reserved.js';

/**
 * What a receipt, a delivery, a return and their reversals change on the orders: rules 33, 35, 40, 42, 44 and 45 of
 * docs/stages/02/design.md. The source text has `ORDERS` in it and goes behind the posting routine. ⛔ Never copy it by hand.
 *
 * ```ts
 * const moved = moveOrderLines(moves, warehouse);                       // rules 35 and 44, after the orders are taken
 * const bought = boughtFor(goods, salesLines, warehouse, today);        // purchase side: the lines of sales orders these goods are for
 * const reservations = toReserve(bought, salesOrders);                  // rule 45, or `toRelease(bought)` for goods that go back: rule 42
 * await postRows({
 *   …, locks: locksOf(goods, warehouse), releases: releasesOf(moved),   // or what `toRelease` answers
 *   check: async () => {                                                // step 5
 *     await writeOrderLines(object, moved);
 *     await writeReservations(reservations);                          // or what `afterRelease` answers here
 *   },
 * });
 * await writeProgress(object, orders);
 * ```
 */
export interface Moving {
  /**
   * Works out the new quantities of the order lines. Lines of one document for the same order line are added up first. Refuses by rule 35 with
   * MORE_THAN_ORDERED, which names every order line that would get too much. `warehouse` is the document's. It writes nothing.
   */
  moveOrderLines(moves: Move[], warehouse: string | null): MovedOrderLine[];
  /** What of their reservations these order lines use up or give back (rule 44), for `postRows({ releases })`. */
  releasesOf(moved: MovedOrderLine[]): Release[];
  /** Step 5 of the *Order of writes*. Runs in the `check` of `postRows`. */
  writeOrderLines(object: `${OrderObject}_line`, moved: MovedOrderLine[]): Promise<void>;
  /**
   * The goods that were bought for a sales order line, each with that line as it is now: of the same item, and moved in its warehouse. What has
   * expired or is blocked is not among them, because it is neither reserved nor given back (rule 215 of docs/stages/06-quality/design.md). `salesLines` are the lines that the purchase order lines name.
   */
  boughtFor(goods: Goods[], salesLines: Map<string, OrderLine>, warehouse: string, today: string): BoughtFor[];
  /** Rule 45: the places of these goods, which who reserves has to hold. For `createMissingBalances` and `postRows`. */
  locksOf(goods: Goods[], warehouse: string): Lock[];
  /** Rule 45: the new reservations of the lines that get more, by id and as whole numbers. `orders` are those of the lines, taken. */
  toReserve(bought: BoughtFor[], orders: Map<string, TakenOrder>): Map<string, number>;
  /**
   * Rule 42, for goods that go back to a supplier: the most each line may give back, in the document's order. `postRows` lowers it to what it
   * needs, so call `afterRelease` in its `check`.
   */
  toRelease(bought: BoughtFor[]): Release[];
  /** What the lines have reserved when the posting has taken what it needs. */
  afterRelease(bought: BoughtFor[], releases: Release[]): Map<string, number>;
  writeReservations(reservations: Map<string, number>): Promise<void>;
  /** How far these orders are delivered or received, for their field `delivered`. Reads all their lines, so call it when those are written. */
  writeProgress(object: OrderObject, orders: Iterable<TakenOrder>): Promise<void>;
}

export interface Move {
  /** The number of the document's line, for the refusal. */
  line_number: number;
  order_line: OrderLine;
  /** The order of that line, taken. */
  order: TakenOrder;
  /** The record of its item. */
  item: Record<string, unknown>;
  /** In the base unit, as whole numbers. A reversal has them below zero. */
  delivered: number;
  returned: number;
  to_replace: number;
}

export interface MovedOrderLine {
  order_line: OrderLine;
  /** The fields to write: the quantities, what is open then, and on a sales order the reservation, cut to what is open. */
  change: Partial<OrderLine>;
  /** What this takes off the reservation, as a whole number. */
  released: number;
}

/** What a line of a receipt, of a return to a supplier or of their reversals moves in stock. */
export interface Goods {
  order_line: OrderLine;
  /** The record of its batch, if it has one. */
  batch: Record<string, unknown> | null;
  /** In the base unit, as a whole number above zero. */
  quantity: number;
}

export interface BoughtFor extends Goods {
  sales_line: OrderLine;
}

export const MOVING = `${ORDERS}${ORDER_LINE_QUANTITY}
const moveOrderLines = (moves, warehouse) => {
  const sums = new Map();
  for (const { line_number, order_line, order, item, delivered, returned, to_replace } of moves) {
    if (!sums.has(order_line.id)) sums.set(order_line.id, { order_line, order, item, numbers: [], delivered: 0, returned: 0, to_replace: 0 });
    const sum = sums.get(order_line.id);
    sum.numbers.push(line_number);
    sum.delivered += delivered;
    sum.returned += returned;
    sum.to_replace += to_replace;
  }
  const tooMuch = [];
  const moved = [...sums.values()].map(({ order_line, order, item, numbers, delivered, returned, to_replace }) => {
    const change = {
      delivered_quantity: fromWhole(whole(order_line.delivered_quantity) + delivered),
      returned_quantity: fromWhole(whole(order_line.returned_quantity) + returned),
      to_replace_quantity: fromWhole(whole(order_line.to_replace_quantity) + to_replace),
    };
    // Rule 35, when more is delivered or less is to be replaced.
    const gone = whole(order_line.delivered_quantity) - whole(order_line.to_replace_quantity);
    const most = mostFor(whole(order_line.ordered_quantity), item);
    if ((delivered > 0 || to_replace < 0) && gone + delivered - to_replace > most) {
      const inWords = (count) => inDecimals(count, Number(item.decimals));
      const purchase = 'purchase_order' in order_line;
      const which = { line: numbers.join(', '), item: item.code, order: order.order_number };
      const ordered = inWords(whole(order_line.ordered_quantity));
      tooMuch.push(delivered > 0
        ? { reason: purchase ? 'received' : 'delivered', params: { ...which, ordered, quantity: inWords(delivered), delivered: inWords(gone), rest: inWords(Math.max(0, most - gone)) } }
        // A return is reversed. What the order had without it, and the most it may have.
        : { reason: 'replaced', params: { ...which, ordered, quantity: inWords(-to_replace), delivered: inWords(gone - to_replace), rest: inWords(most) } });
    }
    const open = openOn({ ...order_line, ...change }, order);
    change.open_quantity = fromWhole(open);
    if (order_line.reserved_quantity === undefined) return { order_line, change, released: 0 };
    // Rule 44: what leaves the line's own warehouse is what was reserved for it, as far as that goes.
    const reserved = whole(order_line.reserved_quantity);
    const used = delivered > 0 && warehouse && warehouse === order_line.warehouse ? Math.min(delivered, reserved) : 0;
    const left = Math.min(reserved - used, open);
    change.reserved_quantity = fromWhole(left);
    return { order_line, change, released: reserved - left };
  });
  if (tooMuch.length) refuseAll('MORE_THAN_ORDERED', tooMuch);
  return moved;
};
const releasesOf = (moved) => moved.filter(({ released }) => released > 0).map(({ order_line: { id, item, warehouse }, released }) => (
  { item, warehouse, order_line: id, quantity: released }));
const writeOrderLines = async (object, moved) => {
  for (const { order_line, change } of moved) await ctx.api.object(object).update({ id: order_line.id, ...change });
};

const boughtFor = (goods, salesLines, warehouse, today) => goods.flatMap((some) => {
  const sales_line = salesLines.get(some.order_line.sales_order_line);
  if (!sales_line || sales_line.item !== some.order_line.item || sales_line.warehouse !== warehouse) return [];
  const { expires_on, blocked_since } = some.batch || {};
  return blocked_since || (expires_on && String(expires_on).slice(0, 10) < today) ? [] : [{ ...some, sales_line }];
});
const locksOf = (goods, warehouse) =>
  goods.filter(({ order_line }) => order_line.sales_order_line).map(({ order_line: { item, base_unit } }) => ({ item, warehouse, unit: base_unit }));
const toReserve = (bought, orders) => {
  const reservations = new Map();
  for (const { sales_line, quantity } of bought) {
    const order = orders.get(sales_line.sales_order);
    if (order.status !== 'confirmed') continue;
    const reserved = reservations.get(sales_line.id) ?? whole(sales_line.reserved_quantity);
    const more = Math.min(quantity, openOn(sales_line, order) - reserved);
    if (more > 0) reservations.set(sales_line.id, reserved + more);
  }
  return reservations;
};
const toRelease = (bought) => {
  const left = new Map(bought.map(({ sales_line }) => [sales_line.id, whole(sales_line.reserved_quantity)]));
  return bought.map(({ sales_line: { id, item, warehouse }, quantity }) => {
    const most = Math.min(quantity, left.get(id));
    left.set(id, left.get(id) - most);
    return { item, warehouse, order_line: id, quantity: most, if_needed: true };
  });
};
const afterRelease = (bought, releases) => {
  const lines = new Map(bought.map(({ sales_line }) => [sales_line.id, sales_line]));
  const reservations = new Map();
  for (const { order_line, quantity } of releases)
    if (quantity > 0) reservations.set(order_line, (reservations.get(order_line) ?? whole(lines.get(order_line).reserved_quantity)) - quantity);
  return reservations;
};
const writeReservations = async (reservations) => {
  for (const [id, reserved] of reservations) await ctx.api.object('erp_sales_order_line').update({ id, reserved_quantity: fromWhole(reserved) });
};

const writeProgress = async (object, orders) => {
  const field = object.slice(4);
  for (const some of inChunks([...orders], 10)) {
    // An order that is confirmed has at most 500 lines, and while it was a draft it may have got more.
    const lines = new Map(some.map(({ id }) => [id, []]));
    let page;
    do {
      page = await ctx.api.object(object + '_line').find({
        where: { [field]: { $in: some.map(({ id }) => id) }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', field, 'ordered_quantity', 'delivered_quantity', 'to_replace_quantity'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000,
      });
      for (const line of page) lines.get(line[field]).push(line);
    } while (page.length === 5000);
    for (const { id, delivered } of some) {
      const progress = progressOf(lines.get(id));
      if (progress !== delivered) await ctx.api.object(object).update({ id, delivered: progress });
    }
  }
};
`;
