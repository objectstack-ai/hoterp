import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { creditSalesBill, creditSalesLines, creditSalesOrders } from '../logic/money/credit-customers.js';
import { CREDITING_REFUSALS, draftCredits, NOT_CREDITED } from '../money/crediting.js';
import { refusals } from '../posting/refusals.js';
import { TICKED_ROWS } from './ticked.js';

/**
 * **Credit**: rule 58 of docs/stages/03/design.md, from orders and their lines for goods that came back after they were billed, and from a posted bill, also for a price that was too high. Each makes
 * drafts. Card 4 of stage 3 owns this file.
 */
const credit = {
  label: 'Credit',
  icon: 'receipt-text',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money'],
  refreshAfter: true,
  resultDialog: draftCredits('sales'),
  texts: NOT_CREDITED,
  refusals: refusals(...CREDITING_REFUSALS),
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
};

export const CreditSalesOrders = defineAction({
  ...credit,
  name: 'erp_credit_sales_orders',
  objectName: 'erp_sales_order',
  locations: ['record', 'record_row'],
  order: 4,
  visible: P`record.status in ['confirmed', 'closed'] && has(record.billed) && record.billed in ['partly', 'all']`,
  description: 'Makes draft credits of what was billed and came back, the newest bill first.',
  handler: creditSalesOrders,
});

export const CreditSalesLines = defineAction({
  ...credit,
  name: 'erp_credit_sales_lines',
  objectName: 'erp_sales_order_line',
  ...TICKED_ROWS,
  visible: P`record.to_credit_quantity > 0`,
  description: 'Makes draft credits of what was billed and came back, the newest bill first.',
  handler: creditSalesLines,
});

export const CreditSalesBill = defineAction({
  ...credit,
  name: 'erp_credit_sales_bill',
  objectName: 'erp_sales_bill',
  locations: ['record', 'record_row'],
  order: 4,
  visible: P`record.status == 'posted' && record.kind in ['bill', 'settled_outside']`,
  description: 'Makes a draft credit of what this bill has for goods that came back.',
  submitText: 'Credit',
  params: [{
    name: 'price_only', label: 'Price Only', type: 'boolean',
    helpText: 'For money and no goods, as when a price was too high. The draft has each line of the bill: enter what you give back, and delete the other lines.',
  }],
  handler: creditSalesBill,
});
