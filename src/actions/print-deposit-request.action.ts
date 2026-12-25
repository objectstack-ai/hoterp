import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';

/** Rule 61 of docs/stages/03/design.md. The page is src/pages/deposit-request.page.ts. */
export const PrintDepositRequest = defineAction({
  name: 'erp_print_deposit_request',
  label: 'Print Deposit Request',
  objectName: 'erp_sales_order',
  icon: 'printer',
  type: 'url',
  order: 21,
  target: '/apps/erp_app/erp_sales_order/record/${ctx.recordId}/page/erp_deposit_request',
  locations: ['record'],
  visible: P`record.status == 'confirmed' && has(record.deposit_percent) && record.deposit_percent != null && record.deposit_percent > 0`,
  requiredPermissions: ['erp_see_sales_prices'],
  description: 'Asks the customer for the deposit. Printing it owes nothing.',
});
