import type { Lock } from '../posting/posting.js';

/**
 * Goods that nobody could use and that become usable are reserved for the sales order they were bought for: rule 207 of docs/stages/06-quality/design.md, by rule 45 and on its
 * conditions of this moment. For Finish, *Good after All* and *Use as Is*. The source text goes behind `MOVING`. ⛔ Never copy it by hand.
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
    /** Holds the purchase order and the sales order behind the goods. */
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
  if (!first || !first.sales_order_line) return { locks: [], take: async () => {}, reserve: async () => 0 };
  let order_line;
  let sales_line;
  let orders;
  return {
    locks: [{ item, warehouse, unit }],
    take: async () => {
      await takeOrders([{ object: 'erp_purchase_order', ids: [first.purchase_order] }]);
      // A purchase order that was reopened may name another line by now.
      order_line = await bought();
      const wanted = order_line && order_line.sales_order_line;
      for (let tries = 1; ; tries++) {
        sales_line = wanted && (await orderLines('erp_sales_order_line', [wanted])).get(wanted);
        if (!sales_line) return;
        try {
          orders = await takeOrders([{ object: 'erp_sales_order', ids: [sales_line.sales_order] }]);
          sales_line = (await orderLines('erp_sales_order_line', [wanted])).get(wanted);
          return;
        } catch (refusal) {
          // A draft order that somebody has just deleted. The next look finds its line no more, and the goods are for nobody.
          if (!refusal || refusal.code !== 'DOCUMENT_NOT_FOUND' || tries === 10) throw refusal;
        }
      }
    },
    reserve: async (quantity) => {
      if (!sales_line) return 0;
      const of = batch ? await ctx.api.object('erp_batch').findOne({ where: { id: batch } }) : null;
      if (of && of.blocked_since) return 0;
      const today = dayOf(new Date());
      const reservations = toReserve(boughtFor([{ order_line, batch: of, quantity: whole(quantity) }], new Map([[sales_line.id, sales_line]]), warehouse, today), orders);
      await writeReservations(reservations);
      return reservations.has(sales_line.id) ? fromWhole(reservations.get(sales_line.id) - whole(sales_line.reserved_quantity)) : 0;
    },
  };
};
`;
