import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { acceptDifference } from '../logic/money/accept-difference.js';
import { billBoughtGoods, billBoughtLines, billPurchaseLines, billPurchaseOrders, billReceipts, settleBoughtLines, settlePurchaseLines } from '../logic/money/bill-suppliers.js';
import { creditBoughtLines, creditPurchaseBill, creditPurchaseLines, creditPurchaseOrders } from '../logic/money/credit-suppliers.js';
import { payPayables, payPurchaseBill } from '../logic/money/pay.js';
import { changePurchaseBillDueDate, postPurchaseBill, reversePurchaseBill } from '../logic/money/supplier-bill-buttons.js';
import { BILLING_REFUSALS, draftBills, notBilled } from '../money/billing.js';
import { CREDITING_REFUSALS, draftCredits, NOT_CREDITED } from '../money/crediting.js';
import { DRAFT_PAYMENTS, NOT_PAID, PAY_REFUSALS } from '../money/pay.js';
import { ACCEPT_REFUSALS, DUE_DATE_REFUSALS, POST_PURCHASE_BILL_REFUSALS, REVERSE_BILL_REFUSALS } from '../money/posting-bills.js';
import { refusals } from '../posting/refusals.js';
import { POST_TEXTS } from './sales-bills.action.js';
import { TICKED_ROWS } from './ticked.js';

/** What suppliers bill and credit: rules 59, 60 and 69 to 72 of docs/stages/03/design.md. Card 6 of stage 3 owns this file. The buttons are those of bills to customers (bill-customers.action.ts, sales-bills.action.ts). */
const works = { capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 };
const makes = { ...works, type: 'script' as const, requiredPermissions: ['erp_enter_money'], refreshAfter: true };
const bill = {
  ...makes,
  label: 'Bill',
  icon: 'receipt',
  description: 'Makes a draft of what was received and is not billed yet, to be compared with the paper.',
  resultDialog: draftBills('purchase'),
  texts: notBilled('purchase'),
  refusals: refusals(...BILLING_REFUSALS, 'BILL_NEEDS_COSTS'),
};
const credit = {
  ...makes,
  label: 'Credit',
  icon: 'receipt-text',
  description: 'Makes a draft credit of what was billed and went back or never came, to be compared with the paper.',
  resultDialog: draftCredits('purchase'),
  texts: NOT_CREDITED,
  refusals: refusals(...CREDITING_REFUSALS, 'BILL_NEEDS_COSTS'),
};
const forAgents = (what: string) => ({
  exposed: true,
  requiresConfirmation: true,
  description: `Makes draft suppliers' bills for ${what}, with what was received and is not billed yet, at the prices of the orders. Somebody compares them with the paper before they are posted. The answer names in \`not_settled\` the lines of which something still waits for inspection or is held.`,
});
/** A record and a ticked one: with one row ticked, a list offers what is in the row's own menu. */
const BOTH = { locations: ['record' as const, 'record_row' as const] };

export const BillPurchaseOrders = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_purchase_orders', objectName: 'erp_purchase_order', order: 3,
  visible: P`record.status in ['confirmed', 'closed'] && record.billed != 'all'`, ai: forAgents('purchase orders'),
  handler: billPurchaseOrders,
});
export const BillPurchaseLines = defineAction({
  ...bill, ...TICKED_ROWS, name: 'erp_bill_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_bill_quantity > 0`, ai: forAgents('lines of purchase orders'),
  handler: billPurchaseLines,
});
export const BillReceipts = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_receipts', objectName: 'erp_purchase_receipt', order: 3, visible: P`record.status == 'posted' && record.kind == 'receipt'`, ai: forAgents('posted receipts'),
  handler: billReceipts,
});
export const BillBoughtGoods = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_bought_goods', label: "Enter Supplier's Bill", objectName: 'erp_stock_movement', order: 3,
  visible: P`record.status == 'posted' && record.reason == 'purchase' && record.supplier != null`, ai: forAgents('posted movements that received goods without an order'),
  handler: billBoughtGoods,
});
export const BillBoughtLines = defineAction({
  ...bill, ...TICKED_ROWS, name: 'erp_bill_bought_lines', label: "Enter Supplier's Bill", objectName: 'erp_stock_movement_line',
  visible: P`record.to_bill_quantity > 0 && record.supplier != null`, ai: forAgents('lines of posted movements that received goods without an order'),
  handler: billBoughtLines,
});

const settle = {
  ...bill,
  ...TICKED_ROWS,
  label: 'Settled Outside',
  icon: 'archive',
  order: 5,
  requiredPermissions: ['erp_manage_money'],
  description: 'For goods that were billed in the old system, or that the supplier gave away. Makes drafts that take them off this list once they are posted. Nobody owes them.',
  submitText: 'Make Drafts',
  params: [{ name: 'note', label: 'Note', type: 'textarea' as const, required: true, helpText: 'Where this was billed, or why nothing is owed for it.' }],
  refusals: refusals(...BILLING_REFUSALS, 'BILL_NEEDS_COSTS', 'BILL_NOT_POSTED'),
};
export const SettlePurchaseLines = defineAction({
  ...settle, name: 'erp_settle_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_bill_quantity > 0`, handler: settlePurchaseLines,
});
export const SettleBoughtLines = defineAction({
  ...settle, name: 'erp_settle_bought_lines', objectName: 'erp_stock_movement_line', visible: P`record.to_bill_quantity > 0 && record.supplier != null`,
  handler: settleBoughtLines,
});

