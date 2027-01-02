import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { pressCheckNow } from '../logic/checks/check-now.js';
import { rebuild } from '../logic/checks/rebuild.js';
import { KINDS } from '../objects/kept-numbers.js';
import { refusals } from '../posting/refusals.js';
import { TICKED_ROWS } from './ticked.js';

/** Rule 402 of docs/stages/07/design.md. ⛔ No `requiredPermissions`: those would have to be held all together, and whoever administers the organization may press it without a position. The body asks for one of the two. */
const checkNow = {
  label: 'Check Now',
  icon: 'list-checks',
  type: 'script' as const,
  locations: ['list' as const],
  visible: P`current_user.hasCapability('erp_check_now') || current_user.hasCapability('setup.write')`,
  confirmText: 'Works out what is on hand, what is delivered and billed, what is owed and what goods cost from the ledgers and documents, and compares it with what is kept. It changes nothing, and people can go on working.',
  successMessage: '{{ result.check }} begins within a minute. Whoever puts differences right is told what is new.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  handler: pressCheckNow,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
};
export const CheckNow = defineAction({ ...checkNow, name: 'erp_check_now', objectName: 'erp_check', variant: 'primary' });
/** On the list of closings, which ask for a check (rule 403). */
export const CheckBeforeClosing = defineAction({ ...checkNow, name: 'erp_check_before_closing', objectName: 'erp_stock_closing' });

/** Rule 406. ⛔ Not for an AI agent: somebody has to look at the goods or the statement first. */
export const Rebuild = defineAction({
  name: 'erp_rebuild',
  label: 'Rebuild from the Ledger',
  objectName: 'erp_difference',
  icon: 'refresh-cw',
  type: 'script',
  ...TICKED_ROWS,
  visible: P`record.status == 'open' && record.kind != 'document_line' && ((record.whose == 'stock' && current_user.hasCapability('erp_rebuild_stock')) || (record.whose == 'money' && current_user.hasCapability('erp_rebuild_money')))`,
  description: 'Each number becomes what the list shows as Worked Out. Look at the goods or at the statement first: when the ledger is what is wrong, this carries the mistake on, and the document has to be corrected instead.',
  submitText: 'Rebuild',
  params: [{ name: 'note', label: 'Note', type: 'textarea', required: true, helpText: 'What you looked at, and why the ledger is right.' }],
  refreshAfter: true,
  resultDialog: {
    title: 'Rebuilt from the Ledger',
    acknowledge: 'Close',
    fields: [
      { path: 'rebuilt', label: 'Rebuilt', format: 'text' },
      { path: 'costs', label: 'Rebuilt When the Costs Are Worked Out, in Ten Minutes or So', format: 'text' },
      { path: 'left', label: 'Left: Tick Them Again and Press Rebuild Once More', format: 'text' },
      { path: 'not_rebuilt', label: 'Not Rebuilt', format: 'table', columns: [{ path: 'where', label: 'Where' }, { path: 'number', label: 'Number' }, { path: 'why', label: 'Why' }] },
    ],
  },
  texts: {
    line: { message: 'The document and its row in the ledger say two things, and neither is a sum. Ask whoever looks after the system.' },
    missing: { message: 'The record itself is missing. Ask whoever looks after the system.' },
    wrong_source: { message: 'What the ledger gives cannot be right: it is below zero, less than waits or is held, or more than the document. Ask whoever looks after the system.' },
    busy: { message: 'Somebody is posting for it. Try again.' },
    not_open: { message: 'It is no longer open.' },
    not_yours: { message: 'Stock is put right by a stock manager, and money by an accounts manager.' },
    ...Object.fromEntries(KINDS.map(({ value, label }) => [`number_${value}`, { message: label }])),
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'REBUILD_NOTE_MISSING', 'DOCUMENT_BUSY', 'MONEY_BUSY', 'STOCK_BUSY'),
  handler: rebuild,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
