import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { deleteRequest, deleteRequestLine } from '../logic/requests/request-buttons.js';
import { refusals } from '../posting/refusals.js';

/**
 * Its writer deletes a draft request, or a line of it. These are buttons of ours and not the platform's Delete, because every member holds the set
 * *Employee*, and 19.0.0 lets no set that everybody holds delete anything, not even what they wrote (objectstack-ai/objectstack#40588, which leaves out
 * lines).
 */
const mayRefuse = refusals('DOCUMENT_NOT_FOUND', 'NOT_YOUR_REQUEST', 'REQUEST_IS_SUBMITTED', 'REQUEST_IS_REJECTED', 'REQUEST_IS_CLOSED');

export const DeleteRequest = defineAction({
  name: 'erp_delete_request',
  label: 'Delete Draft',
  objectName: 'erp_purchase_request',
  icon: 'trash-2',
  type: 'script',
  variant: 'danger',
  order: 9,
  locations: ['record'],
  visible: P`record.status == 'draft' && record.owner_id == current_user.id`,
  confirmText: 'Delete {{ record.request_number }} with its lines?',
  successMessage: '{{ record.request_number }} is deleted.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_request' },
  refusals: mayRefuse,
  handler: deleteRequest,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 5_000,
});

export const DeleteRequestLine = defineAction({
  name: 'erp_delete_request_line',
  label: 'Delete Line',
  objectName: 'erp_purchase_request_line',
  icon: 'trash-2',
  type: 'script',
  variant: 'danger',
  order: 9,
  locations: ['record_related'],
  visible: P`record.request_status == 'draft' && record.request_owner == current_user.id`,
  confirmText: 'Delete line {{ record.line_number }}?',
  successMessage: 'Line {{ record.line_number }} is deleted.',
  refreshAfter: true,
  refusals: { ...mayRefuse, ...refusals('WAITS_FOR_APPROVAL') },
  handler: deleteRequestLine,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 5_000,
});
