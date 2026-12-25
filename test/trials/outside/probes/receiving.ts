import type { Ctx, Row } from '../../../../src/logic/context';
import { dayText } from '../../../../src/logic/days';
import type { GoodsLine } from '../../../../src/logic/goods/documents';
import type { OrderLine } from '../../../../src/logic/goods/orders';
import { numbersOf, processedAt, reportedOf, writeNumbers } from '../../../../src/logic/production/order-numbers';
import { rowsOfTaken, whatReportTakes } from '../../../../src/logic/production/report-takes';
import { materialsOf, operationsOf, refuseNotReleased, takeWorkOrder, type Material, type Operation, type WorkOrder } from '../../../../src/logic/production/work-orders';
import { fromWhole, whole } from '../../../../src/logic/quantities';
import { byId, rowsById } from '../../../../src/logic/records';
import type { CheckedLine } from '../../../../src/logic/stock/lines';
import type { PostedBalance, PostingRow, Taken } from '../../../../src/logic/stock/posting';
import { sentChanges } from './sending';

export * from '../../../../src/logic/outside/receiving';

/** What is open for an operation on these purchase order lines, in the base unit. */
const onOrderOf = (lines: Pick<Row, 'work_order_operation' | 'open_quantity'>[], id: string) =>
  fromWhole(lines.filter((line) => line.work_order_operation === id).reduce((sum, { open_quantity }) => sum + whole(open_quantity || 0), 0));

/** Here somebody receives. */
export const outsideOnReceiptLine = async () => {};

export const mayBeZero = (line: GoodsLine, order_line: OrderLine) => Boolean(order_line && order_line.work_order_operation) && whole(line.scrapped_quantity || 0) > 0;
export const countsAsDelivered = (line: GoodsLine, order_line: OrderLine, quantity: number) => quantity + (order_line.work_order_operation && order_line.scrapped_is_paid ? whole(line.scrapped_quantity || 0) : 0);
export const ordersOfReports = async (ctx: Ctx, named: Map<string, OrderLine>) => {
  const steps = await byId(ctx, 'erp_work_order_operation', [...named.values()].map(({ work_order_operation }) => work_order_operation), ['work_order']);
  return [{ object: 'erp_work_order' as const, ids: [...steps.values()].map(({ work_order }) => work_order), states: ['released' as const] }];
};

