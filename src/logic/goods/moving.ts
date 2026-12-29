import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { toBillOn } from '../money/to-bill.js';
import { fromWhole, inDecimals, mostFor, whole } from '../quantities.js';
import { inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import type { Release } from '../stock/reserved.js';
import { writeAlike } from '../write-each.js';
import { billedOf, openOn, progressOf, type AnyOrder, type OrderLine, type OrderObject, type TakenOrder } from './orders.js';

/**
 * What a receipt, a delivery, a return and their reversals change on the orders: rules 33, 35, 40, 42, 44 and 45 of
 * docs/stages/02/design.md.
 *
 * ```ts
 * const moved = moveOrderLines(moves, warehouse);                       // rules 35 and 44, after the orders are taken
 * await postRows(ctx, {
 *   …, releases: releasesOf(moved),
 *   check: async () => { await writeOrderLines(ctx, object, moved); },  // step 5
 * });
 * await writeProgress(ctx, object, orders);
 * ```
 */

interface Move {
  /** The number of the document's line, for the refusal. */
  line_number: number;
  order_line: OrderLine;
  /** The order of that line, taken. */
  order: TakenOrder;
  /** The record of its item. */
  item: Pick<AppRecord<'erp_item'>, 'code' | 'decimals' | 'may_exceed_percent' | 'may_be_delivered_above_percent'>;
  /** In the base unit, as whole numbers. A reversal has them below zero. */
  delivered: number;
  returned: number;
  to_replace: number;
}

interface MovedOrderLine {
  order_line: OrderLine;
  /** The fields to write: the quantities, what is open then, and on a sales order the reservation, cut to what is open. */
  change: Partial<OrderLine>;
  /** What this takes off the reservation, as a whole number. */
  released: number;
}

/** What of their reservations these order lines use up or give back (rule 44), for `postRows({ releases })`. */
export const releasesOf = (moved: MovedOrderLine[]): Release[] =>
  moved.filter(({ released }) => released > 0).map(({ order_line: { id, item, warehouse }, released }) => (
    { item, warehouse: warehouse!, order_line: id, quantity: released }));

/** Step 5 of the *Order of writes*. Runs in the `check` of `postRows`. */
export const writeOrderLines = async (ctx: Ctx, object: `${OrderObject}_line`, moved: MovedOrderLine[]): Promise<void> => {
  const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || (a != null && b != null && Number(a) === Number(b));
  const changed = moved.filter(({ order_line, change }) => Object.entries(change).some(([field, value]) => !same(order_line[field as keyof OrderLine], value)));
  await writeAlike(ctx, object, changed.map(({ order_line: { id }, change }) => ({ id, values: change })));
};

/** How far these orders are delivered or received and billed, for their fields `delivered` and `billed`. Reads all their lines, so call it when those are written. */
export const writeProgress = async (ctx: Ctx, object: OrderObject, orders: Iterable<AnyOrder>): Promise<void> => {
  const field = object.slice(4);
  for (const some of inChunks([...orders], 10)) {
    // An order that is confirmed has at most 500 lines, and while it was a draft it may have got more.
    const lines = new Map(some.map(({ id }) => [id, [] as OrderLine[]]));
    let page: Row[] | undefined;
    do {
      page = await rowsOf(ctx, object + '_line').find({
        where: { [field]: { $in: some.map(({ id }) => id) }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', field, 'ordered_quantity', 'delivered_quantity', 'to_replace_quantity', 'returned_quantity', 'open_quantity', 'billed_quantity'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000,
      });
      for (const line of page as OrderLine[]) lines.get(line[field])!.push(line);
    } while (page!.length === 5000);
    for (const { id, delivered, billed } of some) {
      const progress = { delivered: progressOf(lines.get(id)!), billed: billedOf(lines.get(id)!) };
      if (progress.delivered !== delivered || progress.billed !== billed) await rowsOf(ctx, object).update({ id, ...progress });
    }
  }
};

/**
 * Works out the new quantities of the order lines. Lines of one document for the same order line are added up first. Refuses by rule 35 with
 * MORE_THAN_ORDERED, which names every order line that would get too much. `warehouse` is the document's. It writes nothing.
 */
export const moveOrderLines = (moves: Move[], warehouse: string | null): MovedOrderLine[] => {
  const sums = new Map<string, Omit<Move, 'line_number'> & { numbers: number[] }>();
  for (const { line_number, order_line, order, item, delivered, returned, to_replace } of moves) {
    if (!sums.has(order_line.id)) sums.set(order_line.id, { order_line, order, item, numbers: [], delivered: 0, returned: 0, to_replace: 0 });
    const sum = sums.get(order_line.id)!;
    sum.numbers.push(line_number);
    sum.delivered += delivered;
    sum.returned += returned;
    sum.to_replace += to_replace;
  }
  const tooMuch: Finding[] = [];
  const moved = [...sums.values()].map(({ order_line, order, item, numbers, delivered, returned, to_replace }) => {
    const change: Partial<OrderLine> = {
      delivered_quantity: fromWhole(whole(order_line.delivered_quantity) + delivered),
      returned_quantity: fromWhole(whole(order_line.returned_quantity) + returned),
      to_replace_quantity: fromWhole(whole(order_line.to_replace_quantity) + to_replace),
    };
    // Rule 35, when more is delivered or less is to be replaced.
    const gone = whole(order_line.delivered_quantity) - whole(order_line.to_replace_quantity);
    const purchase = 'purchase_order' in order_line;
    const most = mostFor(whole(order_line.ordered_quantity), purchase ? item.may_exceed_percent : item.may_be_delivered_above_percent, item);
    if ((delivered > 0 || to_replace < 0) && gone + delivered - to_replace > most) {
      const inWords = (count: number) => inDecimals(count, Number(item.decimals));
      const which = { line: numbers.join(', '), item: item.code, order: order.order_number };
      const ordered = inWords(whole(order_line.ordered_quantity));
      tooMuch.push(delivered > 0
        ? { reason: purchase ? 'received' : 'delivered', params: { ...which, ordered, quantity: inWords(delivered), delivered: inWords(gone), rest: inWords(Math.max(0, most - gone)) } }
        // A return is reversed. What the order had without it, and the most it may have.
        : { reason: 'replaced', params: { ...which, ordered, quantity: inWords(-to_replace), delivered: inWords(gone - to_replace), rest: inWords(most) } });
    }
    const open = openOn({ ...order_line, ...change }, order);
    change.open_quantity = fromWhole(open);
    Object.assign(change, toBillOn({ ...order_line, ...change }));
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
