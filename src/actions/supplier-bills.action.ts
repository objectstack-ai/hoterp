import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { billingBody, BILLING_REFUSALS, draftBills, notBilled } from '../money/billing.js';
import { CREDITING_REFUSALS, creditingBody, draftCredits, NOT_CREDITED, postCredit, reverseCredit } from '../money/crediting.js';
import { DRAFT_PAYMENTS, NOT_PAID, PAY_REFUSALS, payingBody } from '../money/pay.js';
import {
  ACCEPT_REFUSALS, acceptingDifference, changingDueDate, DUE_DATE_REFUSALS, POST_PURCHASE_BILL_REFUSALS, postingBill, REVERSE_BILL_REFUSALS, reversingBill,
} from '../money/posting-bills.js';
import { SUPPLIER_CREDITS } from '../money/supplier-bills.js';
import { postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { CREDIT_BILL } from './credit-customers.action.js';
import { onRecord, POST_BILLS, POST_TEXTS } from './sales-bills.action.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** What suppliers bill and credit: rules 59, 60 and 69 to 72 of docs/stages/03/design.md. Card 6 of stage 3 owns this file. The buttons are those of bills to customers (bill-customers.action.ts, sales-bills.action.ts). */
const onTicked = (capability: string, source: string) => `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('${capability}')) throw { code: 'NOT_ALLOWED' };
${source}`;
const pressed = (capability: string, source: string) => billingBody('purchase', onTicked(capability, source));
const credits = (source: string) => creditingBody('purchase', onTicked('erp_enter_money', source));
/** The lines of ticked documents, or ticked lines. */
const OF_DOCUMENTS = (goods: 'orderLines' | 'movementLines', line: string, document: string) => `
const lines = await rowsNaming('${line}', '${document}', ticked, ['${document}']);
return answerBills(await proposeBills({ ${goods}: lines.map(({ id }) => id) }), ticked, (line) => line.${document});`;
const OF_LINES = (goods: 'orderLines' | 'movementLines') => `return answerBills(await proposeBills({ ${goods}: ticked }), ticked, (line) => line.id);`;
/** Of a receipt what it brought, and no more than is to bill of the order line. What is no receipt, or not in force, is left out. */
const OF_RECEIPTS = `
const receipts = await byId('erp_purchase_receipt', ticked);
const isIn = ({ status, kind }) => status === 'posted' && kind === 'receipt';
const brought = await rowsNaming('erp_purchase_receipt_line', 'purchase_receipt', [...receipts.values()].filter(isIn).map(({ id }) => id), ['purchase_receipt', 'order_line', 'base_quantity']);
const atMost = new Map();
for (const { order_line, base_quantity } of brought) atMost.set(order_line, (atMost.get(order_line) ?? 0) + whole(base_quantity));
const proposed = await proposeBills({ orderLines: [...atMost.keys()], atMost });
for (const receipt of receipts.values())
  if (!isIn(receipt)) proposed.lines.push({ line: { purchase_receipt: receipt.id }, document: receipt.receipt_number, why: 'not_traded', drafts: [] });
return answerBills(proposed, ticked, (line) => line.purchase_receipt ?? brought.filter(({ order_line }) => order_line === line.id).map((one) => one.purchase_receipt));`;
const OUTSIDE = (goods: 'orderLines' | 'movementLines') => `
const note = String(input.note ?? '').trim();
if (!note) throw { code: 'BILL_NOT_POSTED', reason: 'settled_note', params: {} };
return answerBills(await proposeBills({ ${goods}: ticked }, { kind: 'settled_outside', note }), ticked, (line) => line.id);`;

const makes = { type: 'script' as const, requiredPermissions: ['erp_enter_money'], refreshAfter: true };
const bill = {
  ...makes,
  label: 'Bill',
  icon: 'receipt',
  description: 'Makes a draft of what was received and is not billed yet, to be compared with the paper.',
  resultDialog: draftBills('purchase'),
  texts: notBilled('purchase'),
  refusals: refusals(...BILLING_REFUSALS),
};
const credit = {
  ...makes,
  label: 'Credit',
  icon: 'receipt-text',
  description: 'Makes a draft credit of what was billed and went back or never came, to be compared with the paper.',
  resultDialog: draftCredits('purchase'),
  texts: NOT_CREDITED,
  refusals: refusals(...CREDITING_REFUSALS),
};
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
  body: pressed('erp_enter_money', OF_DOCUMENTS('orderLines', 'erp_purchase_order_line', 'purchase_order')),
});
export const BillPurchaseLines = defineAction({
  ...bill, ...TICKED_ROWS, name: 'erp_bill_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_bill_quantity > 0`, ai: forAgents('lines of purchase orders'),
  body: pressed('erp_enter_money', OF_LINES('orderLines')),
});
export const BillReceipts = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_receipts', objectName: 'erp_purchase_receipt', order: 3, visible: P`record.status == 'posted' && record.kind == 'receipt'`, ai: forAgents('posted receipts'),
  body: pressed('erp_enter_money', OF_RECEIPTS),
});
export const BillBoughtGoods = defineAction({
  ...bill, ...BOTH, name: 'erp_bill_bought_goods', label: "Enter Supplier's Bill", objectName: 'erp_stock_movement', order: 3,
  visible: P`record.status == 'posted' && record.reason == 'purchase' && record.supplier != null`, ai: forAgents('posted movements that received goods without an order'),
  body: pressed('erp_enter_money', OF_DOCUMENTS('movementLines', 'erp_stock_movement_line', 'stock_movement')),
});
export const BillBoughtLines = defineAction({
  ...bill, ...TICKED_ROWS, name: 'erp_bill_bought_lines', label: "Enter Supplier's Bill", objectName: 'erp_stock_movement_line',
  visible: P`record.to_bill_quantity > 0 && record.supplier != null`, ai: forAgents('lines of posted movements that received goods without an order'),
  body: pressed('erp_enter_money', OF_LINES('movementLines')),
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
  refusals: refusals(...BILLING_REFUSALS, 'BILL_NOT_POSTED'),
};
export const SettlePurchaseLines = defineAction({
  ...settle, name: 'erp_settle_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_bill_quantity > 0`, body: pressed('erp_manage_money', OUTSIDE('orderLines')),
});
export const SettleBoughtLines = defineAction({
  ...settle, name: 'erp_settle_bought_lines', objectName: 'erp_stock_movement_line', visible: P`record.to_bill_quantity > 0 && record.supplier != null`,
  body: pressed('erp_manage_money', OUTSIDE('movementLines')),
});

export const CreditPurchaseOrders = defineAction({
  ...credit, ...BOTH, name: 'erp_credit_purchase_orders', objectName: 'erp_purchase_order', order: 4,
  visible: P`record.status in ['confirmed', 'closed'] && has(record.billed) && record.billed in ['partly', 'all']`,
  body: credits(`
const lines = await rowsNaming('erp_purchase_order_line', 'purchase_order', ticked, ['purchase_order']);
return answerCredits(await proposeCredits(lines.map(({ id }) => id)), ticked, (line) => line.purchase_order);`),
});
export const CreditPurchaseLines = defineAction({
  ...credit, ...TICKED_ROWS, name: 'erp_credit_purchase_lines', objectName: 'erp_purchase_order_line', visible: P`record.to_credit_quantity > 0`,
  body: credits('return answerCredits(await proposeCredits(ticked), ticked, (line) => line.id);'),
});
/** Goods without an order whose receipt was reversed after they were billed. */
export const CreditBoughtLines = defineAction({
  ...credit, ...TICKED_ROWS, name: 'erp_credit_bought_lines', objectName: 'erp_stock_movement_line', visible: P`record.not_here_quantity > 0`,
  body: credits('return answerCredits(await proposeCredits([], undefined, ticked), ticked, (line) => line.id);'),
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
  body: credits(CREDIT_BILL('purchase')),
});

const onBill = { objectName: 'erp_purchase_bill', type: 'script' as const, refreshAfter: true };
const post = postingBody(postingBill('purchase', postCredit(SUPPLIER_CREDITS)) + POST_BILLS('erp_purchase_bill'));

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
  body: { ...post, capabilities: [...post.capabilities, 'log' as const] },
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
  successMessage: '{{ record.bill_number }} is reversed by {{ result.bill_number }}.',
  refusals: refusals(...REVERSE_BILL_REFUSALS),
  body: onRecord('erp_manage_money', `${reversingBill('purchase', reverseCredit(SUPPLIER_CREDITS))}return reverseBill(ctx.recordId, input.bill_date);`),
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
  successMessage: 'The difference on {{ record.bill_number }} is accepted. Accounts can post it now.',
  refusals: refusals(...ACCEPT_REFUSALS),
  body: onRecord('erp_accept_differences', `${acceptingDifference}return acceptDifference(ctx.recordId);`),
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
  body: onRecord('erp_enter_money', `${changingDueDate('purchase')}return changeDueDate(ctx.recordId, String(input.due_date).slice(0, 10));`),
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
  submitText: 'Make Drafts',
  params: [{ name: 'money_account', label: 'Money Account', type: 'lookup', reference: 'erp_money_account', required: true, helpText: 'Where the money leaves from. It can be changed on each draft.' }],
  resultDialog: DRAFT_PAYMENTS,
  texts: NOT_PAID,
  refusals: refusals(...PAY_REFUSALS),
  body: payingBody(onTicked('erp_enter_money', `
if (!(await ctx.api.object('erp_money_account').findOne({ where: { id: input.money_account } }))) throw { code: 'DOCUMENT_NOT_FOUND' };
return payOpenItems(ticked, input.money_account);`)),
});
