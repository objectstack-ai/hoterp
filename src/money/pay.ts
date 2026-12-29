import type { RefusalCode } from '../posting/refusals.js';

/** What the button **Pay** says: *Screens* of docs/stages/03/design.md. What it does is in src/logic/money/pay.ts. */

export const PAY_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NO_PAYMENT_MADE', 'CURRENCY_MISSING', 'COMPANY_CURRENCY_MISSING'] satisfies RefusalCode[];

/** What the list says about a ticked row that is on no new draft. */
export const NOT_PAID = {
  nothing_open: { message: 'Nothing is open on it any more.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  on_hold: { message: 'Payments to this supplier are on hold: {{ why }}', params: ['why'] },
  covered: { message: 'What was ticked comes to nothing to pay. Press Match to set the credits off against the bills.' },
};
export const DRAFT_PAYMENTS = {
  title: 'Draft Payments',
  description: 'Check each one and post it when the money has been sent.',
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [
        { path: 'number', label: 'Payment', recordLink: { object: 'erp_supplier_payment', recordId: 'id' } }, { path: 'party', label: 'Supplier' }, { path: 'lines', label: 'Lines' }, { path: 'amount', label: 'Amount' }, { path: 'currency', label: 'Currency' },
      ],
    },
    { path: 'on_hold', label: 'Left Out: Payments on Hold', format: 'text' as const },
    { path: 'not_here', label: 'Billed, Not Here', format: 'text' as const },
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'covered', label: 'Left Out: Covered by Credits. Press Match', format: 'text' as const },
    { path: 'nothing_open', label: 'Left Out: Nothing Open', format: 'text' as const },
  ],
};
