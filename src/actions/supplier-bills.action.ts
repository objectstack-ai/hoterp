import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** What suppliers bill and credit: rules 59, 60 and 69 to 72 of docs/stages/03/design.md. Card 6 of stage 3 owns this file. */
const makes = {
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money'],
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_money'], 'ticked lines'),
};
const bill = {
  ...makes,
  label: 'Bill',
  icon: 'receipt',
  description: 'Makes a draft of what was received and is not billed yet, to be compared with the paper.',
};
const credit = { ...makes, label: 'Credit', icon: 'receipt-text', description: 'Makes a draft credit of what was billed and went back or never came.' };
const forAgents = (what: string) => ({
  exposed: true,
  requiresConfirmation: true,
  description: `Makes draft suppliers' bills for ${what}, with what was received and is not billed yet, at the prices of the orders. Somebody compares them with the paper before they are posted.`,
});
/** A record and a ticked one: with one row ticked, a list offers what is in the row's own menu. */
const BOTH = { locations: ['record' as const, 'record_row' as const] };

export const BillPurchaseOrders = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_purchase_orders', objectName: 'erp_purchase_order', order: 3,
  visible: P`record.status in ['confirmed', 'closed'] && record.billed != 'all'`, ai: forAgents('purchase orders'),
});
export const BillPurchaseLines = defineAction({
  ...bill, ...TICKED_ROWS, name: 'erp_bill_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_bill_quantity > 0`, ai: forAgents('lines of purchase orders'),
});
export const BillReceipts = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_receipts', objectName: 'erp_purchase_receipt', order: 3, visible: P`record.status == 'posted' && record.kind == 'receipt'`, ai: forAgents('posted receipts'),
});
export const BillBoughtGoods = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_bought_goods', label: "Enter Supplier's Bill", objectName: 'erp_stock_movement', order: 3,
  visible: P`record.status == 'posted' && record.reason == 'purchase' && record.supplier != null`, ai: forAgents('posted movements that received goods without an order'),
});
export const BillBoughtLines = defineAction({
  ...bill, ...TICKED_ROWS, name: 'erp_bill_bought_lines', label: "Enter Supplier's Bill", objectName: 'erp_stock_movement_line',
  visible: P`record.to_bill_quantity > 0 && record.supplier != null`, ai: forAgents('lines of posted movements that received goods without an order'),
});
export const CreditPurchaseOrders = defineAction({
  ...credit, ...BOTH, name: 'erp_credit_purchase_orders', objectName: 'erp_purchase_order', order: 4,
  visible: P`record.status in ['confirmed', 'closed'] && has(record.billed) && record.billed in ['partly', 'all']`,
});
export const CreditPurchaseLines = defineAction({
  ...credit, ...TICKED_ROWS, name: 'erp_credit_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_credit_quantity > 0`,
});

const onBill = { objectName: 'erp_purchase_bill', type: 'script' as const, refreshAfter: true };

export const PostPurchaseBill = defineAction({
  ...onBill,
  name: 'erp_post_purchase_bill',
  label: 'Post',
  icon: 'check',
  variant: 'primary',
  order: 1,
  ...BOTH,
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.bill_number }}? A posted bill can no longer be changed, only credited or reversed.',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Posts a draft bill or credit of a supplier: from then on it is owed. It is refused while its total differs from the paper, or a difference from the order was not accepted.',
  },
  ...notBuiltYet(['erp_enter_money'], 'ticked lines'),
});

export const ReversePurchaseBill = defineAction({
  ...onBill,
  name: 'erp_reverse_purchase_bill',
  label: 'Reverse',
  icon: 'undo-2',
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new document with the opposite amounts, for a bill that should never have been entered. {{ record.bill_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [{ name: 'bill_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the bill and not later than today.' }],
  ...notBuiltYet(['erp_manage_money']),
});

export const AcceptDifference = defineAction({
  ...onBill,
  name: 'erp_accept_difference',
  label: 'Accept Difference',
  icon: 'thumbs-up',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_accept_differences'],
  visible: P`record.status == 'draft' && record.difference_accepted_by == null && record.kind != 'opening' && record.kind != 'settled_outside'`,
  confirmText: 'Accept what {{ record.bill_number }} asks for beyond the order? A later change of the bill takes this back.',
  ...notBuiltYet(['erp_accept_differences']),
});

export const ChangePurchaseBillDueDate = defineAction({
  ...onBill,
  name: 'erp_change_purchase_bill_due_date',
  label: 'Change Due Date',
  icon: 'calendar',
  order: 5,
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'posted' && record.kind != 'credit'`,
  description: 'Only the due date changes. The bill stays posted.',
  submitText: 'Change Due Date',
  params: [{ name: 'due_date', label: 'Due Date', type: 'date', required: true, helpText: 'Not earlier than the bill.' }],
  ...notBuiltYet(['erp_enter_money']),
});

export const PayPayables = defineAction({
  ...makes,
  ...TICKED_ROWS,
  name: 'erp_pay_payables',
  label: 'Pay',
  icon: 'banknote',
  objectName: 'erp_payable',
  visible: P`record.open_amount > 0`,
  description: 'Makes a draft payment of what is ticked: one for each supplier and currency.',
});
