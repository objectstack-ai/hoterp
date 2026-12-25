import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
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
  refreshAfter: true,
  ...notBuiltYet(['erp_manage_money']),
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
