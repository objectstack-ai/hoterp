import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { ageingOfPayables, ageingOfReceivables } from '../logic/money/ageing.js';
import { approveCredit, takeApprovalBack } from '../logic/money/approve-credit.js';
import { creditLimits } from '../logic/money/credit-list.js';
import { MAY_ASK } from '../logic/money/open-items.js';
import { statementOfCustomer, statementOfSupplier } from '../logic/money/make-statement.js';
import { refusals } from '../posting/refusals.js';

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
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ORDER_IS_CLOSED', 'ORDER_IS_CANCELLED', 'ORDER_JUST_CHANGED', 'WAITS_FOR_APPROVAL'),
  handler: approveCredit,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const TakeApprovalBack = defineAction({
  name: 'erp_take_approval_back',
  label: 'Take Approval Back',
  objectName: 'erp_sales_order',
  icon: 'badge-x',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status in ['draft', 'confirmed', 'closed'] && has(record.credit_approved_total) && record.credit_approved_total != null`,
  confirmText: 'Take back the approval of credit for {{ record.order_number }}? What is confirmed and delivered stays. From now on it is confirmed and delivered only as an order that nobody approved.',
  successMessage: 'The approval of credit for {{ record.order_number }} is taken back.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ORDER_IS_CANCELLED', 'ORDER_JUST_CHANGED', 'CREDIT_NOT_APPROVED', 'WAITS_FOR_APPROVAL'),
  handler: takeApprovalBack,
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

const readers = { sales: { requiredPermissions: [MAY_ASK.sales] }, purchase: { requiredPermissions: [MAY_ASK.purchase] } };
const statement = {
  label: 'Statement',
  icon: 'file-text',
  type: 'script' as const,
  order: 20,
  locations: ['record' as const],
  description: 'What was billed, credited and paid in a period, and what is open.',
  params: [
    { name: 'from_date', label: 'From', type: 'date' as const, helpText: 'Leave empty for the first day of the month before.' },
    { name: 'to_date', label: 'Through', type: 'date' as const, helpText: 'Leave empty for today.' },
    { name: 'currency', label: 'Currency', type: 'text' as const, helpText: 'Leave empty for the currency that is usual here. There is a statement for each currency.' },
  ],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'PERIOD_BACKWARDS', 'STATEMENT_TOO_LONG', 'COMPANY_CURRENCY_MISSING'),
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_statement/record/${result.id}' },
  capabilities: ['api.read' as const, 'api.write' as const],
  timeoutMs: 30_000,
};
export const CustomerStatement = defineAction({ ...statement, ...readers.sales, name: 'erp_customer_statement', objectName: 'erp_customer', handler: statementOfCustomer });
export const SupplierStatement = defineAction({ ...statement, ...readers.purchase, name: 'erp_supplier_statement', objectName: 'erp_supplier', handler: statementOfSupplier });

export const PrintStatement = defineAction({
  name: 'erp_print_statement',
  label: 'Print',
  objectName: 'erp_statement',
  icon: 'printer',
  type: 'url',
  target: '/apps/erp_app/erp_statement/record/${ctx.recordId}/page/erp_statement_print',
  locations: ['record'],
  description: 'The statement on paper, with what is overdue marked.',
});

const ageing = (party: string) => ({
  label: 'Ageing',
  icon: 'calendar-clock',
  type: 'script' as const,
  locations: ['list' as const],
  description: 'What was open on a day, by how long it was overdue then.',
  params: [{ name: 'day', label: 'On', type: 'date' as const, helpText: 'Leave empty for today. A later day shows what will be overdue by then.' }],
  resultDialog: {
    title: 'Ageing',
    description: 'What is open on this day, by how many days it is overdue. What was paid or credited and is not used yet stands in a column of its own. Currencies are never added up.',
    acknowledge: 'Close',
    fields: [
      { path: 'day', label: 'On', format: 'text' as const },
      {
        path: 'rows', format: 'table' as const,
        columns: [
          { path: 'party', label: party }, { path: 'currency', label: 'Currency' }, { path: 'total', label: 'Total' }, { path: 'not_due', label: 'Not Due' }, { path: 'to_30', label: '1 to 30' },
          { path: 'to_60', label: '31 to 60' }, { path: 'to_90', label: '61 to 90' }, { path: 'more', label: 'More than 90' }, { path: 'not_used', label: 'Not Used Yet' },
        ],
      },
    ],
  },
  texts: { total: { message: 'All Together' }, later: { message: '{{day}}, if nothing is paid by then', params: ['day'] } },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  capabilities: ['api.read' as const],
  timeoutMs: 30_000,
});
export const AgeingOfReceivables = defineAction({ ...ageing('Customer'), ...readers.sales, name: 'erp_ageing_of_receivables', objectName: 'erp_receivable', handler: ageingOfReceivables });
export const AgeingOfPayables = defineAction({ ...ageing('Supplier'), ...readers.purchase, name: 'erp_ageing_of_payables', objectName: 'erp_payable', handler: ageingOfPayables });
