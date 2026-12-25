import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { isFor, meantFor, reservedOf, takeGoodsFor, toReserve, writeReservations, type NamedLine, type Naming } from '../goods/goods-for.js';
import { orderLines, takeOrders, type OrderLine } from '../goods/orders.js';
import { fromWhole, whole } from '../quantities.js';
import type { Lock } from '../stock/posting.js';

/**
 * Goods that nobody could use and that become usable are reserved for the line of a sales order or the material of a work order they were bought for: rule 207 of
 * docs/stages/06-quality/design.md, by rule 45 and on its conditions of this moment. For Finish, *Good after All* and *Use as Is*.
 *
 * ```ts
 * const promised = await promisedTo(ctx, seen);                      // before the transaction: the inspection or the hold
 * await createMissingBalances(ctx, [], promised.locks);
 * await ctx.api.transaction(async () => {
 *   await takeSource(ctx, seen);                                    // 1.
 *   await promised.take();                                       // 2. its orders
 *   …                                                            //    inspections and holds
 *   await postRows(ctx, { …, locks: promised.locks, check: async () => { await promised.reserve(quantity); } });
 * }, { require: true });
 * ```
 */

/** An inspection or a hold. */
type Bought = OrderLine & Naming & { purchase_order: string; base_unit: string };
type Received = Pick<AppRecord<'erp_inspection'>, 'source_object' | 'source_line' | 'item' | 'warehouse' | 'unit' | 'batch'>;

export const promisedTo = async (ctx: Ctx, { source_object, source_line, item, warehouse, unit, batch }: Received): Promise<{
    /** The place where something may be reserved. Empty for goods that were bought for nobody. */
    locks: Lock[];
    /** Holds the purchase order and the sales order or work order behind the goods. */
    take(): Promise<void>;
    /** Reserves up to this quantity, in the base unit, and answers how much it was. Nothing of a batch that has expired or is blocked. */
    reserve(quantity: number): Promise<number>;
  }> => {
  const received = source_object === 'erp_purchase_receipt' ? await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: source_line! } }) : null;
  const bought = async () => (await orderLines(ctx, 'erp_purchase_order_line', [received!.order_line])).get(received!.order_line!) as Bought | undefined;
  const first = received && (await bought());
  if (!first || !isFor(first)) return { locks: [], take: async () => {}, reserve: async () => 0 };
  let order_line: Bought | undefined;
  let goodsFor: Map<string, NamedLine>;
  return {
    locks: [{ item, warehouse: warehouse!, unit: unit! }],
    take: async () => {
      await takeOrders(ctx, [{ object: 'erp_purchase_order', ids: [first.purchase_order] }]);
      // A purchase order that was reopened may name another line by now.
      order_line = await bought();
      goodsFor = await takeGoodsFor(ctx, order_line ? [order_line] : []);
    },
    reserve: async (quantity) => {
      if (!order_line) return 0;
      const of = batch ? await ctx.api.object('erp_batch').findOne({ where: { id: batch } }) : null;
      const meant = meantFor([{ source: order_line, batch: of, quantity: whole(quantity) }], goodsFor, warehouse, dayOf(ctx, new Date()));
      const reservations = toReserve(meant);
      await writeReservations(ctx, reservations);
      return fromWhole(reservations.reduce((sum, { reserved }) => sum + reserved - reservedOf(meant[0].line), 0));
    },
  };
};
