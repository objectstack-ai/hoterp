import type { ActionContext } from '@objectstack/spec/ui';
import { refuseWaitingAtPress, takeAsShown, withApproval } from '../approvals/approve.js';
import { shownLines, type ShownLines } from '../approvals/lines-shown.js';
import { approvalOfRequest, PURCHASE_REQUEST, wentOnWithItem } from '../approvals/requests.js';
import { changedBy, refuseHeld } from '../approvals/waiting.js';
import type { Ctx, Row } from '../context.js';
import { pressedBy, refuseUnseen } from '../pressed.js';
import { endRequest, move, moved, orderNaming, workOut } from './requests.js';

/** The buttons of a purchase request and of its lines: rule 46 of docs/stages/02/design.md. Its writer presses the first ones, and Purchasing the others. */

type RequestButton = ActionContext<'erp_purchase_request', unknown>;
type LineButton = ActionContext<'erp_purchase_request_line', unknown>;

const pressedByWriter = (ctx: RequestButton) => {
  refuseUnseen(ctx);
  if (ctx.record.owner_id !== ctx.user!.id) throw { code: 'NOT_YOUR_REQUEST', params: { document: ctx.record.request_number } };
  return ctx.recordId;
};

/** For every button but Submit: a request that a request for approval holds stays as it is. */
const moveUnheld = async (...[ctx, id, from, to]: Parameters<typeof move>) => {
  const request = await move(ctx, id, from, to);
  await refuseHeld(ctx, 'erp_purchase_request', request, 'request_number');
  return request;
};

/**
 * Submit. The status changes first, and whatever is refused is refused by what is read after that: a line that is saved meanwhile is on the request, or
 * refused by its hook. No purchase order that is not cancelled names a line of a draft, so nothing is ordered yet. Somebody else may have to agree: rule 343 of
 * docs/stages/07/design.md.
 */
