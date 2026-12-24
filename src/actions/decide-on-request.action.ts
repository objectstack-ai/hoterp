import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { refusals } from '../posting/refusals.js';
import { REQUEST_BUTTON_REFUSALS, requestButtonBody } from '../posting/requests.js';

const DECIDES = `
if (!ctx.user || !ctx.recordId || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_decide_on_requests')) throw { code: 'NOT_ALLOWED' };
const id = ctx.recordId;
`;

/** The reason is written last and by itself: that is what the hook and the flow of the notice go by (src/flows/rejected-request-notice.flow.ts). */
const REJECT = `${DECIDES}
const rejection_reason = String(input.reason ?? '').trim();
if (!rejection_reason) throw { code: 'REJECTED_WITHOUT_REASON', params: { document: ctx.record.request_number } };
return ctx.api.transaction(async () => {
  const { request_number: document } = await move(id, 'submitted', 'rejected');
  const order = await orderNaming({ purchase_request: id });
  if (order) throw { code: 'REQUEST_IS_ORDERED', reason: 'reject', params: { document, order } };
  await endRequest(id);
  await Request.update({ id, rejection_reason });
}, { require: true });
`;

const CLOSE = `${DECIDES}
return ctx.api.transaction(async () => {
  await move(id, 'submitted', 'closed');
  await endRequest(id);
}, { require: true });
`;

/**
 * The request is held first, so nobody orders the line meanwhile. A warehouse that is not named stays, but a service has none. The unit that the writer
 * entered stays too, because nobody but them knows what was meant by it.
 */
const SET_ITEM = `${DECIDES}
return ctx.api.transaction(async () => {
  const { request_number: document } = await move(ctx.record.purchase_request, 'submitted', 'submitted');
  const line = await Line.findOne({ where: { id } });
  const item = await ctx.api.object('erp_item').findOne({ where: { id: input.item } });
  if (!line || !item) throw { code: 'DOCUMENT_NOT_FOUND' };
  const order = await orderNaming(id);
  if (order) throw { code: 'REQUEST_IS_ORDERED', reason: 'item', params: { document, order, line: String(line.line_number) } };
  const warehouse = input.warehouse || (item.kind === 'service' ? null : line.warehouse) || null;
  const refuseUnit = (params, unit, units) => { throw { code: 'UNIT_NOT_OF_REQUESTED', params: { ...params, document, unit, units: units.join(', ') } }; };
  const [next] = await workOut([{ ...line, item: item.id, warehouse, base_unit: null, settled: item.id === line.item }], refuseUnit);
  await Line.update({ ...next, item: item.id, warehouse });
}, { require: true });
`;

/** What Purchasing does with a submitted request besides ordering it. Rejected and closed are final. */
export const RejectRequest = defineAction({
  name: 'erp_reject_request',
  label: 'Reject',
  objectName: 'erp_purchase_request',
  icon: 'circle-x',
  type: 'script',
  variant: 'danger',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_requests'],
  visible: P`record.status == 'submitted'`,
  description: 'For good. The one who wrote it is told, with your reason.',
  submitText: 'Reject',
  params: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true }],
  successMessage: '{{ record.request_number }} is rejected.',
  refreshAfter: true,
  refusals: refusals(...REQUEST_BUTTON_REFUSALS, 'NOT_ALLOWED', 'REQUEST_IS_ORDERED', 'REJECTED_WITHOUT_REASON'),
  body: requestButtonBody(REJECT),
});

export const CloseRequest = defineAction({
  name: 'erp_close_request',
  label: 'Close',
  objectName: 'erp_purchase_request',
  icon: 'archive',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_requests'],
  visible: P`record.status == 'submitted'`,
  confirmText: 'Close {{ record.request_number }}? What is still open on it will not be ordered any more. That is for good.',
  successMessage: '{{ record.request_number }} is closed.',
  refreshAfter: true,
  refusals: refusals(...REQUEST_BUTTON_REFUSALS, 'NOT_ALLOWED'),
  body: requestButtonBody(CLOSE),
});

/** Rule 46: nothing else on the line changes, and only while no purchase order that is not cancelled names it. */
export const SetRequestedItem = defineAction({
  name: 'erp_set_requested_item',
  label: 'Set Item',
  objectName: 'erp_purchase_request_line',
  icon: 'package-search',
  type: 'script',
  order: 2,
  locations: ['record', 'record_related'],
  requiredPermissions: ['erp_decide_on_requests'],
  visible: P`record.request_status == 'submitted'`,
  description: 'Says which item is meant and where it goes, so that the line can be ordered.',
  submitText: 'Save',
  params: [
    { name: 'item', label: 'Item', type: 'lookup', reference: 'erp_item', required: true, defaultFromRow: true },
    { name: 'warehouse', label: 'Warehouse', type: 'lookup', reference: 'erp_warehouse', defaultFromRow: true, helpText: 'A service has none.' },
  ],
  successMessage: 'The item is set.',
  refreshAfter: true,
  refusals: refusals(...REQUEST_BUTTON_REFUSALS, 'NOT_ALLOWED', 'REQUEST_IS_ORDERED', 'UNIT_NOT_OF_REQUESTED'),
  body: requestButtonBody(SET_ITEM),
});
