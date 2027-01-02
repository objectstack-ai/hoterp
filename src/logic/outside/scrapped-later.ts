import type { AppRecord } from '@objectstack/spec/data';
import { holdForMove, takeAtMove } from '../blanket/taken.js';
import type { Ctx } from '../context.js';
import { moveOrderLines, writeOrderLines, writeProgress } from '../goods/moving.js';
import { orderLines, takeOrders } from '../goods/orders.js';
import type { Operation, WorkOrder } from '../production/work-orders.js';
import { inDecimals, mostFor, whole } from '../quantities.js';
import { requestedOfClosed, writeRequested } from '../requests/requests.js';
import { writeOnOrder } from './ordering.js';

/**
 * Rule 213 of docs/stages/06-quality/design.md, for pieces that a supplier has worked on: those that *Scrap* finds bad at their operation are scrapped pieces of their receipt line too, and
 * *Take Back* undoes it. So a bad piece is paid or not whether it was seen at the door or by the inspector. The callers are in src/logic/quality/workshop. In the order of writes: the
 * report; `takeReceived`; the work order and what follows it; and `write` in `check` of the posting routine.
 *
 * ```ts
 * const received = await takeReceived(ctx, hold);
 * …
 * await movePieces(ctx, held, hold, { …, received: received && { ...received, delivered: -quantity } });
 * ```
 */

/** What changes with the pieces on their purchase order, once it is held. */
export interface Received {
  /** Whether *delivered* follows. Where scrapped pieces are paid it stays, and so it does on any day. */
  counts: boolean;
  /** Holds the blanket order whose *taken* follows, after the work order and before the hold: *Order of writes*. */
  holdBlanket(): Promise<void>;
  /** Refuses more than the order allows (rule 35), before anything is written. `delivered` is a whole number, below zero when pieces are scrapped. */
  check(delivered: number): void;
  /** With the numbers of the operation as they are by then, *delivered* and *open* of the line and what follows from them, and *on order* (rule 278). */
  write(delivered: number, work: { order: WorkOrder; operations: Operation[] }): Promise<void>;
}

/** Holds the purchase order that these pieces were received for, which has to be confirmed or closed. Null when the workshop made them. */
export const takeReceived = async (ctx: Ctx, { source_record }: Pick<AppRecord<'erp_hold'>, 'source_record'>): Promise<Received | null> => {
  const report = await ctx.api.object('erp_production_report').findOne({ where: { id: source_record! } });
  if (!report?.receipt_line) return null;
  const received = (await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: report.receipt_line } }))!;
  const read = () => orderLines(ctx, 'erp_purchase_order_line', [received.order_line]);
  const [{ purchase_order: id }] = (await read()).values();
  const orders = await takeOrders(ctx, [{ object: 'erp_purchase_order', ids: [id], states: ['confirmed', 'closed'] }]);
  const order = orders.get(id)!;
  if (!order.ready) throw { code: 'ORDER_NOT_READY', reason: 'pieces', params: { order: order.order_number } };
  const named = await read();
  const [line] = named.values();
  if (line.scrapped_is_paid) return { counts: false, async holdBlanket() {}, check() {}, async write() {} };
  const requested = await requestedOfClosed(ctx, named, orders);
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }))!;
  return {
    counts: true,
    holdBlanket: () => holdForMove(ctx, 'erp_purchase_order', order, line),
    check(delivered) {
      const most = mostFor(whole(line.ordered_quantity), item.may_exceed_percent, item);
      const then = whole(line.delivered_quantity) - whole(line.to_replace_quantity) + delivered;
      const inWords = (count: number) => inDecimals(count, Number(item.decimals));
      if (delivered > 0 && then > most) throw { code: 'MORE_THAN_ORDERED', reason: 'taken_back', params: { order: order.order_number, item: item.code, delivered: inWords(then), rest: inWords(most) } };
    },
    async write(delivered, { order: work, operations }) {
      const moved = moveOrderLines([{ line_number: line.line_number, order_line: line, order, item, delivered, returned: 0, to_replace: 0 }], null);
      const blankets = await takeAtMove(ctx, 'erp_purchase_order', orders, moved);
      await writeOrderLines(ctx, 'erp_purchase_order_line', moved);
      await blankets.write();
      await writeRequested(ctx, requested);
      await writeProgress(ctx, 'erp_purchase_order', [order]);
      await writeOnOrder(ctx, { named: new Set([report.operation]), orders: new Map([[work.id, work]]), operations: new Map(operations.map((one) => [one.id, one])) });
    },
  };
};
