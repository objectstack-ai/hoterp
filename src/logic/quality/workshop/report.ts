import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, Row } from '../../context.js';
import type { Operation, WorkOrder } from '../../production/work-orders.js';
import { byId } from '../../records.js';
import { makeInspections } from '../inspecting.js';

/**
 * What a report does with the good pieces of an operation that is inspected: rules 202, 210 and 211 of docs/stages/06-quality/design.md. `postReport`
 * (src/logic/production/post-report.ts) calls both. With a plan, it adds the good pieces to *to inspect* of the operation, brings nothing into stock, and still makes or dates the batch.
 */

/** Rule 202: the id of the plan by which the good pieces are inspected, or null. For the last operation without a plan that is the product's plan for what is made. */
export const planForPieces = async (ctx: Ctx, { order, operation, isLast }: { order: WorkOrder; operation: Operation; isLast: boolean }): Promise<string | null> => {
  if (operation.plan || !isLast) return operation.plan || null;
  return (await byId(ctx, 'erp_item', [order.product], ['inspect_when_made'])).get(order.product)!.inspect_when_made || null;
};

/**
 * Makes the one inspection of the good pieces and answers its number. It is called in the `check` of `postRows`, only when `planForPieces` answered a plan, when the report has its
 * id and its number and the numbers of the order are written. `batch` is the one that the report made or dated, or null, and `supplier` who did the operation, when it was done outside.
 */
export const inspectPieces = async (
  ctx: Ctx, { order, operation, report, batch, inspected_by, supplier }: {
    order: WorkOrder; operation: Operation; report: Omit<Row, 'id'>; batch: AppRecord<'erp_batch'> | null; inspected_by: string; supplier?: string | null;
  },
): Promise<string> => {
  // They are in no stock, so it names no warehouse: Finish knows the one that they come into then.
  const goods = {
    item: order.product, unit: order.base_unit, batch: batch && batch.id, work_order: order.id, operation: operation.id, supplier,
    source_object: 'erp_production_report', source_record: report.id, source_line: report.id, source_line_number: 0, source_document_number: report.report_number,
  };
  const [id] = await makeInspections(ctx, [{ goods, quantity: report.good_quantity, kind: 'made', plan: inspected_by }]);
  return (await ctx.api.object('erp_inspection').findOne({ where: { id }, fields: ['id', 'inspection_number'] }))!.inspection_number!;
};
