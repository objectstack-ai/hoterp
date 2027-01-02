import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import type { LineOfDraft } from '../drafts.js';
import type { GoodsLine } from '../goods/documents.js';
import type { OrderLine } from '../goods/orders.js';
import { titleOf, type Operation, type WorkOrder } from '../production/work-orders.js';
import { whole } from '../quantities.js';

/**
 * Rules 276 and 277 of docs/stages/05/design.md: a receipt of outside work is its report. Here is what a single line, operation or report is asked; the reports that a
 * receipt makes are in receipt-reports.ts, and those that its reversal takes back in receipt-reports-back.ts. What a function refuses with goes on the list for it in
 * src/outside/receiving.ts, which its callers declare.
 */

/** Whether an order line is for outside work. */
export const isOutside = (order_line: Row | null | undefined): boolean => Boolean(order_line?.work_order_operation);

/** For the hook of a receipt's line, with `named`, the order line: the mark of outside work, and scrap, its reason, batch number and *report anyway* are only for outside work. */
export const outsideOnReceiptLine = async (ctx: LineHook, { line, byPerson }: LineOfDraft, named: Row | null | undefined) => {
  if (ctx.event === 'beforeDelete' || !named) return;
  if (isOutside(named) !== Boolean(line.outside_work)) ctx.input.outside_work = isOutside(named);
  if (!byPerson || isOutside(named)) return;
  if (!(Number(line.scrapped_quantity || 0) || line.scrap_reason || line.batch_number || line.report_anyway)) return;
  const item = await ctx.api.object('erp_item').findOne({ where: { id: named.item } });
  throw { code: 'ONLY_FOR_OUTSIDE_WORK', params: { line: String(line.line_number), item: item!.code } };
};

/** For Receive: a line for outside work goes to its own warehouse, and not with the goods as other services do. */
export const comesAsPieces = (line: OrderLine): boolean => isOutside(line);

// For Post and Reverse of a receipt, on its lines and the order lines they name.

const scrapped = (line: GoodsLine) => whole(line.scrapped_quantity || 0);
/** Whether a line without a quantity is one all the same, because its pieces were scrapped or it brings what is owed. `outsideReports` refuses one that brings neither. */
export const mayBeZero = (_line: GoodsLine, order_line: OrderLine): boolean => isOutside(order_line);
/** Whether the line brings no pieces and only takes what is owed, so that its purchase order may be closed. A line that names no order line is asked too. */
export const onlyTakesOwed = (line: GoodsLine, order_line: OrderLine | undefined): boolean => isOutside(order_line) && !whole(line.quantity || 0) && !scrapped(line);
/**
 * What the line adds to *delivered*, a whole number: with *scrapped pieces are paid* those too. When it is reversed, `since` is how many of its good pieces a decision has scrapped
 * since then, which took them off *delivered* where they are not paid.
 */
export const countsAsDelivered = (line: GoodsLine, order_line: OrderLine, quantity: number, since = 0): number =>
  !isOutside(order_line) ? quantity : order_line.scrapped_is_paid ? quantity + scrapped(line) : quantity - since;

/** Rule 277, for Return on a receipt and for Post of the return: a line for outside work is not sent back. Asked before what stage 2 says of a service. */
export const refusePiecesReturned = (line: GoodsLine, order_line: OrderLine | undefined, { code }: Pick<AppRecord<'erp_item'>, 'code' | 'kind'>): void => {
  if (isOutside(order_line)) throw { code: 'OUTSIDE_WORK_NOT_RETURNED', params: { line: String(line.line_number), item: code } };
};

/** Rule 277, for Start, Report and Post of a report, and for the hook of one that a person saves: an outside operation is reported by a receipt only. */
export const refuseOutside = (operation: Operation, order: Pick<WorkOrder, 'order_number'>): void => {
  if (operation.service) throw { code: 'REPORTED_BY_RECEIPT', params: { operation: titleOf(operation), order: order.order_number, supplier_name: operation.supplier_name || '-' } };
};
/** For Reverse of a report alone: one that a receipt made goes back with it. A report from before the operation was given to a supplier has none. */
export const refuseReportOfReceipt = async (ctx: Ctx, { report_number, receipt_line }: AppRecord<'erp_production_report'>): Promise<void> => {
  const line = receipt_line && (await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: receipt_line } }));
  if (!line) return;
  const receipt = (await ctx.api.object('erp_purchase_receipt').findOne({ where: { id: line.purchase_receipt } }))!;
  throw { code: 'REPORTED_BY_RECEIPT', reason: 'reversing', params: { document: report_number!, receipt: receipt.receipt_number! } };
};
