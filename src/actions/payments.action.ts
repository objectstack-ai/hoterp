import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postCustomerPayment, postSupplierPayment, proposePayables, proposeReceivables, reverseCustomerPayment, reverseSupplierPayment } from '../logic/money/payments.js';
import { POST_PAYMENT_REFUSALS, PROPOSE_REFUSALS, REVERSE_PAYMENT_REFUSALS } from '../money/payments.js';
import { refusals } from '../posting/refusals.js';

/** Payments of customers and to suppliers: rules 62 to 64 and 68 of docs/stages/03/design.md. */
const POSTS = { type: 'script' as const, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 };
const post = (from: string) => ({
  label: 'Post',
  icon: 'check',
  ...POSTS,
  variant: 'primary' as const,
  order: 1,
  locations: ['record' as const],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'draft'`,
  successMessage: '{{ record.payment_number }} is posted.',
  confirmText: 'Post {{ record.payment_number }}? A posted payment can no longer be changed, only reversed.',
  refreshAfter: true,
  refusals: refusals(...POST_PAYMENT_REFUSALS),
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: `Posts a draft payment ${from}: what its lines name is paid with it, and the rest stays open. A posted payment cannot be edited, only reversed.`,
  },
});
const reverse = {
  label: 'Reverse',
  icon: 'undo-2',
  ...POSTS,
  locations: ['record' as const],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new payment with the opposite amounts, for a returned cheque for example. What {{ record.payment_number }} paid is open again.',
  submitText: 'Reverse',
  successMessage: '{{ record.payment_number }} is reversed by {{ result.payment_number }}.',
  params: [{ name: 'payment_date', label: 'Date', type: 'date' as const, helpText: 'Leave empty for today. Not earlier than the payment and not later than today.' }],
  refreshAfter: true,
  refusals: refusals(...REVERSE_PAYMENT_REFUSALS),
};
const propose = {
  label: 'Propose',
  icon: 'wand-sparkles',
  ...POSTS,
  order: 2,
  locations: ['record' as const],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'draft'`,
  description: 'Fills the lines with what is open, the oldest due date first, until the amount is used. What another draft already pays is left out.',
  successMessage: 'The lines are filled in. Check them, then post the payment.',
  outcomeMessages: { used_up: 'Nothing was added, because the lines already use the whole amount.', full: 'The payment has 500 lines now, and no more are posted at once. More is open: enter another payment for it.' },
  refreshAfter: true,
  refusals: refusals(...PROPOSE_REFUSALS),
};

export const PostCustomerPayment = defineAction({ ...post('from a customer, or back to one'), name: 'erp_post_customer_payment', objectName: 'erp_customer_payment', handler: postCustomerPayment });
export const PostSupplierPayment = defineAction({ ...post('to a supplier, or back from one'), name: 'erp_post_supplier_payment', objectName: 'erp_supplier_payment', handler: postSupplierPayment });
export const ReverseCustomerPayment = defineAction({ ...reverse, name: 'erp_reverse_customer_payment', objectName: 'erp_customer_payment', handler: reverseCustomerPayment });
export const ReverseSupplierPayment = defineAction({ ...reverse, name: 'erp_reverse_supplier_payment', objectName: 'erp_supplier_payment', handler: reverseSupplierPayment });
export const ProposeReceivables = defineAction({ ...propose, name: 'erp_propose_receivables', objectName: 'erp_customer_payment', handler: proposeReceivables });
export const ProposePayables = defineAction({ ...propose, name: 'erp_propose_payables', objectName: 'erp_supplier_payment', handler: proposePayables });
