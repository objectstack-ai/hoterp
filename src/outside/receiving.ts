import type { RefusalCode } from '../posting/refusals.js';
import { SENT_REFUSALS } from './sending.js';

/** What the functions of src/logic/outside/receiving.ts and receipt-reports.ts refuse with, by who calls them, and what they say. **Card 9 of stage 5 owns this file.** */

/** Of the hook of a receipt's line. */
export const RECEIVED_LINE_REFUSALS = ['ONLY_FOR_OUTSIDE_WORK'] satisfies RefusalCode[];
/** Of Return on a receipt, and of Post of the return. */
export const RETURNED_PIECES_REFUSALS = ['OUTSIDE_WORK_NOT_RETURNED'] satisfies RefusalCode[];
/** Of Post of a receipt: what is wrong with the line, and what a report is refused for (rules 114 to 118). */
export const RECEIVED_REFUSALS = [
  'OUTSIDE_LINE_WORK_ORDER', 'OUTSIDE_LINE_EMPTY', 'OUTSIDE_LINE_SCRAP_REASON',
  'OPERATION_NOT_REPORTED', 'MADE_QUANTITY_NOT_POSSIBLE', 'BATCH_NUMBER_NOT_USED', 'MORE_THAN_GIVEN', 'MORE_THAN_WANTED', 'MATERIALS_MISSING', ...SENT_REFUSALS,
] satisfies RefusalCode[];
/** Of Reverse of a receipt. */
export const RECEIVED_BACK_REFUSALS = ['OUTSIDE_LINE_WORK_ORDER', 'MORE_THAN_GIVEN', 'LESS_USED_THAN_ZERO', 'CAME_BACK_TOO_EARLY', 'OUT_FROM_HOLD', ...SENT_REFUSALS] satisfies RefusalCode[];
/** Of Scrap and Take Back of pieces at an operation, when a supplier has worked on them: src/logic/outside/scrapped-later.ts. */
export const SCRAPPED_LATER_REFUSALS = ['ORDER_NOT_READY', 'MORE_THAN_ORDERED'] satisfies RefusalCode[];
/** Of the hook of a production report. */
export const REPORTED_BY_HAND_REFUSALS = ['REPORTED_BY_RECEIPT'] satisfies RefusalCode[];
/** Of the buttons of an operation and of a report. */
export const ONLY_RECEIVED_REFUSALS = ['REPORTED_BY_RECEIPT'] satisfies RefusalCode[];

/** What Post of a receipt can say besides that it reported, in this order in the name of an outcome: `reported_and_expiry_and_count_again`. */
const SAID = ['expiry', 'to_inspect', 'count_again'] as const;
/** The messages for whatever comes together, made from one sentence for each. The Chinese ones are made the same way. */
export const receivedOutcomes = (sentences: Record<'reported' | (typeof SAID)[number], string>, space: string) => {
  const messages: Record<string, string> = {};
  for (let some = 0; some < 2 ** SAID.length; some++) {
    const said = ['reported', ...SAID.filter((_, i) => some & (1 << i))] as (keyof typeof sentences)[];
    messages[said.join('_and_')] = said.map((one) => sentences[one]).join(space);
  }
  return messages;
};
/** What Post of a receipt says besides, by outcome. */
export const RECEIVED_OUTCOMES: Record<string, string> = receivedOutcomes({
  reported: '{{ record.receipt_number }} is posted. The outside work on it is reported: {{ result.reports }}.',
  expiry: 'These batches expire by the day they were made now: {{ result.batches }}.',
  to_inspect: 'Nobody can use the goods of these lines before they are inspected. Lines that wait: {{ result.to_inspect }}.',
  count_again: 'What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
}, ' ');
