import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postCredit, reverseCredit } from '../money/crediting.js';
import { changingDueDate, DUE_DATE_REFUSALS, POST_BILL_REFUSALS, postingBill, REVERSE_BILL_REFUSALS, reversingBill } from '../money/posting-bills.js';
import { SALES_CREDITS } from '../money/sales-credits.js';
import { postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { TICKED } from './ticked.js';

/**
 * Post, Reverse and the due date of what customers are billed and credited: rules 52 to 60 of docs/stages/03/design.md. Card 3 of stage 3 owns this file; what only a credit needs is card 4's.
 *
 * A body has the system's rights. So it checks for the caller that they may see the bill, which the platform read as the caller for `ctx.record`, or the ticked ones, which it refuses by itself
 * when one is not theirs to read; and that they hold the capability.
 */
const onBill = { objectName: 'erp_sales_bill', type: 'script' as const, refreshAfter: true };

/** On the bill itself and in its row of a list, and once for all ticked rows: each is posted by itself, so one that is refused holds up no other. None is begun after 15 seconds. */
export const POST_BILLS = (object: 'erp_sales_bill' | 'erp_purchase_bill') => `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_enter_money')) throw { code: 'NOT_ALLOWED' };
if (ticked.length === 1) return postBill(ticked[0]);
const started = Date.now();
const [succeeded, failed] = [[], []];
const bills = [...(await byId('${object}', ticked, ['bill_number', 'kind'])).values()].sort((a, b) => (a.bill_number < b.bill_number ? -1 : 1));
for (const { id, bill_number } of bills) {
  if (Date.now() - started > 15000) {
    failed.push({ id, message: await ctx.text('not_reached') });
    continue;
  }
  try {
    await postBill(id);
    succeeded.push(id);
  } catch (refusal) {
    // The platform makes the sentence of a refusal when a body ends with it, and at no other time.
    const now = await Bill.findOne({ where: { id }, fields: ['id', 'status'] });
    const why = now && now.status !== 'draft' ? 'not_a_draft' : refusal?.code === 'MONEY_FOR_MANAGER' ? 'for_manager' : refusal?.code ? 'refused' : 'unexpected';
    if (why === 'unexpected') ctx.log.error('Post of ' + bill_number + ' failed: ' + (refusal?.message ?? refusal));
    failed.push({ id, message: await ctx.text(why) });
  }
}
return { succeeded, failed };
`;
/** What the list says about a ticked bill that was not posted. */
export const POST_TEXTS = {
  refused: { message: 'Not posted. Open it and press Post there: it says what to correct.' },
  not_a_draft: { message: 'Nothing to post: it is not a draft, or not any more.' },
  for_manager: { message: 'Only the accounts manager posts an opening item, or what was settled outside.' },
  unexpected: { message: 'Not posted, because of an unexpected error. Open it and press Post there.' },
  not_reached: { message: 'Not posted yet, because there were too many at once. Tick it again.' },
};
export const onRecord = (capability: string, source: string) => postingBody(`
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('${capability}')) throw { code: 'NOT_ALLOWED' };
${source}`);
const post = postingBody(postingBill('sales', postCredit(SALES_CREDITS)) + POST_BILLS('erp_sales_bill'));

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
  body: { ...post, capabilities: [...post.capabilities, 'log' as const] },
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
  successMessage: '{{ record.bill_number }} is reversed by {{ result.bill_number }}.',
  refusals: refusals(...REVERSE_BILL_REFUSALS),
  body: onRecord('erp_manage_money', `${reversingBill('sales', reverseCredit(SALES_CREDITS))}return reverseBill(ctx.recordId, input.bill_date);`),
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
  body: onRecord('erp_enter_money', `${changingDueDate('sales')}return changeDueDate(ctx.recordId, String(input.due_date).slice(0, 10));`),
});
