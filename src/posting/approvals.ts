/** What an asking button can refuse with beside its own refusals: src/logic/approvals/approve.ts. */
export const ASKING_REFUSALS = ['WAITS_FOR_APPROVAL', 'NO_OTHER_APPROVER', 'APPROVAL_NOT_STARTED', 'DRAFT_JUST_CHANGED', 'OPEN_TO_APPROVE'] as const;

/** For the description that an AI agent reads. */
export const ASKS_FIRST = ' Where the company wants an approval, it can answer an `outcome` that begins with `asked`: then nothing has gone on, the document waits for the `people` it names, and once one of them has approved it the button is pressed again.';

/** What an asking button says when it has asked somebody, instead of that the document went on. `number` is the field with the number of the document, and `button` what it is called. */
export const asked = (number: string, button: string) => ({
  asked: `{{ record.${number} }} waits for the approval of {{ result.people }}. When it is approved, press ${button} once more.`,
  asked_again_writer: `The approval of {{ result.person }} does not count, because they wrote {{ record.${number} }} or asked for it. Now it waits for the approval of {{ result.people }}.`,
  asked_again_no_approver: `The approval of {{ result.person }} does not count, because they do not hold the position Approver. Now {{ record.${number} }} waits for the approval of {{ result.people }}.`,
  asked_again_handed_on: `The approval of {{ result.person }} does not count, because {{ result.by }}, who handed the request on, wrote {{ record.${number} }} or asked for it. Now it waits for the approval of {{ result.people }}.`,
  asked_who_cannot: `{{ record.${number} }} waits for the approval of {{ result.people }}. The answer of {{ result.person }} will not count, because they do not hold the position Approver. Have the request handed on to somebody who does.`,
});

/**
 * What the window of an asking button names, as the page had it (rule 345): the total with tax of an order, or the number of lines, and when the document was last changed. The person sees both and cannot
 * change them. An approver who presses approves by it, so src/logic/approvals/approve.ts compares them with the document.
 */
export const shownOnPage = (field: 'total_with_tax' | 'line_count') => [
  { field, defaultFromRow: true, carryOver: true, ...(field === 'total_with_tax' ? { helpText: 'In {{ record.currency }}.' } : {}) },
  { field: 'updated_at', label: 'Last Changed', defaultFromRow: true, carryOver: true, helpText: 'This page shows it as it was then.' },
];

/** What Confirm of an order says to an approver who approved it by pressing. */
export const APPROVED_BY_PRESSING = { approved: 'You have approved {{ record.order_number }} for {{ result.total }} with tax, and it is confirmed.' };
/** What Submit and Post say to them: there is no price, so they name the number of lines. */
export const approvedLines = (number: string, done: string) => `You have approved {{ record.${number} }}. Lines: {{ result.lines }}. It is ${done}.`;
