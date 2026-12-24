import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { refusals } from '../posting/refusals.js';
import { REQUEST_BUTTON_REFUSALS, requestButtonBody, WRITER_ONLY } from '../posting/requests.js';

const WRITER = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
${WRITER_ONLY}
const id = ctx.recordId;
`;

/**
 * Rule 46. The status changes first, and whatever is refused is refused by what is read after that: a line that is saved meanwhile is on the request, or
 * refused by its hook. No purchase order that is not cancelled names a line of a draft, so nothing is ordered yet.
 */
const SUBMIT = `${WRITER}
return ctx.api.transaction(async () => {
  const { request_number: document } = await move(id, 'draft', 'submitted');
  const lines = await Line.find({ where: { purchase_request: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!lines.length) throw { code: 'REQUEST_WITHOUT_LINES', params: { document } };
  if (lines.length > 500) throw { code: 'REQUEST_TOO_LONG', params: { document, lines: String(await Line.count({ where: { purchase_request: id } })) } };
  for (const line of await workOut(lines)) await Line.update(line);
}, { require: true });
`;

/** The states of a request in docs/stages/02/design.md. The status changes before it looks for orders: one that is made meanwhile waits, and finds a draft. */
const WITHDRAW = `${WRITER}
return ctx.api.transaction(async () => {
  const { request_number: document } = await move(id, 'submitted', 'draft');
  const order = await orderNaming({ purchase_request: id });
  if (order) throw { code: 'REQUEST_IS_ORDERED', params: { document, order } };
  for (const line of await Line.find({ where: { purchase_request: id, base_quantity: { $ne: null } }, limit: 1000 }))
    await Line.update({ id: line.id, base_units_per_unit: null, base_quantity: null, ordered_quantity: null, open_quantity: null });
}, { require: true });
`;

/** Rule 46: from then on Purchasing can order it, and its writer changes nothing on it unless they withdraw it. */
export const SubmitRequest = defineAction({
  name: 'erp_submit_request',
  label: 'Submit',
  objectName: 'erp_purchase_request',
  icon: 'send',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  visible: P`record.status == 'draft' && record.owner_id == current_user.id`,
  confirmText: 'Submit {{ record.request_number }}? Purchasing can order it then. Until they do, you can withdraw it.',
  successMessage: '{{ record.request_number }} is submitted.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Submits a draft purchase request of the caller, so that Purchasing can order what it asks for.',
  },
  refusals: refusals(...REQUEST_BUTTON_REFUSALS, 'NOT_YOUR_REQUEST', 'REQUEST_WITHOUT_LINES', 'REQUEST_TOO_LONG'),
  body: requestButtonBody(SUBMIT),
});

/** Back to draft, while no purchase order that is not cancelled names one of its lines. */
export const WithdrawRequest = defineAction({
  name: 'erp_withdraw_request',
  label: 'Withdraw',
  objectName: 'erp_purchase_request',
  icon: 'undo-2',
  type: 'script',
  order: 2,
  locations: ['record'],
  visible: P`record.status == 'submitted' && record.owner_id == current_user.id`,
  confirmText: 'Withdraw {{ record.request_number }}? It is a draft again then, and nobody orders it until you submit it.',
  successMessage: '{{ record.request_number }} is a draft again.',
  refreshAfter: true,
  refusals: refusals(...REQUEST_BUTTON_REFUSALS, 'NOT_YOUR_REQUEST', 'REQUEST_IS_ORDERED'),
  body: requestButtonBody(WITHDRAW),
});
