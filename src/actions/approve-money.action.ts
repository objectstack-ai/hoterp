import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { approveCustomerPayment, approvePurchaseBill, approveSupplierPayment, takeCustomerPaymentBack, takePurchaseBillBack, takeSupplierPaymentBack } from '../logic/money/approve.js';
import { APPROVE_REFUSALS, TAKE_APPROVAL_BACK_REFUSALS } from '../money/payments.js';
import { refusals } from '../posting/refusals.js';

/** A large payment, and a large bill without goods, wait for the accounts manager: rule 95 of docs/stages/03/design.md. */
const presses = {
  type: 'script' as const, locations: ['record' as const], requiredPermissions: ['erp_manage_money'], refreshAfter: true, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
};
/** Not while nobody asks for an approval: then the draft says nothing of one. It is there on one that needs none too, because the amounts in Settings may have changed since it was saved. */
const approve = { ...presses, label: 'Approve', icon: 'badge-check', order: 3, refusals: refusals(...APPROVE_REFUSALS) };
const takeBack = {
  ...presses, label: 'Take Approval Back', icon: 'badge-x', order: 4, visible: P`record.status == 'draft' && has(record.approved_amount) && record.approved_amount != null`,
  refusals: refusals(...TAKE_APPROVAL_BACK_REFUSALS),
};
const ofPayment = {
  approve: {
    ...approve, successMessage: '{{ record.payment_number }} is approved. Accounts can post it now.',
    confirmText: 'Approve {{ record.payment_number }}? The approval holds for its amount as it is now, and goes when somebody makes it higher.',
  },
  takeBack: {
    ...takeBack, confirmText: 'Take back the approval of {{ record.payment_number }}? It is posted only when it is approved again.', successMessage: 'The approval of {{ record.payment_number }} is taken back.',
  },
};

export const ApproveCustomerPayment = defineAction({
  ...ofPayment.approve, name: 'erp_approve_customer_payment', objectName: 'erp_customer_payment', handler: approveCustomerPayment,
  visible: P`record.status == 'draft' && record.kind == 'paid_back' && has(record.approval) && record.approval in ['needed', 'not_needed']`,
});
export const ApproveSupplierPayment = defineAction({
  ...ofPayment.approve, name: 'erp_approve_supplier_payment', objectName: 'erp_supplier_payment', handler: approveSupplierPayment,
  visible: P`record.status == 'draft' && record.kind == 'paid' && has(record.approval) && record.approval in ['needed', 'not_needed']`,
});
export const ApprovePurchaseBill = defineAction({
  ...approve, name: 'erp_approve_purchase_bill', objectName: 'erp_purchase_bill', handler: approvePurchaseBill,
  visible: P`record.status == 'draft' && record.kind == 'bill' && has(record.approval) && record.approval in ['needed', 'not_needed']`,
  confirmText: 'Approve what {{ record.bill_number }} asks for beside goods? The approval holds for that amount as it is now, and goes when somebody makes it higher.',
  successMessage: '{{ record.bill_number }} is approved. Accounts can post it now.',
});
export const TakeCustomerPaymentBack = defineAction({ ...ofPayment.takeBack, name: 'erp_take_customer_payment_approval_back', objectName: 'erp_customer_payment', handler: takeCustomerPaymentBack });
export const TakeSupplierPaymentBack = defineAction({ ...ofPayment.takeBack, name: 'erp_take_supplier_payment_approval_back', objectName: 'erp_supplier_payment', handler: takeSupplierPaymentBack });
export const TakePurchaseBillBack = defineAction({
  ...takeBack, name: 'erp_take_purchase_bill_approval_back', objectName: 'erp_purchase_bill', handler: takePurchaseBillBack,
  confirmText: 'Take back the approval of {{ record.bill_number }}? It is posted only when it is approved again.', successMessage: 'The approval of {{ record.bill_number }} is taken back.',
});
