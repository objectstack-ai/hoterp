import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** **Credit**: rule 58 of docs/stages/03/design.md, for goods that came back after they were billed. Card 4 of stage 3 owns this file. */
const credit = {
  label: 'Credit',
  icon: 'receipt-text',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money'],
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_money'], 'ticked lines'),
};

export const CreditSalesOrders = defineAction({
  ...credit,
  name: 'erp_credit_sales_orders',
  objectName: 'erp_sales_order',
  locations: ['record', 'record_row'],
  order: 4,
  visible: P`record.status in ['confirmed', 'closed'] && has(record.billed) && record.billed in ['partly', 'all']`,
  description: 'Makes draft credits of what was billed and came back, the newest bill first.',
});

export const CreditSalesLines = defineAction({
  ...credit,
  name: 'erp_credit_sales_lines',
  objectName: 'erp_sales_order_line',
  ...TICKED_ROWS,
  visible: P`record.to_credit_quantity > 0`,
  description: 'Makes draft credits of what was billed and came back, the newest bill first.',
});
