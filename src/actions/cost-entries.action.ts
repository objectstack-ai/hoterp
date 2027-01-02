import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postCostEntry, reverseCostEntry } from '../logic/costs/entries.js';
import { refusals } from '../posting/refusals.js';

/** Rules 75 and 76 of docs/stages/03/design.md. */
export const PostCostEntry = defineAction({
  name: 'erp_post_cost_entry',
  label: 'Post',
  objectName: 'erp_cost_entry',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_see_costs'], // the kind decides who may post it, and the function looks
  visible: P`record.status == 'draft' && ((record.kind == 'set_cost' && current_user.hasCapability('erp_set_costs')) || (record.kind == 'added_cost' && current_user.hasCapability('erp_enter_money')))`,
  confirmText: 'Post {{ record.entry_number }}? A posted entry can no longer be changed, only reversed.',
  successMessage: '{{ record.entry_number }} is posted.',
  // Rule 75 of docs/stages/03/design.md: a set cost for goods that went back meanwhile.
  outcomeMessages: { until_they_went: '{{ record.entry_number }} is posted. All goods of these lines have gone back or were reversed since, so the cost counts at most through the day given. From the next day on nothing is worth more or less by it, also not what was used or sold meanwhile:\n{{ result.until }}' },
  outcomeSeverity: { until_they_went: 'warning' },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NO_LINES', 'TOO_MANY_LINES', 'DATE_IN_FUTURE', 'ACCOUNTS_CLOSED', 'DOCUMENT_BUSY', 'COST_ENTRY_NOT_POSTED'),
  handlerReads: {
    purchase_bill_line: 'Whoever may not read it writes only entries that set a cost, and those name no bill.',
  },
  handler: postCostEntry,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReverseCostEntry = defineAction({
  name: 'erp_reverse_cost_entry',
  label: 'Reverse',
  objectName: 'erp_cost_entry',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_manage_money', 'erp_see_costs'],
  visible: P`record.status == 'posted'`,
  description: 'Takes the cost off the goods again with a new entry. {{ record.entry_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [{ name: 'entry_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the entry and not later than today.' }],
  successMessage: '{{ record.entry_number }} is reversed by {{ result.entry_number }}.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'DATE_IN_FUTURE', 'ACCOUNTS_CLOSED', 'DOCUMENT_BUSY'),
  handler: reverseCostEntry,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
