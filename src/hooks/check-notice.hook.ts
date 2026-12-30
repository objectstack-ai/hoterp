import { defineHook } from '@objectstack/spec/data';
import { checkNotice } from '../logic/checks/notice-words.js';
import { KINDS } from '../objects/kept-numbers.js';

const NUMBERS = { params: ['where', 'kept', 'worked_out'] };
/** Rule 405 of docs/stages/07/design.md: what a notice of a check says, in the language of the company, as low-stock-notice.hook.ts does. A job has no words of its own. */
export const WriteCheckNotice = defineHook({
  name: 'erp_check_notice_words',
  label: 'A notice of a check is written in the language of the company',
  object: 'erp_check_notice',
  events: ['beforeInsert'],
  texts: {
    differences: { message: 'New differences between what is kept and the ledger: {{count}}', params: ['count'] },
    differences_message: { message: '{{lines}} Look at the goods or the statement first, then decide.', params: ['lines'] },
    failed: { message: 'The check of stock and money failed' },
    failed_message: { message: 'It was begun three times and did not come to an end. Nobody knows whether what is on hand and what is owed still agrees with the ledgers. Open the check to see why, and press Check Now to try again.' },
    late: { message: 'The check of stock and money does not end' },
    late_message: { message: 'It was asked for two hours ago. Are the background jobs switched on, and does the server run? Until a check is done, stock and accounts are closed only with Close Anyway.' },
    empty: { message: 'nothing' },
    line: { message: '{{number}}, {{where}}: kept {{kept}}, worked out {{worked_out}}.', params: ['number', ...NUMBERS.params] },
    line_without_numbers: { message: '{{number}}, {{where}}.', params: ['number', 'where'] },
    // Which number it is.
    ...Object.fromEntries(KINDS.map(({ value, label }) => [value, { message: label }])),
  },
  handler: checkNotice,
  capabilities: [],
  timeoutMs: 5_000,
});
