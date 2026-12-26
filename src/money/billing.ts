import type { RefusalCode } from '../posting/refusals.js';

/** What the buttons **Bill** and *Settled Outside* say: rule 51 of docs/stages/03/design.md. What they do is in src/logic/money/billing.ts. */

export const BILLING_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_BILL', 'COMPANY_CURRENCY_MISSING', 'EXCHANGE_RATE_MISSING'] satisfies RefusalCode[];

/** What a list says about a ticked row of which nothing is on a new draft, by its `why`: the `texts` of the actions. */
export const NOT_BILLED = {
  not_confirmed: { message: 'Neither confirmed nor closed.' },
  not_traded: { message: 'Not a posted sale.' },
  no_party: { message: 'It names no customer, so it counts as paid.' },
  nothing_open: { message: 'Nothing is to bill.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  before_tax: { message: 'Confirmed before orders had tax. Reopen and confirm the order once, then press Bill again.' },
};

/** The dialog after Bill: the new drafts, and what was left out and why. */
export const DRAFT_BILLS = {
  title: 'Draft Bills',
  description: 'Check them, add freight and other charges, then post them.',
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [{ path: 'number', label: 'Bill' }, { path: 'party', label: 'Customer' }, { path: 'lines', label: 'Lines' }, { path: 'total', label: 'Total' }, { path: 'currency', label: 'Currency' }],
    },
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'not_confirmed', label: 'Left Out: Neither Confirmed nor Closed', format: 'text' as const },
    { path: 'before_tax', label: 'Left Out: Confirmed Before Orders Had Tax. Reopen and Confirm Once', format: 'text' as const },
    { path: 'not_traded', label: 'Left Out: Not a Posted Sale', format: 'text' as const },
    { path: 'no_party', label: 'Left Out: No Customer, so It Counts as Paid', format: 'text' as const },
  ],
};
