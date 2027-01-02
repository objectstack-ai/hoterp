import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { submitRequest, withdrawRequest } from '../logic/requests/request-buttons.js';
import { approvedLines, ASKING_REFUSALS, asked, shownOnPage } from '../posting/approvals.js';
import { refusals } from '../posting/refusals.js';
import { REQUEST_BUTTON_REFUSALS } from '../posting/requests.js';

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
  description: 'Submit {{ record.request_number }}? Purchasing can order it then. Until they do, you can withdraw it.',
  submitText: 'Submit',
  params: shownOnPage('line_count'),
  successMessage: '{{ record.request_number }} is submitted.',
  outcomeMessages: { ...asked('request_number', 'Submit'), approved: approvedLines('request_number', 'submitted') },
  refreshAfter: true,
  refusals: refusals(...REQUEST_BUTTON_REFUSALS, 'NOT_YOUR_REQUEST', 'REQUEST_WITHOUT_LINES', 'REQUEST_TOO_LONG', ...ASKING_REFUSALS),
  handler: submitRequest,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  handler: withdrawRequest,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
