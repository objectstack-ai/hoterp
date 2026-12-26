import type { RefusalCode } from '../posting/refusals.js';

/** What the functions of src/logic/outside/receiving.ts refuse with, by who calls them, and what they say. **Card 9 of stage 5 owns this file.** */

/** Of the hook of a receipt's line. */
export const RECEIVED_LINE_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];
/** Of Return on a receipt, and of Post of the return. */
export const RETURNED_PIECES_REFUSALS = [] satisfies RefusalCode[];
/** Of Post of a receipt, and of its reversal. */
export const RECEIVED_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];
/** What Post of a receipt says besides, by outcome. */
export const RECEIVED_OUTCOMES: Record<string, string> = {};
/** Of the hook of a production report. */
export const REPORTED_BY_HAND_REFUSALS = [] satisfies RefusalCode[];
/** Of the buttons of an operation and of a report. */
export const ONLY_RECEIVED_REFUSALS = [] satisfies RefusalCode[];
