import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { closeRequest, rejectRequest, setRequestedItem } from '../logic/requests/request-buttons.js';
import { refusals } from '../posting/refusals.js';
import { REQUEST_BUTTON_REFUSALS } from '../posting/requests.js';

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
  handler: rejectRequest,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  handler: closeRequest,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  handler: setRequestedItem,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
