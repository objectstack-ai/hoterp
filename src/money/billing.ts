import type { Side } from '../objects/money.js';
import type { RefusalCode } from '../posting/refusals.js';

/** What the buttons **Bill** and *Settled Outside* say: rule 51 of docs/stages/03/design.md. What they do is in src/logic/money/billing.ts. */

export const BILLING_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_BILL', 'COMPANY_CURRENCY_MISSING', 'EXCHANGE_RATE_MISSING'] satisfies RefusalCode[];

const WORDS = {
  sales: { Party: 'Customer', party: 'customer', traded: 'sale', check: 'Check them, add freight and other charges, then post them.' },
  purchase: { Party: 'Supplier', party: 'supplier', traded: 'receipt', check: "Compare each with the supplier's paper, enter its number and its total, then post it." },
} satisfies Record<Side, unknown>;
/** What a list says about a ticked row of which nothing is on a new draft, by its `why`: the `texts` of the actions. */
export const notBilled = (side: Side) => ({
  not_confirmed: { message: 'Neither confirmed nor closed.' },
  not_traded: { message: `Not a posted ${WORDS[side].traded}.` },
  no_party: { message: `It names no ${WORDS[side].party}, so it counts as paid.` },
  nothing_open: { message: 'Nothing is to bill.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  before_tax: { message: 'Confirmed before orders had tax. Reopen and confirm the order once, then press Bill again.' },
});

/** The dialog after Bill: the new drafts, and what was left out and why. */
export const draftBills = (side: Side) => ({
  title: 'Draft Bills',
  description: WORDS[side].check,
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [
        { path: 'number', label: 'Bill', recordLink: { object: side === 'sales' ? 'erp_sales_bill' : 'erp_purchase_bill', recordId: 'id' } }, { path: 'party', label: WORDS[side].Party }, { path: 'lines', label: 'Lines' }, { path: 'total', label: 'Total' }, { path: 'currency', label: 'Currency' },
      ],
    },
    // Rule 218 of docs/stages/06-quality/design.md
    ...(side === 'purchase' ? [{
      path: 'not_settled', label: 'On These Drafts, but Waiting for Inspection or Held', format: 'table' as const,
      columns: [{ path: 'document', label: 'Order or Movement' }, { path: 'line', label: 'Line' }, { path: 'item', label: 'Item' }, { path: 'open', label: 'Inspection or Hold' }],
    }] : []),
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'not_confirmed', label: 'Left Out: Neither Confirmed nor Closed', format: 'text' as const },
    { path: 'before_tax', label: 'Left Out: Confirmed Before Orders Had Tax. Reopen and Confirm Once', format: 'text' as const },
    { path: 'not_traded', label: `Left Out: Not a Posted ${side === 'sales' ? 'Sale' : 'Receipt'}`, format: 'text' as const },
    { path: 'no_party', label: `Left Out: No ${WORDS[side].Party}, so It Counts as Paid`, format: 'text' as const },
  ],
});
