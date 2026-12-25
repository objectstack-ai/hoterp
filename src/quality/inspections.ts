import { POSTING_REFUSALS } from '../posting/posting.js';
import type { RefusalCode } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';

/** What each of these buttons may refuse with. */
export const PRESSED_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY'] satisfies RefusalCode[];
export const UNFINISHED_REFUSALS = [...PRESSED_REFUSALS, 'INSPECTION_CLOSED', 'INSPECTION_STARTED'] satisfies RefusalCode[];
export const FINISHING_REFUSALS = [
  ...UNFINISHED_REFUSALS, ...POSTING_REFUSALS, ...WORK_ORDER_REFUSALS, 'QUANTITY_NOT_POSSIBLE', 'INSPECTION_INCOMPLETE', 'PICTURE_NOT_FOUND', 'HOLD_REASON_NOT_POSSIBLE',
] satisfies RefusalCode[];
