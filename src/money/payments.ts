import { POSTING_REFUSALS } from '../posting/posting.js';
import type { RefusalCode } from '../posting/refusals.js';

/** What the buttons on payments and on what is open refuse. What they do is in src/logic/money/payments.ts and settling.ts. */
const SHARED = [...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'MONEY_BUSY', 'ACCOUNTS_CLOSED'] satisfies RefusalCode[];
export const POST_PAYMENT_REFUSALS = [...SHARED, 'ALREADY_POSTED', 'TOO_MANY_LINES', 'MONEY_FOR_MANAGER', 'PAYMENT_NOT_POSTED', 'APPROVAL_NEEDED', 'COMPANY_CURRENCY_MISSING'] satisfies RefusalCode[];
/** Rule 95, on a supplier's bill too. */
export const APPROVE_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'CHANGED_SINCE_READ', 'DRAFT_JUST_CHANGED', 'NO_APPROVAL_NEEDED', 'COMPANY_CURRENCY_MISSING'] satisfies RefusalCode[];
export const TAKE_APPROVAL_BACK_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'DRAFT_JUST_CHANGED', 'NOT_APPROVED', 'COMPANY_CURRENCY_MISSING'] satisfies RefusalCode[];
export const REVERSE_PAYMENT_REFUSALS = [...SHARED, 'ALREADY_REVERSED', 'NOT_POSTED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY'] satisfies RefusalCode[];
export const PROPOSE_REFUSALS = [...SHARED, 'ALREADY_POSTED', 'NOTHING_TO_PAY', 'COMPANY_CURRENCY_MISSING'] satisfies RefusalCode[];
export const MATCH_REFUSALS = [...SHARED, 'NOT_MATCHED'] satisfies RefusalCode[];
export const WRITE_OFF_REFUSALS = [...SHARED, 'MONEY_FOR_MANAGER', 'AMOUNT_DECIMALS', 'NOT_WRITTEN_OFF'] satisfies RefusalCode[];
export const UNDO_REFUSALS = [...SHARED, 'MONEY_FOR_MANAGER', 'NOT_UNDONE', 'NONE_UNDONE'] satisfies RefusalCode[];
