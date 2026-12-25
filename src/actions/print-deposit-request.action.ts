import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Rule 61 of docs/stages/03/design.md. Card 2 of stage 3 owns this file: it writes the page and makes this a link as in `print-order.action.ts`. */
export const PrintDepositRequest = defineAction({
  name: 'erp_print_deposit_request',
  label: 'Print Deposit Request',
  objectName: 'erp_sales_order',
  icon: 'printer',
  type: 'script',
  order: 21,
  locations: ['record'],
  visible: P`record.status == 'confirmed' && has(record.deposit_percent) && record.deposit_percent != null && record.deposit_percent > 0`,
  requiredPermissions: ['erp_see_sales_prices'],
  description: 'Asks the customer for the deposit. Printing it owes nothing.',
  ...notBuiltYet(['erp_see_sales_prices']),
});
