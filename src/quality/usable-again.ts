import type { Lock } from '../posting/posting.js';

/**
 * Goods that nobody could use and that become usable are reserved for the line of a sales order or the material of a work order they were bought for: rule 207 of
 * docs/stages/06-quality/design.md, by rule 45 and on its conditions of this moment. For Finish, *Good after All* and *Use as Is*. The source text goes behind `MOVING`. ⛔ Never copy it by hand.
 *
 * ```ts
 * const promised = await promisedTo(seen);                        // before the transaction: the inspection or the hold
 * await createMissingBalances([], promised.locks);
 * await ctx.api.transaction(async () => {
 *   await takeSource(seen);                                      // 1.
 *   await promised.take();                                       // 2. its orders
 *   …                                                            //    inspections and holds
 *   await postRows({ …, locks: promised.locks, check: async () => { await promised.reserve(quantity); } });
 * }, { require: true });
 * ```
 */
export interface UsableAgain {
  promisedTo(goods: Record<string, unknown>): Promise<{
    /** The place where something may be reserved. Empty for goods that were bought for nobody. */
    locks: Lock[];
    /** Holds the purchase order and the sales order or work order behind the goods. */
    take(): Promise<void>;
    /** Reserves up to this quantity, in the base unit, and answers how much it was. Nothing of a batch that has expired or is blocked. */
    reserve(quantity: number): Promise<number>;
  }>;
}

export const USABLE_AGAIN = `
const promisedTo = async ({ source_object, source_line, item, warehouse, unit, batch }) => {
  const received = source_object === 'erp_purchase_receipt' && (await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: source_line } }));
  const bought = async () => (await orderLines('erp_purchase_order_line', [received.order_line])).get(received.order_line);
  const first = received && (await bought());
  if (!first || !isFor(first)) return { locks: [], take: async () => {}, reserve: async () => 0 };
  let order_line;
  let goodsFor;
  return {
    locks: [{ item, warehouse, unit }],
    take: async () => {
      await takeOrders([{ object: 'erp_purchase_order', ids: [first.purchase_order] }]);
      // A purchase order that was reopened may name another line by now.
      order_line = await bought();
      goodsFor = await takeGoodsFor(order_line ? [order_line] : []);
    },
    reserve: async (quantity) => {
      if (!order_line) return 0;
      const of = batch ? await ctx.api.object('erp_batch').findOne({ where: { id: batch } }) : null;
      const meant = meantFor([{ source: order_line, batch: of, quantity: whole(quantity) }], goodsFor, warehouse, dayOf(new Date()));
      const reservations = toReserve(meant);
      await writeReservations(reservations);
      return fromWhole(reservations.reduce((sum, { reserved }) => sum + reserved - reservedOf(meant[0].line), 0));
    },
  };
};
`;
