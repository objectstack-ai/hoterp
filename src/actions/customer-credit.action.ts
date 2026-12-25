import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { approveCredit } from '../logic/money/approve-credit.js';
import { creditLimits } from '../logic/money/credit-list.js';
import { refusals } from '../posting/refusals.js';
import { notBuiltYet } from './not-built-yet.js';

/** Who owes what: rules 84 and 85 of docs/stages/03/design.md. Card 7 of stage 3 owns this file. */
export const ApproveCredit = defineAction({
  name: 'erp_approve_credit',
  label: 'Approve Credit',
  objectName: 'erp_sales_order',
  icon: 'badge-check',
  type: 'script',
  order: 8,
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status in ['draft', 'confirmed']`,
  confirmText: 'Let {{ record.order_number }} be confirmed and delivered although the customer is on hold or over the limit? It holds until the order is confirmed with a higher total.',
  successMessage: 'The credit of {{ record.order_number }} is approved.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ORDER_IS_CLOSED', 'ORDER_IS_CANCELLED', 'ORDER_JUST_CHANGED'),
  handler: approveCredit,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** On the list of customers. It is worked out when the button is pressed, because no page of the platform can work out a list (docs/stages/02/trials.md). */
export const CreditLimits = defineAction({
  name: 'erp_credit_limits',
  label: 'Credit Limits',
  objectName: 'erp_customer',
  icon: 'gauge',
  type: 'script',
  locations: ['list'],
  requiredPermissions: ['erp_see_credit'],
  description: 'Who is on hold or near the credit limit, and what counts against it.',
  resultDialog: {
    title: 'Credit Limits',
    description: 'Everybody who has a limit or is on hold, nearest to the limit first. What counts is what is owed, what is delivered and not billed, and what is open on confirmed orders, with tax.',
    acknowledge: 'Close',
    fields: [
      { path: 'currency', label: 'Currency', format: 'text' },
      {
        path: 'customers', format: 'table',
        columns: [
          { path: 'customer', label: 'Customer' }, { path: 'used', label: 'Used' }, { path: 'left', label: 'Left' }, { path: 'owed', label: 'Counts' }, { path: 'limit', label: 'Limit' },
          { path: 'on_hold', label: 'On Hold' }, { path: 'missing', label: 'No Exchange Rate' },
        ],
      },
    ],
  },
  texts: { on_hold: { message: 'On Hold' } },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'COMPANY_CURRENCY_MISSING'),
  handler: creditLimits,
  capabilities: ['api.read'],
  timeoutMs: 30_000,
});

const statement = {
  label: 'Statement',
  icon: 'file-text',
  type: 'script' as const,
  order: 20,
  locations: ['record' as const],
  description: 'What was billed, credited and paid in a period, and what is open.',
};
/** For whoever reads receivables, and payables. Those of suppliers are read by two sets that have no capability in common that others lack, so the body asks for either. */
export const CustomerStatement = defineAction({
  ...statement, name: 'erp_customer_statement', objectName: 'erp_customer', requiredPermissions: ['erp_see_credit'], ...notBuiltYet(['erp_see_credit']),
});
export const SupplierStatement = defineAction({
  ...statement, name: 'erp_supplier_statement', objectName: 'erp_supplier', visible: P`current_user.can('erp_payable', 'read')`, ...notBuiltYet(['erp_accept_differences', 'erp_enter_money']),
});
