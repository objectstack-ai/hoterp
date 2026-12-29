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
/** Not while nobody asks for an approval: then the draft says nothing of one. It is there on one that needs none too, because the amounts in Settings may have changed since it was saved, and on one that is approved, because another approval is for what the draft says now. */
const approve = {
  ...presses, label: 'Approve', icon: 'badge-check', order: 3,
  // What the page shows as last changed goes along, and *Approve* is refused when the draft has changed since. ⛔ Not `required`: the button says itself what to do when it is missing.
  params: [{ name: 'updated_at', label: 'Last Changed', type: 'datetime' as const, defaultFromRow: true, carryOver: true }],
  submitText: 'Approve',
  refusals: refusals(...APPROVE_REFUSALS),
};
const takeBack = {
  ...presses, label: 'Take Approval Back', icon: 'badge-x', order: 4, visible: P`record.status == 'draft' && has(record.approved_amount) && record.approved_amount != null`,
  refusals: refusals(...TAKE_APPROVAL_BACK_REFUSALS),
};
const ofPayment = {
  approve: {
    ...approve,
    // A dialog and no message: what is approved is to be read, and a message goes away by itself.
    resultDialog: {
      title: 'Approved',
      description: 'If this is not what you meant to approve, press Take Approval Back.',
      acknowledge: 'Close',
      fields: [
        { path: 'document', label: 'Payment', format: 'text' as const },
        { path: 'amount', label: 'Amount', format: 'text' as const },
        { path: 'on_hold', label: 'Although Payments Are on Hold', format: 'text' as const },
        { path: 'left_over', label: 'Left Over, for No Bill and No Order', format: 'text' as const },
        {
          path: 'orders', label: 'Paid in Advance', format: 'table' as const,
          columns: [{ path: 'line', label: 'Line' }, { path: 'order', label: 'Order' }, { path: 'amount', label: 'Amount' }, { path: 'left', label: 'Left to Pay in Advance' }, { path: 'above', label: 'Above It By' }],
        },
      ],
    },
    description: 'Approves {{ record.payment_number }}. The approval holds for its amount as it is now, and goes when somebody makes it higher.',
  },
  takeBack: {
    ...takeBack, confirmText: 'Take back the approval of {{ record.payment_number }}? It is posted only when it is approved again.', successMessage: 'The approval of {{ record.payment_number }} is taken back.',
  },
};

export const ApproveCustomerPayment = defineAction({
  ...ofPayment.approve, name: 'erp_approve_customer_payment', objectName: 'erp_customer_payment', handler: approveCustomerPayment,
  visible: P`record.status == 'draft' && record.kind == 'paid_back' && has(record.approval) && record.approval != null`,
});
export const ApproveSupplierPayment = defineAction({
  ...ofPayment.approve, name: 'erp_approve_supplier_payment', objectName: 'erp_supplier_payment', handler: approveSupplierPayment,
  // Also when the hold was set after the draft was saved, and it does not say yet that it needs one.
  visible: P`record.status == 'draft' && record.kind == 'paid' && ((has(record.approval) && record.approval != null) || (has(record.payments_held_because) && record.payments_held_because != null))`,
});
export const ApprovePurchaseBill = defineAction({
  ...approve, name: 'erp_approve_purchase_bill', objectName: 'erp_purchase_bill', handler: approvePurchaseBill,
  visible: P`record.status == 'draft' && record.kind == 'bill' && has(record.approval) && record.approval != null`,
  description: 'Approves the lines without goods of {{ record.bill_number }}. The approval holds for what they come to now with tax, and goes when somebody makes it higher.',
  successMessage: 'The lines without goods of {{ record.bill_number }} are approved: {{ result.amount }} with tax.',
});
export const TakeCustomerPaymentBack = defineAction({ ...ofPayment.takeBack, name: 'erp_take_customer_payment_approval_back', objectName: 'erp_customer_payment', handler: takeCustomerPaymentBack });
export const TakeSupplierPaymentBack = defineAction({ ...ofPayment.takeBack, name: 'erp_take_supplier_payment_approval_back', objectName: 'erp_supplier_payment', handler: takeSupplierPaymentBack });
export const TakePurchaseBillBack = defineAction({
  ...takeBack, name: 'erp_take_purchase_bill_approval_back', objectName: 'erp_purchase_bill', handler: takePurchaseBillBack,
  confirmText: 'Take back the approval of {{ record.bill_number }}? It is posted only when it is approved again.', successMessage: 'The approval of {{ record.bill_number }} is taken back.',
});
