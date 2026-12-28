/** What the lines of a cost journal are for, in the order in which they stand: rule 91 of docs/stages/03/design.md. The last four have no account. */
export const JOURNAL_LINES = [
  { value: 'stock', label: 'Stock' },
  { value: 'received_not_billed', label: 'Received, Not Billed' },
  { value: 'billed_not_here', label: 'Billed, Not Here' },
  { value: 'own_use', label: 'Own Use' },
  { value: 'samples', label: 'Samples' },
  { value: 'scrap', label: 'Scrap' },
  { value: 'count_differences', label: 'Count Differences' },
  { value: 'brought_back', label: 'Brought Back' },
  { value: 'opening_stock', label: 'Opening Stock and Settled Outside' },
  { value: 'production', label: 'Production' },
  { value: 'added_cost', label: 'Added Cost' },
  { value: 'cost_of_goods', label: 'Cost of Goods' },
  { value: 'other', label: 'Reason Other, and Added Cost without a Bill' },
  { value: 'sent_back', label: 'Goods Sent Back: Difference from What They Cost' },
  { value: 'exchange_rates', label: "Exchange Rates of Suppliers' Credits" },
  { value: 'credited_short', label: 'Credited Short' },
] as const;
export type JournalLine = (typeof JOURNAL_LINES)[number]['value'];
