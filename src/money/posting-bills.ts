import { POSTING_REFUSALS } from '../posting/posting.js';
import type { RefusalCode } from '../posting/refusals.js';

/** What Post, Reverse and *Change Due Date* of what is billed and credited refuse. What they do is in src/logic/money/posting-bills.ts. */
const BILL_REFUSALS = [
  ...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'MONEY_BUSY', 'DOCUMENT_BUSY', 'EXCHANGE_RATE_MISSING', 'ACCOUNTS_CLOSED', 'COMPANY_CURRENCY_MISSING',
] satisfies RefusalCode[];
export const POST_BILL_REFUSALS = [
  ...BILL_REFUSALS, 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO', 'ALREADY_POSTED', 'MONEY_FOR_MANAGER', 'NO_LINES', 'TOO_MANY_LINES',
  'AMOUNT_DECIMALS', 'BILL_NOT_POSTED',
] satisfies RefusalCode[];
/** On the purchase side as well. */
export const POST_PURCHASE_BILL_REFUSALS = [...POST_BILL_REFUSALS, 'DIFFERENCE_NOT_ACCEPTED', 'APPROVAL_NEEDED'] satisfies RefusalCode[];
export const ACCEPT_REFUSALS = [...BILL_REFUSALS, 'ALREADY_POSTED', 'NO_DIFFERENCE'] satisfies RefusalCode[];
export const REVERSE_BILL_REFUSALS = [...BILL_REFUSALS, 'NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'BILL_NOT_REVERSED'] satisfies RefusalCode[];

export const DUE_DATE_REFUSALS = [...BILL_REFUSALS, 'NOT_POSTED', 'ALREADY_REVERSED', 'NO_DUE_DATE', 'DUE_BEFORE_BILL'] satisfies RefusalCode[];
