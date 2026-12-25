import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Payments of customers and to suppliers: rules 61 to 68 of docs/stages/03/design.md. Card 5 of stage 3 owns this file. */
const post = (from: string) => ({
  label: 'Post',
  icon: 'check',
  type: 'script' as const,
  variant: 'primary' as const,
  order: 1,
  locations: ['record' as const],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.payment_number }}? A posted payment can no longer be changed, only reversed.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: `Posts a draft payment ${from}: what its lines name is paid with it, and the rest stays open. A posted payment cannot be edited, only reversed.`,
  },
  ...notBuiltYet(['erp_enter_money']),
});
const reverse = {
  label: 'Reverse',
  icon: 'undo-2',
  type: 'script' as const,
  locations: ['record' as const],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new payment with the opposite amounts, for a returned cheque for example. What {{ record.payment_number }} paid is open again.',
  submitText: 'Reverse',
  params: [{ name: 'payment_date', label: 'Date', type: 'date' as const, helpText: 'Leave empty for today. Not earlier than the payment and not later than today.' }],
  refreshAfter: true,
  ...notBuiltYet(['erp_manage_money']),
};
const propose = {
  label: 'Propose',
  icon: 'wand-sparkles',
  type: 'script' as const,
  order: 2,
  locations: ['record' as const],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'draft'`,
  description: 'Fills the lines with what is open, the oldest due date first, until the amount is used.',
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_money']),
};

export const PostCustomerPayment = defineAction({ ...post('from a customer, or back to one'), name: 'erp_post_customer_payment', objectName: 'erp_customer_payment' });
export const PostSupplierPayment = defineAction({ ...post('to a supplier, or back from one'), name: 'erp_post_supplier_payment', objectName: 'erp_supplier_payment' });
export const ReverseCustomerPayment = defineAction({ ...reverse, name: 'erp_reverse_customer_payment', objectName: 'erp_customer_payment' });
export const ReverseSupplierPayment = defineAction({ ...reverse, name: 'erp_reverse_supplier_payment', objectName: 'erp_supplier_payment' });
export const ProposeReceivables = defineAction({ ...propose, name: 'erp_propose_receivables', objectName: 'erp_customer_payment' });
export const ProposePayables = defineAction({ ...propose, name: 'erp_propose_payables', objectName: 'erp_supplier_payment' });
