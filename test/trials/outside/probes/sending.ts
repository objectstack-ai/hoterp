import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../../../src/logic/context';
import { processedAt, reportedOf } from '../../../../src/logic/production/order-numbers';
import { titleOf, type Operation, type WorkOrder } from '../../../../src/logic/production/work-orders';
import { fromWhole, whole } from '../../../../src/logic/quantities';

export * from '../../../../src/logic/outside/sending';
type Now = { order: WorkOrder; operations: Operation[] };

/** Here somebody sends. */
export const outsideOnIssue = async () => {};

/** Rule 274: *sent*, by going through the issues, returns and reports in force in the order they were posted. What is being posted has no time yet: it is the last. */
export const sentChanges = async (ctx: Ctx, { order, operations }: Now) => {
  const outside = operations.filter(({ service }) => service);
  if (!outside.length) return [];
  const of = { work_order: order.id, status: 'posted' as const };
  const issues = await ctx.api.object('erp_material_issue').find({ where: { ...of, work_order_operation: { $ne: null } }, limit: 5000 });
  const reports = await ctx.api.object('erp_production_report').find({ where: { ...of, operation: { $in: outside.map(({ id }) => id) } }, limit: 5000 });
  const when = ({ posted_at }: { posted_at: string | null }) => (posted_at ? new Date(posted_at).getTime() : Infinity);
  return outside.flatMap((operation) => {
    const steps = [
      ...issues.filter(({ work_order_operation }) => work_order_operation === operation.id).map((issue) => ({ at: when(issue), sent: whole(issue.pieces_quantity || 0) * (issue.kind === 'return' ? -1 : 1), done: 0 })),
      ...reports.filter((report) => report.operation === operation.id).map((report) => ({ at: when(report), sent: 0, done: processedAt(report as unknown as Operation) })),
    ].sort((a, b) => a.at - b.at);
    let [sent, done, without] = [0, 0, 0];
    for (const step of steps) {
      sent += step.sent;
      done += step.done;
      without = Math.max(without, done - sent);
    }
    without = Math.max(without, processedAt(operation) - sent);
    if (sent + without === whole(operation.sent_quantity || 0)) return [];
    operation.sent_quantity = fromWhole(sent + without);
    return [{ id: operation.id, sent_quantity: operation.sent_quantity }];
  });
};

export const piecesToMove = async (_ctx: Ctx, { kind, issue_number, work_order_operation, pieces_quantity }: AppRecord<'erp_material_issue'>, { operations }: Now) => {
  const pieces = whole(pieces_quantity || 0);
  const operation = operations.find(({ id }) => id === work_order_operation);
  if (!pieces || !operation) return 0;
  const reported = reportedOf(operations);
  const before = reported[reported.indexOf(operation) - 1];
  const [sent, given] = [whole(operation.sent_quantity || 0), whole(before.good_quantity)];
  if (kind === 'issue' && sent + pieces > given)
    throw { code: 'MORE_SENT_THAN_GIVEN', params: { document: issue_number, operation: titleOf(operation), before: titleOf(before), pieces: String(fromWhole(pieces)), given: String(fromWhole(given)), sent: String(fromWhole(sent)) } };
  return pieces;
};
export const refuseSentBefore = async (_ctx: Ctx, { report_number, operation }: AppRecord<'erp_production_report'>, { operations }: Now) => {
  const reported = reportedOf(operations);
  const at = reported.findIndex(({ id }) => id === operation);
  const next = reported[at + 1];
  if (!next || !next.service || whole(next.sent_quantity || 0) <= whole(reported[at].good_quantity)) return;
  throw { code: 'MORE_SENT_THAN_GIVEN', reason: 'report', params: {
    document: report_number, operation: titleOf(next), before: titleOf(reported[at]), pieces: '-', given: String(reported[at].good_quantity), sent: String(next.sent_quantity),
  } };
};
