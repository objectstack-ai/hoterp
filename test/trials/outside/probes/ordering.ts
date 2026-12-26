import { rowsOf, type Ctx, type Row } from '../../../../src/logic/context';
import { takeDocument, type AnyOrder, type OrderLine } from '../../../../src/logic/goods/orders';
import { numbersOf, writeNumbers } from '../../../../src/logic/production/order-numbers';
import { materialsOf, operationsOf, titleOf, type Operation, type WorkOrder } from '../../../../src/logic/production/work-orders';
import { fromWhole, whole } from '../../../../src/logic/quantities';
import { byId, rowsById } from '../../../../src/logic/records';

export * from '../../../../src/logic/outside/ordering';

/** Here somebody names operations. */
export const outsideOnOrderLine = async (): Promise<void> => {};

/** Rules 272 and 278. The work orders are held in whatever state they are, by id, after the purchase orders. */
const holdWorkOrder = async (ctx: Ctx, id: string): Promise<WorkOrder> => {
  const orders = rowsOf(ctx, 'erp_work_order');
  for (let tries = 1; ; tries++) {
    const { status, order_number } = (await orders.findOne({ where: { id } }))!;
    if (await takeDocument(ctx, 'erp_work_order', id, status, status)) return (await orders.findOne({ where: { id } })) as WorkOrder;
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order_number } };
  }
};
export interface TakenOutside {
  orders: Map<string, WorkOrder>;
  operations: Map<string, Operation>;
}
export const takeOutside = async (ctx: Ctx, purchase_orders: string[]): Promise<TakenOutside> => {
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { purchase_order: { $in: purchase_orders }, work_order_operation: { $ne: null } }, limit: 5000 });
  const ids = lines.map(({ work_order_operation }) => work_order_operation);
  const seen = await byId(ctx, 'erp_work_order_operation', ids, ['work_order']);
  const orders = new Map<string, WorkOrder>();
  for (const id of [...new Set([...seen.values()].map(({ work_order }) => work_order))].sort()) orders.set(id, await holdWorkOrder(ctx, id));
  return { orders, operations: (await rowsById(ctx, 'erp_work_order_operation', ids)) as Map<string, Operation> };
};
export const forOutside = (line: OrderLine) => Boolean(line.work_order_operation);
export const refuseOutsideLine = async (_ctx: Ctx, { order, line, item, open }: { order: AnyOrder; line: OrderLine; item: { code: string }; open: number }, { orders, operations }: TakenOutside) => {
  const operation = operations.get(line.work_order_operation);
  if (!operation || !open) return;
  const work = orders.get(operation.work_order)!;
  const params = { line: String(line.line_number), item: item.code, operation: titleOf(operation), order: work.order_number, document: order.order_number, supplier: '-', other_item: '-' };
  if (['finished', 'cancelled'].includes(work.status)) throw { code: 'LINE_NOT_FOR_OPERATION', reason: work.status, params };
  if (operation.supplier !== order.supplier) throw { code: 'LINE_NOT_FOR_OPERATION', reason: 'other_supplier', params };
};
/** What is open for an operation on these purchase order lines, in the base unit. */
export const onOrderOf = (lines: Pick<Row, 'work_order_operation' | 'open_quantity'>[], id: string) =>
  fromWhole(lines.filter((line) => line.work_order_operation === id).reduce((sum, { open_quantity }) => sum + whole(open_quantity || 0), 0));
export const writeOnOrder = async (ctx: Ctx, { orders, operations }: TakenOutside) => {
  const lines = operations.size ? await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: { $in: [...operations.keys()] } }, limit: 5000 }) : [];
  for (const work of orders.values()) {
    const [steps, materials] = [await operationsOf(ctx, work.id), await materialsOf(ctx, work.id)];
    const items = await byId(ctx, 'erp_item', [work.product, ...materials.map(({ item }) => item)], ['decimals']);
    const changes = steps.filter(({ id }) => operations.has(id)).map((step) => {
      step.on_order_quantity = onOrderOf(lines, step.id);
      return { id: step.id, on_order_quantity: step.on_order_quantity };
    });
    const follows = numbersOf({ order: work, operations: steps, materials, decimals: new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)])) });
    await writeNumbers(ctx, work.id, { operations: changes }, follows);
  }
};
