import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/**
 * **Bill**: rule 51 of docs/stages/03/design.md, from orders, their lines, and goods that were sold without an order. Each works on ticked rows and on one by itself. Card 3 of stage 3
 * owns this file.
 */
const bill = {
  label: 'Bill',
  icon: 'receipt',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money'],
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_money'], 'ticked lines'),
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
});

export const BillSalesLines = defineAction({
  ...bill,
  name: 'erp_bill_sales_lines',
  objectName: 'erp_sales_order_line',
  ...TICKED_ROWS,
  visible: P`record.to_bill_quantity > 0`,
  description: 'Makes draft bills of what was delivered and is not billed yet: one for each customer, currency and payment terms.',
  ai: forAgents('lines of sales orders'),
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
});
