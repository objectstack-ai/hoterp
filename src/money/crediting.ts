import type { Side } from '../objects/money.js';
import type { RefusalCode } from '../posting/refusals.js';

/** What the button **Credit** says: rule 58 of docs/stages/03/design.md. What it does is in src/logic/money/credit-drafts.ts. */

export const CREDITING_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_CREDIT', 'NOT_POSTED', 'ALREADY_REVERSED', 'CURRENCY_MISSING', 'EXCHANGE_RATE_MISSING'] satisfies RefusalCode[];

/** What a list says about a ticked row of which nothing is on a new draft: the `texts` of the actions. */
export const NOT_CREDITED = {
  not_confirmed: { message: 'Neither confirmed nor closed.' },
  nothing_open: { message: 'Nothing is to credit.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
};

/** The dialog after Credit: the new drafts, what was left out and why, and the bills on which something was deducted. */
export const draftCredits = (side: Side) => ({
  title: 'Draft Credits',
  description: 'Check them, then post them.',
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [{ path: 'number', label: 'Credit', recordLink: { object: side === 'sales' ? 'erp_sales_bill' : 'erp_purchase_bill', recordId: 'id' } }, { path: 'party', label: side === 'sales' ? 'Customer' : 'Supplier' }, { path: 'lines', label: 'Lines' }, { path: 'total', label: 'Total' }, { path: 'currency', label: 'Currency' }],
    },
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'not_confirmed', label: 'Left Out: Neither Confirmed nor Closed', format: 'text' as const },
    {
      path: 'deductions', format: 'text' as const,
      label: side === 'sales' ? 'Something Was Deducted on These Bills. If It No Longer Applies, Charge It on a New Bill' : 'Something Was Deducted on These Bills. See What the Paper Says of It',
    },
  ],
});
