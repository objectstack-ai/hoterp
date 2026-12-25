import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * What Accounts prints. The pages are in src/pages. ⛔ A button of type `url` needs its page, so the receipt answers "This is not built yet." until card 8 of stage 3 writes its page and makes it a link
 * as the one of the bill.
 */
const print = { icon: 'printer', type: 'script' as const, order: 20, locations: ['record' as const], ...notBuiltYet([]) };

export const PrintSalesBill = defineAction({
  name: 'erp_print_sales_bill',
  label: 'Print',
  objectName: 'erp_sales_bill',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_sales_bill/record/${ctx.recordId}/page/erp_sales_bill_print',
  locations: ['record'],
  // Not what was owed or billed before the change-over: that went out with other software.
  visible: P`record.status != 'draft' && record.kind in ['bill', 'credit']`,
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
