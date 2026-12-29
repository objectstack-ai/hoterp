import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { approvalGoes } from '../logic/money/approval-as-saved.js';
import { showDepositMissing } from '../logic/money/deposit-first.js';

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

/**
 * Rule 61a: the page of an order says what is missing of its deposit. As the system, because whoever reads the order need not read what the customer has paid. ⛔ Only a page reads one record and names no fields:
 * entering a script takes 10 ms. See approval-in-advance.hook.ts.
 */
export const ShowDepositMissing = defineHook({
  name: 'erp_sales_order_deposit_shown',
  label: 'An order shows what is missing of its deposit',
  object: 'erp_sales_order',
  events: ['afterFind'],
  condition: P`!has(record.ast.fields) && has(record.ast.limit) && record.ast.limit == 1`,
  runAs: 'system',
  onError: 'log',
  handler: showDepositMissing,
  capabilities: ['api.read'],
  timeoutMs: 10_000,
});