export const CreditPurchaseOrders = defineAction({
  ...credit, ...BOTH, name: 'erp_credit_purchase_orders', objectName: 'erp_purchase_order', order: 4,
  visible: P`record.status in ['confirmed', 'closed'] && has(record.billed) && record.billed in ['partly', 'all']`,
  handler: creditPurchaseOrders,
});
export const CreditPurchaseLines = defineAction({
  ...credit, ...TICKED_ROWS, name: 'erp_credit_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_credit_quantity > 0`,
  handler: creditPurchaseLines,
});
/** Goods without an order whose receipt was reversed after they were billed. */
export const CreditBoughtLines = defineAction({
  ...credit, ...TICKED_ROWS, name: 'erp_credit_bought_lines', objectName: 'erp_stock_movement_line', visible: P`record.not_here_quantity > 0`,
  handler: creditBoughtLines,
});
export const CreditPurchaseBill = defineAction({
  ...credit,
  ...BOTH,
  name: 'erp_credit_purchase_bill',
  objectName: 'erp_purchase_bill',
  order: 4,
  visible: P`record.status == 'posted' && record.kind in ['bill', 'settled_outside']`,
  submitText: 'Credit',
  params: [{
    name: 'price_only', label: 'Price Only', type: 'boolean',
    helpText: 'For money and no goods, as when a price was too high, and for goods that a stock movement sent back. The draft has each line of the bill: enter what the paper says, and delete the other lines.',
  }],
  handler: creditPurchaseBill,
});

const onBill = { ...works, objectName: 'erp_purchase_bill', type: 'script' as const, refreshAfter: true };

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
  successMessage: '{{ record.bill_number }} is posted.',
  texts: POST_TEXTS,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Posts a draft bill or credit of a supplier: from then on it is owed. It is refused while its total differs from the paper, or a difference from the order was not accepted.',
  },
  refusals: refusals(...POST_PURCHASE_BILL_REFUSALS),
  handler: postPurchaseBill,
  capabilities: [...works.capabilities, 'log'],
});

export const ReversePurchaseBill = defineAction({
  ...onBill,
  name: 'erp_reverse_purchase_bill',
  label: 'Reverse',
  icon: 'undo-2',
  // After everything else, so that it is not the first button of a posted bill.
  order: 30,
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new document with the opposite amounts, for a bill that should never have been entered. {{ record.bill_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [{ name: 'bill_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the bill and not later than today.' }],
  successMessage: '{{ record.bill_number }} is reversed by {{ result.bill_number }}.',
  refusals: refusals(...REVERSE_BILL_REFUSALS),
  handler: reversePurchaseBill,
});

export const AcceptDifference = defineAction({
  ...onBill,
  name: 'erp_accept_difference',
  label: 'Accept Difference',
  icon: 'thumbs-up',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_accept_differences'],
  visible: P`record.status == 'draft' && record.kind != 'opening' && record.kind != 'settled_outside'`,
  confirmText: 'Accept what {{ record.bill_number }} asks for beyond the order? A later change of the bill takes this back.',
  successMessage: 'The difference on {{ record.bill_number }} is accepted. Accounts can post it now.',
  refusals: refusals(...ACCEPT_REFUSALS),
  handler: acceptDifference,
});

export const ChangePurchaseBillDueDate = defineAction({
  ...onBill,
  name: 'erp_change_purchase_bill_due_date',
  label: 'Change Due Date',
  icon: 'calendar',
  order: 5,
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  // Rule 54, and an opening item that we owe.
  visible: P`record.status == 'posted' && (record.kind == 'bill' || (record.kind == 'opening' && record.total > 0))`,
  description: 'Only the due date changes. The bill stays posted.',
  submitText: 'Change Due Date',
  params: [{ name: 'due_date', label: 'Due Date', type: 'date', required: true, helpText: 'Not earlier than the bill.' }],
  successMessage: 'The due date of {{ record.bill_number }} is changed.',
  refusals: refusals(...DUE_DATE_REFUSALS),
  handler: changePurchaseBillDueDate,
});

/** Of a posted bill, while something is open on it. The draft it makes is opened. */
export const PayPurchaseBill = defineAction({
  ...onBill,
  name: 'erp_pay_purchase_bill',
  label: 'Pay',
  icon: 'banknote',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'posted' && record.open_amount != null && record.open_amount > 0`,
  description: 'Makes a draft payment of what is open on {{ record.bill_number }}. Post it when the money has been sent.',
  submitText: 'Make Draft',
  params: [{ name: 'money_account', label: 'Money Account', type: 'lookup', reference: 'erp_money_account', required: true, helpText: 'Where the money leaves from. It can be changed on the draft.' }],
  successMessage: 'Draft {{ result.number }} is made. Check it and post it.',
  outcomeMessages: { not_here: 'Draft {{ result.number }} is made. Not all that was billed is here: {{ result.not_here }}.' },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_supplier_payment/record/${result.id}' },
  refusals: refusals(...PAY_REFUSALS),
  handler: payPurchaseBill,
});

export const PayPayables = defineAction({
  ...makes,
  ...TICKED_ROWS,
  name: 'erp_pay_payables',
  label: 'Pay',
  icon: 'banknote',
  objectName: 'erp_payable',
  // Below zero too: the list sends only the ticked rows for which this holds, and a ticked credit is used in the payment.
  visible: P`record.open_amount != 0`,
  description: 'Makes a draft payment of what is ticked: one for each supplier and currency.',
  submitText: 'Make Drafts',
  params: [{ name: 'money_account', label: 'Money Account', type: 'lookup', reference: 'erp_money_account', required: true, helpText: 'Where the money leaves from. It can be changed on each draft.' }],
  resultDialog: DRAFT_PAYMENTS,
  texts: NOT_PAID,
  refusals: refusals(...PAY_REFUSALS),
  handler: payPayables,
});
