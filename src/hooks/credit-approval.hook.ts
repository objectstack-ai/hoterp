import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { approvalGoes } from '../logic/money/approval-as-saved.js';

/** Rule 85 of docs/stages/03/design.md: the approval of credit was for this customer and in this currency. Only an order that was never confirmed can get another one of them. */
export const KeepApprovalWithCustomer = defineHook({
  name: 'erp_credit_approval_of_order',
  label: 'The approval of credit goes when the order gets another customer or currency',
  object: 'erp_sales_order',
  events: ['beforeUpdate'],
  condition: P`record.credit_approved_total != null && (record.customer != previous.customer || record.currency != previous.currency)`,
  runAs: 'system',
  handler: approvalGoes,
  capabilities: [],
  timeoutMs: 5_000,
});
