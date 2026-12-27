import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { receiveForSalesBill } from '../logic/money/pay.js';
import { changeSalesBillDueDate, postSalesBill, reverseSalesBill } from '../logic/money/sales-bill-buttons.js';
import { PAY_REFUSALS } from '../money/pay.js';
import { DUE_DATE_REFUSALS, POST_BILL_REFUSALS, REVERSE_BILL_REFUSALS } from '../money/posting-bills.js';
import { refusals } from '../posting/refusals.js';

/**
 * Post, Reverse and the due date of what customers are billed and credited: rules 52 to 60 of docs/stages/03/design.md. Card 3 of stage 3 owns this file; what only a credit needs is card 4's.
 */
const onBill = { objectName: 'erp_sales_bill', type: 'script' as const, refreshAfter: true, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 };
/** What the list says about a ticked bill that was not posted. */
export const POST_TEXTS = {
  refused: { message: 'Not posted. Open it and press Post there: it says what to correct.' },
  not_a_draft: { message: 'Nothing to post: it is not a draft, or not any more.' },
  for_manager: { message: 'Only the accounts manager posts an opening item, or what was settled outside.' },
  unexpected: { message: 'Not posted, because of an unexpected error. Open it and press Post there.' },
  not_reached: { message: 'Not posted yet, because there were too many at once. Tick it again.' },
};

export const PostSalesBill = defineAction({
  ...onBill,
  name: 'erp_post_sales_bill',
  label: 'Post',
  icon: 'check',
  variant: 'primary',
  order: 1,
  // Opening items come from an import, many at once: the list of drafts posts ticked ones.
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.bill_number }}? A posted bill can no longer be changed, only credited or reversed.',
  successMessage: '{{ record.bill_number }} is posted.',
  texts: POST_TEXTS,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Posts a draft bill or credit to a customer: from then on the customer owes it, or is owed it. A posted bill cannot be edited, only credited or reversed.',
  },
  refusals: refusals(...POST_BILL_REFUSALS),
  handler: postSalesBill,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
});

/** Of a posted bill, while something is open on it. The draft it makes is opened. */
export const ReceiveForSalesBill = defineAction({
  ...onBill,
  name: 'erp_receive_for_sales_bill',
  label: 'Receive Payment',
  icon: 'banknote',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'posted' && record.open_amount != null && record.open_amount > 0`,
  description: 'Makes a draft payment of what is open on {{ record.bill_number }}. Change the amounts there if something else came in, then post it.',
  submitText: 'Make Draft',
  params: [{ name: 'money_account', label: 'Money Account', type: 'lookup', reference: 'erp_money_account', required: true, helpText: 'Where the money came in. It can be changed on the draft.' }],
  successMessage: 'Draft {{ result.number }} is made. Check it and post it.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_customer_payment/record/${result.id}' },
  refusals: refusals(...PAY_REFUSALS),
  handler: receiveForSalesBill,
});

export const ReverseSalesBill = defineAction({
  ...onBill,
  name: 'erp_reverse_sales_bill',
  label: 'Reverse',
  icon: 'undo-2',
  // After everything else, so that it is not the first button of a posted bill.
  order: 30,
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new document with the opposite amounts, for a bill that should never have existed. {{ record.bill_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [{ name: 'bill_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the bill and not later than today.' }],
  successMessage: '{{ record.bill_number }} is reversed by {{ result.bill_number }}.',
  refusals: refusals(...REVERSE_BILL_REFUSALS),
  handler: reverseSalesBill,
});

export const ChangeSalesBillDueDate = defineAction({
  ...onBill,
  name: 'erp_change_sales_bill_due_date',
  label: 'Change Due Date',
  icon: 'calendar',
  order: 5,
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  // Rule 54, and an opening item that the customer owes.
  visible: P`record.status == 'posted' && (record.kind == 'bill' || (record.kind == 'opening' && record.total > 0))`,
  description: 'Only the due date changes. The bill stays posted.',
  submitText: 'Change Due Date',
  params: [{ name: 'due_date', label: 'Due Date', type: 'date', required: true, helpText: 'Not earlier than the bill.' }],
  successMessage: 'The due date of {{ record.bill_number }} is changed.',
  refusals: refusals(...DUE_DATE_REFUSALS),
  handler: changeSalesBillDueDate,
});
