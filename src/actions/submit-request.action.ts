import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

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
  ...notBuiltYet([], 'one record', true),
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
  ...notBuiltYet([], 'one record', true),
});
