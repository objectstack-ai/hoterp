import type { Operation, WorkOrder } from '../../production/work-orders.js';
import { MAKE_INSPECTIONS } from '../inspecting.js';

/**
 * What a report does with the good pieces of an operation that is inspected: rules 202, 210 and 211 of docs/stages/06-quality/design.md. The source text goes in front of
 * `POST_REPORT` (src/actions/production-reports.action.ts), which calls both. ⛔ Never copy it by hand.
 *
 * With a plan, `POST_REPORT` adds the good pieces to *to inspect* of the operation, brings nothing into stock, and still makes or dates the batch.
 */
export interface PiecesOfReport {
  /** Rule 202: the id of the plan by which the good pieces are inspected, or null. For the last operation without a plan that is the product's plan for what is made. */
  planForPieces(now: { order: WorkOrder; operation: Operation; isLast: boolean }): Promise<string | null>;
  /**
   * Makes the one inspection of the good pieces and answers its number. It is called in the `check` of `postRows`, only when `planForPieces` answered a plan, when the report has its
   * id and its number and the numbers of the order are written. `batch` is the one that the report made or dated, or null.
   */
  inspectPieces(now: { order: WorkOrder; operation: Operation; report: Record<string, any>; batch: Record<string, any> | null; inspected_by: string }): Promise<string>;
}

export const PIECES_OF_REPORT = `${MAKE_INSPECTIONS}
const planForPieces = async ({ order, operation, isLast }) => {
  if (operation.plan || !isLast) return operation.plan || null;
  return (await byId('erp_item', [order.product], ['inspect_when_made'])).get(order.product).inspect_when_made || null;
};
const inspectPieces = async ({ order, operation, report, batch, inspected_by }) => {
  // They are in no stock, so it names no warehouse: Finish brings them into the one that the order has then.
  const goods = {
    item: order.product, unit: order.base_unit, batch: batch && batch.id, work_order: order.id, operation: operation.id,
    source_object: 'erp_production_report', source_record: report.id, source_line: report.id, source_line_number: 0, source_document_number: report.report_number,
  };
  const [id] = await makeInspections([{ goods, quantity: report.good_quantity, kind: 'made', plan: inspected_by }]);
  return (await ctx.api.object('erp_inspection').findOne({ where: { id }, fields: ['id', 'inspection_number'] })).inspection_number;
};
`;
