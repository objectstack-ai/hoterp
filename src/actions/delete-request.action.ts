import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { refusals } from '../posting/refusals.js';

/**
 * Its writer deletes a draft request, or a line of it. These are buttons of ours and not the platform's Delete, because every member holds the set
 * *Employee*, and 19.0.0 lets no set that everybody holds delete anything, not even what they wrote (objectstack-ai/objectstack#40588, which leaves out
 * lines).
 *
 * The request is taken first, by a write that changes nothing, on condition that it is still a draft: rule 8, as `draftOnly` in src/posting/drafts.ts.
 */
const deleting = (what: 'request' | 'line') => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_YOUR_REQUEST', 'REQUEST_IS_SUBMITTED', 'REQUEST_IS_REJECTED', 'REQUEST_IS_CLOSED'),
  body: {
    language: 'js' as const,
    source: `
if (!ctx.user || !ctx.recordId || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const Request = ctx.api.object('erp_purchase_request');
return ctx.api.transaction(async () => {
  const id = ${what === 'line' ? 'ctx.record.purchase_request' : 'ctx.recordId'};
  const taken = await Request.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft', owner_id: ctx.user.id } });
  const request = await Request.findOne({ where: { id } });
  if (!request) throw { code: 'DOCUMENT_NOT_FOUND' };
  const params = { document: request.request_number };
  if (request.owner_id !== ctx.user.id) throw { code: 'NOT_YOUR_REQUEST', params };
  if (request.status === 'submitted') throw { code: 'REQUEST_IS_SUBMITTED', reason: 'change', params };
  if (request.status === 'rejected') throw { code: 'REQUEST_IS_REJECTED', params };
  if (taken !== 1) throw { code: 'REQUEST_IS_CLOSED', params };
  await ${what === 'line' ? "ctx.api.object('erp_purchase_request_line')" : 'Request'}.delete({ where: { id: ctx.recordId } });
}, { require: true });
`,
    capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
    timeoutMs: 5_000,
  },
});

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
  ...deleting('request'),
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
  ...deleting('line'),
});
