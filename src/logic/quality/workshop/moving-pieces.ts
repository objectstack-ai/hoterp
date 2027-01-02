import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../context.js';
import { dayOf } from '../../days.js';
import { locksOf, meantFor, toReserve, writeReservations, type Goods } from '../../goods/goods-for.js';
import type { takeWorkOrderAndMadeFor } from '../../production/made-for.js';
import { numbersOf, reportedOf, writeNumbers } from '../../production/order-numbers.js';
import { operationsOf, refuseNotReleased, type Operation, type WorkOrder } from '../../production/work-orders.js';
import { fromWhole, whole } from '../../quantities.js';
import type { Received } from '../../outside/scrapped-later.js';
import { byId } from '../../records.js';
import { usualShelves } from '../../shelves/shelves.js';
import { createMissingBalances, postRows, refuseInactive, type PostingRow } from '../../stock/posting.js';

/**
 * What an inspection or a decision changes when it is about pieces at an operation: rules 210 and 211 of docs/stages/06-quality/design.md. The pieces are in no stock. What passes goes
 * on to the next operation, and that of the last one comes into the product's warehouse. For Finish, and for the decisions about what is held.
 *
 * ```ts
 * await roomForPieces(ctx, seen, passed);                                                    // before the transaction
 * return untilHeld(ctx, async (again) => {
 *   let held;
 *   await takeUnfinished(ctx, seen, async () => { held = await takeWorkOrderAndMadeFor(ctx, seen.work_order, again); });
 *   …
 *   const ledger_row = await movePieces(ctx, held, inspection, { change: { to_inspect_quantity: … }, passed, write: async () => { … } });
 * });
 * ```
 */

/** An inspection or a hold of pieces. */
export type OfPieces = Pick<AppRecord<'erp_inspection'>, 'work_order' | 'operation' | 'batch' | 'source_object' | 'source_record' | 'source_line' | 'source_line_number' | 'source_document_number'>;
/** The work order as it is held, with whom it is made for. */
export type HeldOrder = Awaited<ReturnType<typeof takeWorkOrderAndMadeFor>>;

/** The row that brings pieces in names the report they were made with, as the report's own row would (rule 117), and comes on the usual shelf of the product (rule 386 of docs/stages/07/design.md). */
const passedRow = async (ctx: Ctx, { product, product_warehouse, base_unit }: WorkOrder, of: OfPieces, passed: number, date: string): Promise<PostingRow> => ({
  item: product, warehouse: product_warehouse!, batch: of.batch, shelf: (await usualShelves(ctx, [{ item: product, warehouse: product_warehouse! }])).get(product + '|' + product_warehouse)?.shelf ?? null, unit: base_unit, quantity: fromWhole(passed), date, reason: 'made',
  source: { object: of.source_object!, record: of.source_record!, line: of.source_line!, line_number: of.source_line_number!, document_number: of.source_document_number! },
});

const passedFor = ({ sales_order_line, work_order_material, product, base_unit }: WorkOrder, quantity: number, batch: Goods['batch'] = null): Goods[] =>
  [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity }];

/** The order with the warehouse that its pieces come into: that of the receipt, when a receipt for outside work reported them, and otherwise its own as it is now. */
const intoWarehouse = async (ctx: Ctx, order: WorkOrder, { source_record }: OfPieces): Promise<WorkOrder> => {
  const report = await ctx.api.object('erp_production_report').findOne({ where: { id: source_record! } });
  if (!report?.receipt_line) return order;
  const line = (await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: report.receipt_line } }))!;
  const { warehouse } = (await ctx.api.object('erp_purchase_receipt').findOne({ where: { id: line.purchase_receipt } }))!;
  return { ...order, product_warehouse: warehouse };
};

const isLastOf = (operations: Operation[], id?: string | null) => reportedOf(operations).pop()?.id === id;

/**
 * Refuses when the order is not released, and makes the balance rows that may be missing when pieces of the last operation come in. `of` is the inspection or the hold as it was read,
 * `passed` how many are to pass, as a whole number.
 */
export const roomForPieces = async (ctx: Ctx, of: OfPieces, passed: number): Promise<void> => {
  const order = (await ctx.api.object('erp_work_order').findOne({ where: { id: of.work_order! } })) as WorkOrder;
  refuseNotReleased(order);
  if (!(passed > 0 && isLastOf(await operationsOf(ctx, order.id), of.operation))) return;
  const into = await intoWarehouse(ctx, order, of);
  await createMissingBalances(ctx, [await passedRow(ctx, into, of, passed, dayOf(ctx, new Date()))], locksOf(passedFor(into, passed), into.product_warehouse!));
};

interface Move {
  /** By how much these numbers of the operation change. */
  change: Partial<Record<'good_quantity' | 'scrapped_quantity' | 'to_inspect_quantity' | 'held_quantity', number>>;
  passed: number;
  /** For *Scrap* and *Take Back* of pieces that a supplier has worked on: their purchase order, and what is added to *delivered* there. */
  received?: Received | null;
  delivered?: number;
  /** Makes what goes with it, once the balances are held. */
  write(): Promise<unknown>;
}

/**
 * Changes these numbers of the operation, and what follows from them. When it is the last one, `passed` pieces come into stock with the batch of `of`, dated today, and are reserved
 * for whom the order is made for (rule 126). All are whole numbers. Answers the id of the ledger row, or null.
 */
export const movePieces = async (ctx: Ctx, { order: made, operations, materials, goodsFor }: HeldOrder, of: OfPieces, { change, passed, received, delivered = 0, write }: Move): Promise<string | null> => {
  const operation = operations.find(({ id }) => id === of.operation)!;
  const counts = Object.fromEntries(Object.entries(change).map(([field, count]) => [field, fromWhole(whole(operation[field] || 0) + count)]));
  Object.assign(operation, counts);
  const comesIn = passed > 0 && isLastOf(operations, operation.id);
  const order = comesIn ? await intoWarehouse(ctx, made, of) : made;
  const today = dayOf(ctx, new Date());
  if (comesIn) refuseInactive(await byId(ctx, 'erp_warehouse', [order.product_warehouse], ['code', 'active']));
  const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)], ['decimals']);
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  let ledger_row: string | null = null;
  await postRows(ctx, {
    // Between two operations nothing comes in, so no closed day refuses it (rule 13). What a receipt line keeps changes as of today.
    today, date: comesIn || received?.counts ? today : null, rows: comesIn ? [await passedRow(ctx, order, of, passed, today)] : [], locks: comesIn ? locksOf(passedFor(order, passed), order.product_warehouse!) : [],
    check: async () => {
      await write();
      await received?.write(delivered, { order, operations });
      await writeNumbers(ctx, order.id, { operations: [{ id: operation.id, ...counts }], order: { last_posted_on: today } }, numbersOf({ order, operations, materials, decimals }));
      if (!comesIn) return;
      // Read now, when nobody blocks it any more: nothing is reserved of a batch that is blocked or has expired.
      const batch = of.batch ? await ctx.api.object('erp_batch').findOne({ where: { id: of.batch } }) : null;
      await writeReservations(ctx, toReserve(meantFor(passedFor(order, passed, batch), goodsFor, order.product_warehouse, today)));
    },
    atPosting: async (_posted_at, ids) => { ledger_row = ids[0] ?? null; },
  });
  return ledger_row;
};
