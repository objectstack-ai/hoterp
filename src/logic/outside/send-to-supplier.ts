import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy } from '../pressed.js';
import { handOut, refuseAllOf } from '../production/hand-out.js';
import { itemsOf, makeDrafts } from '../production/issuing.js';
import { reportedOf, usedAt } from '../production/order-numbers.js';
import { listOf, takeWorkOrder, titleOf } from '../production/work-orders.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf } from '../records.js';
import type { Finding } from '../refusals.js';
import { goesTo } from './sending.js';

/**
 * *Send* on an outside operation, rule 274 of docs/stages/05/design.md: the drafts of rule 112 for its materials, the first of them also with the pieces that can go. Drafts hold what they
 * take, so a second person who presses at the same moment finds them.
 */
export const sendToSupplier = async (_input: unknown, ctx: ActionContext<'erp_work_order_operation', unknown>) => {
  pressedBy(ctx, 'erp_enter_issues');
  const id = ctx.recordId;
  return ctx.api.transaction(async () => {
    const now = await takeWorkOrder(ctx, ctx.record.work_order);
    const { order, materials, operations } = now;
    const operation = operations.find((one) => one.id === id);
    if (!operation) throw { code: 'DOCUMENT_NOT_FOUND' };
    const params = { document: order.order_number, operation: titleOf(operation) };
    if (!operation.service) throw { code: 'NOTHING_TO_SEND', reason: 'in_the_house', params };
    const reported = reportedOf(operations);
    const before = reported[reported.indexOf(operation) - 1];

    const drafts = (await allOf(ctx, 'erp_material_issue', { work_order_operation: id, status: 'draft', kind: 'issue' })).filter(({ pieces_quantity }) => whole(pieces_quantity || 0) > 0);
    const ready = before ? whole(operation.to_send_quantity || 0) : 0;
    const pieces = Math.max(0, ready - drafts.reduce((sum, { pieces_quantity }) => sum + whole(pieces_quantity), 0));
    const byHand = materials.filter((material) => material.how_taken === 'by_hand' && usedAt(material, reported) === operation && whole(material.still_needed_quantity) > 0);
    const handed = byHand.length ? await handOut(ctx, now, byHand, await itemsOf(ctx, materials)) : undefined;
    const made: NonNullable<typeof handed>['made'] = handed?.made ?? new Map();
    if (!made.size && !pieces) {
      const holding = new Set([...(handed?.holding ?? []), ...(ready ? drafts.map(({ issue_number }) => issue_number!) : [])]);
      const missing: Finding[] = handed?.reasons ?? [];
      refuseAllOf('NOTHING_TO_SEND', [
        ...(before && !ready ? [{ reason: 'nothing_ready', params: { before: titleOf(before) } }] : []),
        ...(byHand.length ? [] : [{ reason: 'nothing_needed' }]),
        ...missing.filter(({ reason }) => reason === 'missing'),
        ...(holding.size ? [{ reason: 'drafts', params: { drafts: listOf([...holding].sort()) } }] : []),
        ...missing.filter(({ reason }) => reason !== 'missing' && reason !== 'drafts'),
      ].map((one) => ({ ...one, params: { ...params, ...one.params } })), params);
    }
    // Pieces that go without materials leave from where the order has its materials.
    if (!made.size) made.set(order.material_warehouse || order.product_warehouse!, []);
    const texts = { work_order_operation: id, ...(await goesTo(ctx, operation, 'issue')) };
    const issues = await makeDrafts(ctx, 'issue', order, made, (i) => ({ ...texts, ...(i === 0 && pieces ? { pieces_quantity: fromWhole(pieces) } : {}) }));
    return {
      id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', '),
      ...(handed?.outcome.length ? { outcome: handed.outcome.join('_and_') } : {}), ...handed?.says,
    };
  }, { require: true });
};
