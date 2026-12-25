import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Post, Reverse and the due date of what customers are billed and credited: rules 52 to 60 of docs/stages/03/design.md. Card 3 of stage 3 owns this file; what only a credit needs is card 4's. */
const onBill = { objectName: 'erp_sales_bill', type: 'script' as const, refreshAfter: true };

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
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Posts a draft bill or credit to a customer: from then on the customer owes it, or is owed it. A posted bill cannot be edited, only credited or reversed.',
  },
  ...notBuiltYet(['erp_enter_money'], 'ticked lines'),
});

export const ReverseSalesBill = defineAction({
  ...onBill,
  name: 'erp_reverse_sales_bill',
  label: 'Reverse',
  icon: 'undo-2',
  locations: ['record'],
  requiredPermissions: ['erp_manage_money'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new document with the opposite amounts, for a bill that should never have existed. {{ record.bill_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [{ name: 'bill_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the bill and not later than today.' }],
  ...notBuiltYet(['erp_manage_money']),
});

export const ChangeSalesBillDueDate = defineAction({
  ...onBill,
  name: 'erp_change_sales_bill_due_date',
  label: 'Change Due Date',
  icon: 'calendar',
  order: 5,
  locations: ['record'],
  requiredPermissions: ['erp_enter_money'],
  visible: P`record.status == 'posted' && record.kind != 'credit'`,
  description: 'Only the due date changes. The bill stays posted.',
  submitText: 'Change Due Date',
  params: [{ name: 'due_date', label: 'Due Date', type: 'date', required: true, helpText: 'Not earlier than the bill.' }],
  ...notBuiltYet(['erp_enter_money']),
});
