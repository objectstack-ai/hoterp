import { MORE } from './order-refusals.js';

/** What stands in the way of both closings. */
export const BEFORE_CLOSING = {
  check_waits: { message: 'What is kept is being compared with the ledgers. Try again in some minutes.' },
  check_failed: { message: 'The last check of what is kept failed, so nobody knows whether it agrees with the ledgers. Ask whoever looks after the system, or tick Close Anyway.' },
  check_late: { message: 'The check of what is kept does not end. Ask whoever looks after the system whether scheduled work is on, or tick Close Anyway.' },
  differences: { message: 'Numbers that are not what the ledger gives: {{count}}. Look at the list Differences first, or tick Close Anyway.' },
  corrections: { message: 'Corrections that are not posted: {{documents}}. What they take the place of is taken back already. Post them first, or tick Close Anyway.' },
};
/** Every refusal of the check and of *Rebuild from the Ledger*, by rule of part 7F of docs/stages/07/design.md. `refusals.ts` puts them together with the others, and its head says what a body passes. */
export const CHECK_REFUSALS = {
  // 403. Those of the accounts are reasons of ACCOUNTS_NOT_CLOSED
  STOCK_NOT_CLOSED: {
    message: 'Stock was not closed.',
    status: 409,
    params: ['count', 'documents'],
    reasons: {
      check_first: { message: 'What is kept was not compared with the ledgers in the last 24 hours. Press Check Now, and close stock in some minutes.' },
      ...BEFORE_CLOSING,
      more: MORE,
    },
  },
  // 406
  REBUILD_NOTE_MISSING: { message: 'Write a note first: what you looked at, and why the ledger is right.', status: 400 },
};
