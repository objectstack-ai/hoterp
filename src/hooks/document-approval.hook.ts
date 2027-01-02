import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { approvalRuleSaved } from '../logic/approvals/rules-as-saved.js';
import { approvedByPressing } from '../logic/approvals/by-an-agent.js';
import { refusals } from '../posting/refusals.js';

/** Rule 341 of docs/stages/07/design.md: who can be in a row of *Approvals*, and that each kind has one active row for an amount. */
export const CheckApprovalRule = defineHook({
  name: 'erp_approval_rule_saved',
  label: 'A row of Approvals names people who can approve',
  object: 'erp_approval_rule',
  events: ['beforeInsert', 'beforeUpdate'],
  runAs: 'system', // whoever keeps the rows may not read who holds which position
  refusals: refusals('APPROVERS_MISSING', 'NOT_AN_APPROVER', 'APPROVAL_ROW_TAKEN', 'NO_AMOUNT_FOR_KIND'),
  handler: approvalRuleSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000, // as long as Close Accounts may take, whose turn comes before this one
});

/**
 * An approver who presses *Confirm*, *Submit* or *Post* approves by that (rule 345), but an AI agent that presses it for them does not. A button is not told who presses it for its caller; the hook of what it
 * writes is. It ends the transaction of the button, which then asks somebody (src/logic/approvals/approve.ts). What the approval step of the platform writes is no press.
 */
export const NoApprovalByAnAgent = defineHook({
  name: 'erp_approval_by_pressing',
  label: 'An assistant does not approve by pressing a button',
  object: ['erp_sales_order', 'erp_purchase_order', 'erp_purchase_request', 'erp_stock_movement'],
  events: ['beforeUpdate'],
  condition: P`record.approved_at != null && record.approved_at != previous.approved_at && record.to_go_on != true`,
  refusals: refusals('APPROVED_BY_AN_AGENT'),
  handler: approvedByPressing,
  capabilities: [],
  timeoutMs: 5_000,
});
