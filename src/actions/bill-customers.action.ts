import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BILLING_REFUSALS, billingBody, draftBills, notBilled } from '../money/billing.js';
import { refusals } from '../posting/refusals.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/**
 * **Bill**: rule 51 of docs/stages/03/design.md, from orders, their lines, and goods that were sold without an order. Each works on ticked rows and on one by itself. *Settled Outside* does the same for
 * the accounts manager, with drafts that nobody will owe (rule 60). Card 3 of stage 3 owns this file.
 */
const pressed = (capability: string, source: string) => billingBody('sales', `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('${capability}')) throw { code: 'NOT_ALLOWED' };
${source}`);
/** The lines of ticked documents, or ticked lines. */
const OF_DOCUMENTS = (goods: 'orderLines' | 'movementLines', line: string, document: string) => `
const lines = await rowsNaming('${line}', '${document}', ticked, ['${document}']);
return answerBills(await proposeBills({ ${goods}: lines.map(({ id }) => id) }), ticked, (line) => line.${document});
`;
const OF_LINES = (goods: 'orderLines' | 'movementLines') => `return answerBills(await proposeBills({ ${goods}: ticked }), ticked, (line) => line.id);`;
const OUTSIDE = (goods: 'orderLines' | 'movementLines') => `
const note = String(input.note ?? '').trim();
if (!note) throw { code: 'BILL_NOT_POSTED', reason: 'settled_note', params: {} };
return answerBills(await proposeBills({ ${goods}: ticked }, { kind: 'settled_outside', note }), ticked, (line) => line.id);`;

const bill = {
  label: 'Bill',
  icon: 'receipt',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money'],
  refreshAfter: true,
  // A dialog and no message, as after Order: several drafts can come out, and what was left out is said beside them.
  resultDialog: draftBills('sales'),
  texts: notBilled('sales'),
  refusals: refusals(...BILLING_REFUSALS),
};
const forAgents = (what: string) => ({
  exposed: true,
  requiresConfirmation: true,
  description: `Makes draft bills to customers for ${what}, with what was delivered and is not billed yet: one for each customer, currency and payment terms. Nobody owes anything until a bill is posted.`,
});

export const BillSalesOrders = defineAction({
  ...bill,
  name: 'erp_bill_sales_orders',
  objectName: 'erp_sales_order',
  locations: ['record', 'record_row'], // with one row ticked, a list offers what is in the row's own menu
  order: 3,
  visible: P`record.status in ['confirmed', 'closed'] && record.billed != 'all'`,
  description: 'Makes draft bills of what was delivered and is not billed yet.',
  ai: forAgents('sales orders'),
  body: pressed('erp_enter_money', OF_DOCUMENTS('orderLines', 'erp_sales_order_line', 'sales_order')),
});

export const BillSalesLines = defineAction({
  ...bill,
  name: 'erp_bill_sales_lines',
  objectName: 'erp_sales_order_line',
  ...TICKED_ROWS,
  visible: P`record.to_bill_quantity > 0`,
  description: 'Makes draft bills of what was delivered and is not billed yet: one for each customer, currency and payment terms.',
  ai: forAgents('lines of sales orders'),
  body: pressed('erp_enter_money', OF_LINES('orderLines')),
});

export const BillSoldGoods = defineAction({
  ...bill,
  name: 'erp_bill_sold_goods',
  label: 'Bill Customer',
  objectName: 'erp_stock_movement',
  locations: ['record', 'record_row'],
  order: 3,
  visible: P`record.status == 'posted' && record.reason == 'sale' && record.customer != null`,
  description: 'Makes a draft bill of the goods that were sold without an order.',
  ai: forAgents('posted issues with the reason sale'),
  body: pressed('erp_enter_money', OF_DOCUMENTS('movementLines', 'erp_stock_movement_line', 'stock_movement')),
});

export const BillSoldLines = defineAction({
  ...bill,
  name: 'erp_bill_sold_lines',
  label: 'Bill Customer',
  objectName: 'erp_stock_movement_line',
  ...TICKED_ROWS,
  visible: P`record.to_bill_quantity > 0 && record.customer != null`,
  description: 'Makes draft bills of goods that were sold without an order.',
  ai: forAgents('lines of posted issues with the reason sale'),
  body: pressed('erp_enter_money', OF_LINES('movementLines')),
});

const settle = {
  ...bill,
  label: 'Settled Outside',
  icon: 'archive',
  ...TICKED_ROWS,
  order: 5,
  requiredPermissions: ['erp_manage_money'],
  description: 'For goods that were billed in the old system, or given away. Makes drafts that take them off this list once they are posted. Nobody owes them.',
  submitText: 'Make Drafts',
  params: [{ name: 'note', label: 'Note', type: 'textarea' as const, required: true, helpText: 'Where this was billed, or why it is given away.' }],
  refusals: refusals(...BILLING_REFUSALS, 'BILL_NOT_POSTED'),
};

export const SettleSalesLines = defineAction({
  ...settle,
  name: 'erp_settle_sales_lines',
  objectName: 'erp_sales_order_line',
  visible: P`record.to_bill_quantity > 0`,
  body: pressed('erp_manage_money', OUTSIDE('orderLines')),
});

export const SettleSoldLines = defineAction({
  ...settle,
  name: 'erp_settle_sold_lines',
  objectName: 'erp_stock_movement_line',
  visible: P`record.to_bill_quantity > 0 && record.customer != null`,
  body: pressed('erp_manage_money', OUTSIDE('movementLines')),
});
