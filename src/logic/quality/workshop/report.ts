import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, Row } from '../../context.js';
import type { Operation, WorkOrder } from '../../production/work-orders.js';

/**
 * What a report does with the good pieces of an operation that is inspected: rules 202, 210 and 211 of docs/stages/06-quality/design.md. `postReport`
 * (src/logic/production/post-report.ts) calls both.
 *
 * ⛔ Empty: **the card of the report** writes it. Until then no pieces are inspected, and a report is what stage 4 says. With a plan, `postReport` already adds the good pieces to
 * *to inspect* of the operation, brings nothing into stock, and still makes or dates the batch.
 */

/** Rule 202: the id of the plan by which the good pieces are inspected, or null. For the last operation without a plan that is the product's plan for what is made. */
export const planForPieces = async (_ctx: Ctx, _now: { order: WorkOrder; operation: Operation; isLast: boolean }): Promise<string | null> => null;

/**
 * Makes the one inspection of the good pieces. It is called in the `check` of `postRows`, only when `planForPieces` answered a plan, when the report has its id and its number and
 * the numbers of the order are written. `batch` is the one that the report made or dated, or null.
 */
export const inspectPieces = async (
  _ctx: Ctx, _now: { order: WorkOrder; operation: Operation; report: Omit<Row, 'id'>; batch: AppRecord<'erp_batch'> | null; inspected_by: string | null },
): Promise<void> => {};
