import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../../../src/logic/context';
import { locksOf, meantFor, toReserve, writeReservations } from '../../../../src/logic/goods/goods-for';
import type { takeWorkOrderAndMadeFor } from '../../../../src/logic/production/made-for';
import { numbersOf, reportedOf, writeNumbers } from '../../../../src/logic/production/order-numbers';
import type { WorkOrder } from '../../../../src/logic/production/work-orders';
import { fromWhole, whole } from '../../../../src/logic/quantities';
import { byId } from '../../../../src/logic/records';
import { createMissingBalances, postRows, type PostingRow } from '../../../../src/logic/stock/posting';

/** What several of these probes share: pieces that come into stock, and the numbers of their operation. The companies of the trials are in UTC. */
type Now = Awaited<ReturnType<typeof takeWorkOrderAndMadeFor>>;
export type OfPieces = Pick<AppRecord<'erp_inspection'>, 'work_order' | 'operation' | 'batch' | 'source_object' | 'source_record' | 'source_document_number'>;

const day = () => new Date().toISOString().slice(0, 10);
const batchById = async (ctx: Ctx, id?: string | null) => (id ? ctx.api.object('erp_batch').findOne({ where: { id } }) : null);
const goodsOf = ({ sales_order_line, work_order_material, product, base_unit }: WorkOrder, batch: AppRecord<'erp_batch'> | null, quantity: number) =>
  [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity }];
const madeRow = (order: WorkOrder, of: OfPieces, quantity: number) => ({
  item: order.product, warehouse: order.product_warehouse, batch: of.batch, quantity, unit: order.base_unit, date: day(), reason: 'made',
  source: { object: of.source_object, record: of.source_record, line: of.source_record, line_number: 0, document_number: of.source_document_number },
}) as PostingRow;

/** The balance rows that may be missing when pieces come in, made before the transaction. */
export const roomFor = async (ctx: Ctx, seen: OfPieces) => {
  const order = (await ctx.api.object('erp_work_order').findOne({ where: { id: seen.work_order! } })) as WorkOrder;
  await createMissingBalances(ctx, [madeRow(order, seen, 1)], locksOf(goodsOf(order, await batchById(ctx, seen.batch), 1), order.product_warehouse!));
};

type Change = Partial<Record<'good_quantity' | 'scrapped_quantity' | 'to_inspect_quantity' | 'held_quantity', number>>;
/** Changes the numbers of the operation, and brings `into` pieces into stock when it is the last one. `write` makes what goes with it. */
export const movePieces = async (ctx: Ctx, { order, operations, materials, goodsFor }: Now, of: OfPieces, { change, into = 0, write }: { change: Change; into?: number; write(): Promise<unknown> }) => {
  const operation = operations.find(({ id }) => id === of.operation)!;
  const counts = Object.fromEntries(Object.entries(change).map(([field, count]) => [field, fromWhole(whole(operation[field] || 0) + count)]));
  Object.assign(operation, counts);
  const comesIn = into > 0 && reportedOf(operations).pop() === operation;
  const items = await byId(ctx, 'erp_item', [order.product, ...materials.map(({ item }) => item)], ['decimals']);
  const goods = comesIn ? goodsOf(order, await batchById(ctx, of.batch), into) : [];
  await postRows(ctx, {
    today: day(), date: comesIn ? day() : null, rows: comesIn ? [madeRow(order, of, fromWhole(into))] : [], locks: locksOf(goods, order.product_warehouse!),
    check: async () => {
      await write();
      const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
      await writeNumbers(ctx, order.id, { operations: [{ id: operation.id, ...counts }] }, numbersOf({ order, operations, materials, decimals }));
      await writeReservations(ctx, toReserve(meantFor(goods, goodsFor, order.product_warehouse, day())));
    },
  });
};