export const submitRequest = async (input: ShownLines, ctx: RequestButton) => {
  const id = pressedByWriter(ctx);
  const Line = ctx.api.object('erp_purchase_request_line');
  return withApproval(ctx, PURCHASE_REQUEST, id, shownLines(input), (press) => ctx.api.transaction(async () => {
    const Request = ctx.api.object('erp_purchase_request');
    const taken = await takeAsShown(press, async (where) => (await Request.update({ status: 'submitted' }, { multi: true, where: { id, status: 'draft', ...where } })) === 1);
    const request = await moved(ctx, id, taken);
    const { request_number: document } = request;
    await refuseWaitingAtPress(ctx, press, PURCHASE_REQUEST, request);
    const lines = await Line.find({ where: { purchase_request: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
    if (!lines.length) throw { code: 'REQUEST_WITHOUT_LINES', params: { document } };
    if (lines.length > 500) throw { code: 'REQUEST_TOO_LONG', params: { document, lines: String(await Line.count({ where: { purchase_request: id } })) } };
    const worked = await workOut(ctx, document!, lines);
    const wentOn = await approvalOfRequest(ctx, press, request, lines, worked);
    for (const line of worked) await Line.update(line);
    await Request.update({ id, ...wentOn });
    if (press.approvedByPressing) return { outcome: 'approved', lines: String(lines.length) };
  }, { require: true }));
};

/** Withdraw. The states of a request in docs/stages/02/design.md. The status changes before it looks for orders: one that is made meanwhile waits, and finds a draft. */
export const withdrawRequest = async (_input: unknown, ctx: RequestButton) => {
  const id = pressedByWriter(ctx);
  const Line = ctx.api.object('erp_purchase_request_line');
  return ctx.api.transaction(async () => {
    const { request_number: document } = await moveUnheld(ctx, id, 'submitted', 'draft');
    const order = await orderNaming(ctx, { purchase_request: id });
    if (order) throw { code: 'REQUEST_IS_ORDERED', params: { document, order } };
    for (const line of await Line.find({ where: { purchase_request: id, base_quantity: { $ne: null } }, limit: 1000 }))
      await Line.update({ id: line.id, base_units_per_unit: null, base_quantity: null, ordered_quantity: null, open_quantity: null, search_text: null });
  }, { require: true });
};

/**
 * Delete Draft and Delete Line. The request is taken first, by a write that changes nothing, on condition that it is still a draft: rule 8, as `draftOnly` in
 * src/logic/drafts.ts. One that waits for an approval goes with its request, but no line of it does.
 */
const deleteDraft = (ctx: Ctx, request: string, check: (request: Row) => Promise<void> | void, remove: () => Promise<unknown>) =>
  ctx.api.transaction(async () => {
    const Request = ctx.api.object('erp_purchase_request');
    const taken = await Request.update({ status: 'draft' }, { multi: true, where: { id: request, status: 'draft', owner_id: ctx.user!.id } });
    const found = await Request.findOne({ where: { id: request } });
    if (!found) throw { code: 'DOCUMENT_NOT_FOUND' };
    const params = { document: found.request_number };
    if (found.owner_id !== ctx.user!.id) throw { code: 'NOT_YOUR_REQUEST', params };
    if (found.status === 'submitted') throw { code: 'REQUEST_IS_SUBMITTED', reason: 'change', params };
    if (found.status === 'rejected') throw { code: 'REQUEST_IS_REJECTED', params };
    if (taken !== 1) throw { code: 'REQUEST_IS_CLOSED', params };
    await check(found);
    await remove();
  }, { require: true });

export const deleteRequest = async (_input: unknown, ctx: RequestButton) => {
  refuseUnseen(ctx);
  return deleteDraft(ctx, ctx.recordId, () => {}, () => ctx.api.object('erp_purchase_request').delete({ where: { id: ctx.recordId } }));
};

export const deleteRequestLine = async (_input: unknown, ctx: LineButton) => {
  refuseUnseen(ctx);
  return deleteDraft(ctx, ctx.record.purchase_request, (request) => refuseHeld(ctx, 'erp_purchase_request', request, 'request_number'), () => ctx.api.object('erp_purchase_request_line').delete({ where: { id: ctx.recordId } }));
};

const DECIDES = 'erp_decide_on_requests';

/** Reject. The reason is written last and by itself: that is what the hook and the flow of the notice go by (src/flows/rejected-request-notice.flow.ts). */
export const rejectRequest = async (input: { reason?: string }, ctx: RequestButton) => {
  pressedBy(ctx, DECIDES);
  const id = ctx.recordId;
  const rejection_reason = String(input.reason ?? '').trim();
  if (!rejection_reason) throw { code: 'REJECTED_WITHOUT_REASON', params: { document: ctx.record.request_number } };
  return ctx.api.transaction(async () => {
    const { request_number: document } = await moveUnheld(ctx, id, 'submitted', 'rejected');
    const order = await orderNaming(ctx, { purchase_request: id });
    if (order) throw { code: 'REQUEST_IS_ORDERED', reason: 'reject', params: { document, order } };
    await endRequest(ctx, id);
    await ctx.api.object('erp_purchase_request').update({ id, rejection_reason });
  }, { require: true });
};

export const closeRequest = async (_input: unknown, ctx: RequestButton) => {
  pressedBy(ctx, DECIDES);
  return ctx.api.transaction(async () => {
    await moveUnheld(ctx, ctx.recordId, 'submitted', 'closed');
    await endRequest(ctx, ctx.recordId);
  }, { require: true });
};

/**
 * Set Item. The request is held first, so nobody orders the line meanwhile. A warehouse that is not named stays, but a service has none. The unit that the writer
 * entered stays too, because nobody but them knows what was meant by it.
 */
export const setRequestedItem = async (input: { item?: string; warehouse?: string | null }, ctx: LineButton) => {
  pressedBy(ctx, DECIDES);
  const id = ctx.recordId;
  const Line = ctx.api.object('erp_purchase_request_line');
  return ctx.api.transaction(async () => {
    const request = await moveUnheld(ctx, ctx.record.purchase_request, 'submitted', 'submitted');
    const { request_number: document } = request;
    const line = await Line.findOne({ where: { id } });
    const item = await ctx.api.object('erp_item').findOne({ where: { id: input.item } });
    if (!line || !item) throw { code: 'DOCUMENT_NOT_FOUND' };
    const order = await orderNaming(ctx, id);
    if (order) throw { code: 'REQUEST_IS_ORDERED', reason: 'item', params: { document, order, line: String(line.line_number) } };
    const warehouse = input.warehouse || (item.kind === 'service' ? null : line.warehouse) || null;
    const refuseUnit = (params: Record<string, string>, unit: string, units: string[]) => {
      throw { code: 'UNIT_NOT_OF_REQUESTED', params: { ...params, document: document!, unit, units } };
    };
    const [next] = await workOut(ctx, document!, [{ ...line, item: item.id, warehouse, base_unit: null, settled: item.id === line.item }], refuseUnit);
    await Line.update({ ...next, item: item.id, warehouse, item_set: true });
    const went_on_version = item.id === line.item ? undefined : wentOnWithItem(request, line, item.id, next.base_quantity);
    // Whoever sets it has written the request too: rule 345 of docs/stages/07/design.md.
    const written = { ...changedBy(ctx, request), ...(went_on_version && { went_on_version }) };
    if (Object.keys(written).length) await ctx.api.object('erp_purchase_request').update({ id: request.id, ...written });
  }, { require: true });
};
