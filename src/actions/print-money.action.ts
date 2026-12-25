import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * What Accounts prints. ⛔ A button of type `url` needs its page, so these answer "This is not built yet." until card 8 of stage 3, which owns this file, writes the pages and makes them
 * links as in `print-order.action.ts`.
 */
const print = { icon: 'printer', type: 'script' as const, order: 20, locations: ['record' as const], ...notBuiltYet([]) };

export const PrintSalesBill = defineAction({
  ...print,
  name: 'erp_print_sales_bill',
  label: 'Print',
  objectName: 'erp_sales_bill',
  visible: P`record.status != 'draft'`,
  description: 'The bill or the credit for the customer.',
});

export const PrintPaymentReceipt = defineAction({
  ...print,
  name: 'erp_print_payment_receipt',
  label: 'Print Receipt',
  objectName: 'erp_customer_payment',
  visible: P`record.status == 'posted' && record.kind == 'received'`,
  description: 'Says to the customer that the money has come, and what for.',
});
