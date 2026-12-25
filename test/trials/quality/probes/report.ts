import { makeInspections } from '../../../../src/logic/quality/inspecting';
import type * as empty from '../../../../src/logic/quality/workshop/report';

/** Rules 202, 210 and 211, for the report. */
export const planForPieces: typeof empty.planForPieces = async (ctx, { order, operation, isLast }) =>
  operation.plan || (isLast ? (await ctx.api.object('erp_item').findOne({ where: { id: order.product } }))!.inspect_when_made : null) || null;

export const inspectPieces: typeof empty.inspectPieces = async (ctx, { order, operation, report, batch, inspected_by }) => {
  const goods = {
    item: order.product, unit: order.base_unit, batch: batch && batch.id, work_order: order.id, operation: operation.id,
    source_object: 'erp_production_report', source_record: report.id, source_line: report.id, source_line_number: 0, source_document_number: report.report_number,
  } as unknown as Parameters<typeof makeInspections>[1][number]['goods'];
  await makeInspections(ctx, [{ goods, quantity: report.good_quantity, kind: 'made', plan: inspected_by! }]);
};
