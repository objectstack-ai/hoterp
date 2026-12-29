/** What the lines of a cost journal are for, in the order in which they stand: rule 91 of docs/stages/03/design.md. The last four have no account. */
export const JOURNAL_LINES = ['stock', 'received_not_billed', 'billed_not_here', 'delivered_not_billed', 'own_use', 'samples', 'scrap', 'count_differences', 'brought_back', 'opening_stock', 'production', 'added_cost', 'cost_of_goods', 'other', 'sent_back', 'exchange_rates', 'credited_short'] as const;
export type JournalLine = (typeof JOURNAL_LINES)[number];
