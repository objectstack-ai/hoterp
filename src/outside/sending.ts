import type { RefusalCode } from '../posting/refusals.js';

/** What the functions of src/logic/outside/sending.ts refuse with, by who calls them. **Card 8 of stage 5 owns this file.** */

/** Of the hook of an issue or a return. */
export const SENT_ISSUE_REFUSALS = ['PIECES_NOT_POSSIBLE'] satisfies RefusalCode[];
/** Of Post and Reverse of issues and returns, and of those of production reports. */
export const SENT_REFUSALS = ['PIECES_NOT_POSSIBLE', 'MORE_SENT_THAN_GIVEN', 'MORE_THAN_AT_SUPPLIER'] satisfies RefusalCode[];
