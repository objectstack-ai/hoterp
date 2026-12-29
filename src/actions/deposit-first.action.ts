import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { askForDepositAgain, deliverWithoutDeposit } from '../logic/money/deposit-first.js';
import { refusals } from '../posting/refusals.js';

/** Goods wait for the deposit of their order, or the accounts manager lets it through: rule 61a of docs/stages/03/design.md. */
const presses = {
  objectName: 'erp_sales_order', type: 'script' as const, locations: ['record' as const], requiredPermissions: ['erp_manage_money'], refreshAfter: true,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000,
};
export const DeliverWithoutDeposit = defineAction({
  ...presses,
  name: 'erp_deliver_without_deposit',
  label: 'Deliver without Deposit',
  icon: 'package-check',
  order: 10,
  // Whether the switch in Settings is on and what is missing, a button cannot ask before it is pressed: it says so.
  visible: P`record.status == 'confirmed' && has(record.deposit_amount) && record.deposit_amount != null && record.deposit_amount > 0`,
  confirmText: 'Let the goods of {{ record.order_number }} leave although its deposit is not in? It holds until the order is confirmed with a higher deposit.',
  successMessage: '{{ record.order_number }} can be delivered without its deposit.',
  outcomeMessages: { is_in: 'The deposit of {{ record.order_number }} is in, so it can be delivered. Nothing was changed.' },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ORDER_JUST_CHANGED', 'NO_DEPOSIT_TO_WAIVE', 'WAITS_FOR_APPROVAL'),
  handler: deliverWithoutDeposit,
});
export const AskForDepositAgain = defineAction({
  ...presses,
  name: 'erp_ask_for_deposit_again',
  label: 'Ask for the Deposit Again',
  icon: 'hand-coins',
  order: 11,
  visible: P`has(record.deposit_waived_amount) && record.deposit_waived_amount != null`,
  confirmText: 'Let {{ record.order_number }} wait for its deposit again? What is delivered stays delivered.',
  successMessage: '{{ record.order_number }} waits for its deposit again.',
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ORDER_JUST_CHANGED', 'DEPOSIT_NOT_WAIVED', 'WAITS_FOR_APPROVAL'),
  handler: askForDepositAgain,
});
