import type { NamedLine } from '../../posting/goods-for.js';
import { STARTING_OVER, TAKING_MADE_FOR } from '../../production/made-for.js';
import { ORDER_NUMBERS } from '../../production/order-numbers.js';
import { WORK_ORDERS, type Material, type Operation, type WorkOrder } from '../../production/work-orders.js';

/**
 * What an inspection or a decision changes when it is about pieces at an operation: rules 210 and 211 of docs/stages/06-quality/design.md. The pieces are in no stock. What passes goes
 * on to the next operation, and that of the last one comes into the product's warehouse. For Finish, and for the decisions about what is held. The source text goes behind the posting
 * routine, `ORDERS` and `GOODS_FOR`, and brings the texts of work orders that it uses. ⛔ Never copy it by hand.
 *
 * ```ts
 * await roomForPieces(seen, passed);                                                    // before the transaction
 * return untilHeld(async (again) => {
 *   let held;
 *   await takeUnfinished(seen, async () => { held = await takeWorkOrderAndMadeFor(seen.work_order, again); });
 *   …
 *   const ledger_row = await movePieces(held, inspection, { change: { to_inspect_quantity: … }, passed, write: async () => { … } });
 * });
 * ```
 */
export interface MovingPieces {
  /**
   * Refuses when the order is not released, and makes the balance rows that may be missing when pieces of the last operation come in. `of` is the inspection or the hold as it was read,
   * `passed` how many are to pass, as a whole number.
   */
  roomForPieces(of: Record<string, any>, passed: number): Promise<void>;
  /**
   * Changes these numbers of the operation by so much, and what follows from them. When it is the last one, `passed` pieces come into stock with the batch of `of`, dated today, and
   * are reserved for whom the order is made for (rule 126). `write` makes what goes with it, once the balances are held. Whole numbers. Answers the id of the ledger row, or null.
   */
  movePieces(
    held: { order: WorkOrder; operations: Operation[]; materials: Material[]; goodsFor: Map<string, NamedLine> },
    of: Record<string, any>,
    what: { change: Partial<Record<'good_quantity' | 'scrapped_quantity' | 'to_inspect_quantity' | 'held_quantity', number>>; passed: number; write(): Promise<void> },
  ): Promise<string | null>;
}

export const MOVING_PIECES = `${WORK_ORDERS}${ORDER_NUMBERS}${STARTING_OVER}${TAKING_MADE_FOR}
/** The row that brings pieces in names the report they were made with, as the report's own row would (rule 117). */
const passedRow = ({ product, product_warehouse, base_unit }, of, passed, date) => ({
  item: product, warehouse: product_warehouse, batch: of.batch, unit: base_unit, quantity: fromWhole(passed), date, reason: 'made',
  source: { object: of.source_object, record: of.source_record, line: of.source_line, line_number: of.source_line_number, document_number: of.source_document_number },
});
const passedFor = ({ sales_order_line, work_order_material, product, base_unit }, quantity, batch = null) =>
  [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity }];
const isLastOf = (operations, id) => reportedOf(operations).pop()?.id === id;
const roomForPieces = async (of, passed) => {
  const order = await ctx.api.object('erp_work_order').findOne({ where: { id: of.work_order } });
  refuseNotReleased(order);
  if (passed > 0 && isLastOf(await operationsOf(order.id), of.operation))
    await createMissingBalances([passedRow(order, of, passed, dayOf(new Date()))], locksOf(passedFor(order, passed), order.product_warehouse));
};
const movePieces = async ({ order, operations, materials, goodsFor }, of, { change, passed, write }) => {
  const operation = operations.find(({ id }) => id === of.operation);
  const counts = Object.fromEntries(Object.entries(change).map(([field, count]) => [field, fromWhole(whole(operation[field] || 0) + count)]));
  Object.assign(operation, counts);
  const comesIn = passed > 0 && isLastOf(operations, operation.id);
  const today = dayOf(new Date());
  if (comesIn) refuseInactive(await byId('erp_warehouse', [order.product_warehouse], ['code', 'active']));
  const items = await byId('erp_item', [order.product, ...materials.map(({ item }) => item)], ['decimals']);
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  let ledger_row = null;
  await postRows({
    // Between two operations nothing comes in, so no closed day refuses it (rule 13).
    today, date: comesIn ? today : null, rows: comesIn ? [passedRow(order, of, passed, today)] : [], locks: comesIn ? locksOf(passedFor(order, passed), order.product_warehouse) : [],
    check: async () => {
      await write();
      await writeNumbers(order.id, { operations: [{ id: operation.id, ...counts }], order: { last_posted_on: today } }, numbersOf({ order, operations, materials, decimals }));
      if (!comesIn) return;
      // Read now, when nobody blocks it any more: nothing is reserved of a batch that is blocked or has expired.
      const batch = of.batch ? await ctx.api.object('erp_batch').findOne({ where: { id: of.batch } }) : null;
      await writeReservations(toReserve(meantFor(passedFor(order, passed, batch), goodsFor, order.product_warehouse, today)));
    },
    atPosting: async (posted_at) => {
      if (comesIn) ledger_row = (await ctx.api.object('erp_stock_ledger').findOne({ where: { source_object: of.source_object, source_record: of.source_record, reason: 'made', posted_at } })).id;
    },
  });
  return ledger_row;
};
`;
