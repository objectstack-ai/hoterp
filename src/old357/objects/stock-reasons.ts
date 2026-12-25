/** Why goods come in or go out. A movement offers those of its type; the ledger also has the two that no document states. */
export const RECEIPT_REASONS = [
  { value: 'purchase', label: 'Purchase' },
  { value: 'returned_by_customer', label: 'Returned by Customer' },
  { value: 'made', label: 'Made' },
  { value: 'brought_back', label: 'Brought Back' },
  { value: 'opening_stock', label: 'Opening Stock' },
  { value: 'found', label: 'Found' },
];
export const ISSUE_REASONS = [
  { value: 'sale', label: 'Sale' },
  { value: 'returned_to_supplier', label: 'Returned to Supplier' },
  { value: 'used_in_making', label: 'Used in Making' },
  { value: 'own_use', label: 'Own Use' },
  { value: 'sample', label: 'Sample' },
  { value: 'scrap', label: 'Scrap' },
];
export const OTHER_REASON = { value: 'other', label: 'Other' };
export const LEDGER_ONLY_REASONS = [
  { value: 'count', label: 'Count' },
  { value: 'transfer', label: 'Transfer' },
];

/**
 * The reasons that put right what the system holds: only who may post corrections posts or reverses them, and a count that was taken
 * before one is refused (rule 22). The posting routine has this list for every body, so ⛔ never write it out in an action.
 */
export const CORRECTIONS = [...RECEIPT_REASONS, ...ISSUE_REASONS, OTHER_REASON].filter(({ value }) =>
  ['opening_stock', 'found', 'scrap', 'other'].includes(value),
);