interface Work { order: WorkOrder; materials: Material[]; operations: Operation[]; decimals: Map<string, number> }
interface Reports {
  document: Row;
  list: { id?: string; line: GoodsLine; order: WorkOrder; operation: Operation; report: { good_quantity: number; scrapped_quantity: number }; rows: PostingRow[] }[];
  works: Map<string, Work>;
  touched: Set<string>;
  rows: PostingRow[];
  locks: [];
}
/** Rule 276: each line is a report, which counts what those before it bring and take. */
export const outsideReports = async (ctx: Ctx, { document, checked, named, date }: { document: Row; checked: CheckedLine<GoodsLine>[]; named: Map<string, OrderLine>; date: string }, hold: boolean): Promise<Reports> => {
  const of = ({ line }: CheckedLine<GoodsLine>): string => named.get(line.order_line)!.work_order_operation;
  const wanted = document.kind === 'return' ? [] : checked.filter(of);
  const seen = await byId(ctx, 'erp_work_order_operation', wanted.map(of), ['work_order', 'operation_number']);
  const seenOf = (one: CheckedLine<GoodsLine>) => seen.get(of(one))!;
  // By the first line of each work order, and in it by operation number.
  const first = (one: CheckedLine<GoodsLine>) => wanted.findIndex((other) => seenOf(other).work_order === seenOf(one).work_order);
  const inOrder = [...wanted].sort((a, b) => first(a) - first(b) || seenOf(a).operation_number - seenOf(b).operation_number);
  const works = new Map<string, Work>();
  for (const id of [...new Set([...seen.values()].map(({ work_order }) => work_order))].sort()) {
    const work = hold ? await takeWorkOrder(ctx, id)
      : { order: (await rowsById(ctx, 'erp_work_order', [id])).get(id) as WorkOrder, materials: await materialsOf(ctx, id), operations: await operationsOf(ctx, id) };
    refuseNotReleased(work.order);
    const items = await byId(ctx, 'erp_item', [work.order.product, ...work.materials.map(({ item }) => item)], ['decimals']);
    works.set(id, { ...work, decimals: new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)])) });
  }
  const list = inOrder.map((one) => {
    const { line, base_quantity } = one;
    const { order, operations, materials, decimals } = works.get(seenOf(one).work_order)!;
    const operation = operations.find(({ id }) => id === of(one))!;
    const reported = reportedOf(operations);
    const at = reported.indexOf(operation);
    const report = { good_quantity: Number(base_quantity), scrapped_quantity: Number(line.scrapped_quantity || 0) };
    const given = at > 0 ? whole(reported[at - 1].good_quantity) - processedAt(operation) : Infinity;
    if (processedAt(report) > given)
      throw { code: 'MORE_THAN_GIVEN', params: { operation: operation.name, before: reported[at - 1].name, processed: String(fromWhole(processedAt(report))), given: String(fromWhole(given)) } };
    const takes = whatReportTakes({ order, operation, operations, materials, report, decimals });
    operation.good_quantity = fromWhole(whole(operation.good_quantity) + whole(report.good_quantity));
    operation.scrapped_quantity = fromWhole(whole(operation.scrapped_quantity) + whole(report.scrapped_quantity));
    for (const { material, quantity } of takes) material.taken_quantity = fromWhole(whole(material.taken_quantity) + whole(quantity));
    const comesIn = at === reported.length - 1 && whole(report.good_quantity) > 0;
    const rows = [...rowsOfTaken(takes, { date }), ...(comesIn ? [{
      item: order.product, warehouse: document.warehouse, batch: null, quantity: report.good_quantity, unit: order.base_unit, date, reason: 'made', source: { object: 'erp_production_report', line_number: 0 },
    } as unknown as PostingRow] : [])];
    return { line, order, operation, report, takes, rows };
  });
  return {
    document, list, works, touched: new Set(list.flatMap(({ operation, takes }) => [operation.id, ...takes.map(({ material }) => material.id)])), rows: list.flatMap(({ rows }) => rows), locks: [],
  };
};
export const writeReports = async (ctx: Ctx, { document, list, works, touched }: Reports, _balances: PostedBalance[], taken: Taken[]) => {
  if (!list.length) return;
  if (taken.some((some) => some.taken < some.asked)) throw { code: 'MATERIALS_MISSING', params: { pieces: '-' } };
  for (const one of list) {
    const { line, order, operation, report, rows } = one;
    const saved = await ctx.api.object('erp_production_report').insert({
      ...report, status: 'posted', report_date: dayText(document.receipt_date), work_order: order.id, operation: operation.id, minutes: 0, scrap_reason: line.scrap_reason as 'material', person: ctx.user!.id,
      product: order.product, base_unit: order.base_unit, product_warehouse: document.warehouse, receipt_line: line.id,
    });
    one.id = saved.id;
    for (const { source } of rows) Object.assign(source, { record: saved.id, line: source.line || saved.id, document_number: saved.report_number });
    await ctx.api.object('erp_production_report_cost').insert({ report: saved.id, hourly_rate: 0 });
    await ctx.api.object('erp_purchase_receipt_line').update({ id: line.id, production_report: saved.id });
  }
  const named = [...new Set(list.map(({ operation }) => operation.id))];
  const open = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: { $in: named } }, limit: 5000 });
  for (const work of works.values()) {
    const { order, operations, materials } = work;
    for (const operation of operations.filter(({ id }) => named.includes(id))) operation.on_order_quantity = onOrderOf(open, operation.id);
    const sent = await sentChanges(ctx, work);
    await writeNumbers(
      ctx, order.id, {
        operations: operations.filter(({ id }) => touched.has(id)).map(({ id, good_quantity, scrapped_quantity, on_order_quantity }) => ({ id, good_quantity, scrapped_quantity, on_order_quantity })),
        materials: materials.filter(({ id }) => touched.has(id)).map(({ id, taken_quantity }) => ({ id, taken_quantity })),
        order: { last_posted_on: dayText(order.today) },
      }, numbersOf(work), { operations: sent },
    );
  }
};
export const stampReports = async (ctx: Ctx, { list }: Reports, posted_at: string) => {
  for (const { id } of list) await ctx.api.object('erp_production_report').update({ id: id!, posted_at });
};
