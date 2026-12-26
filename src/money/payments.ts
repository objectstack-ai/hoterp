import { POSTING_REFUSALS } from '../posting/posting.js';
import type { RefusalCode } from '../posting/refusals.js';

/** What the buttons on payments and on what is open refuse. What they do is in src/logic/money/payments.ts and settling.ts. */
const SHARED = [...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'MONEY_BUSY', 'ACCOUNTS_CLOSED'] satisfies RefusalCode[];
export const POST_PAYMENT_REFUSALS = [...SHARED, 'ALREADY_POSTED', 'TOO_MANY_LINES', 'MONEY_FOR_MANAGER', 'PAYMENT_NOT_POSTED'] satisfies RefusalCode[];
export const REVERSE_PAYMENT_REFUSALS = [...SHARED, 'ALREADY_REVERSED', 'NOT_POSTED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY'] satisfies RefusalCode[];
export const PROPOSE_REFUSALS = [...SHARED, 'ALREADY_POSTED', 'NOTHING_TO_PAY'] satisfies RefusalCode[];
export const MATCH_REFUSALS = [...SHARED, 'NOT_MATCHED'] satisfies RefusalCode[];
export const WRITE_OFF_REFUSALS = [...SHARED, 'MONEY_FOR_MANAGER', 'AMOUNT_DECIMALS', 'NOT_WRITTEN_OFF'] satisfies RefusalCode[];
export const UNDO_REFUSALS = [...SHARED, 'MONEY_FOR_MANAGER', 'NOT_UNDONE'] satisfies RefusalCode[];
