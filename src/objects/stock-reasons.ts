/** Why goods come in or go out. A movement offers those of its type; the ledger also has the two that no document states. */
export const RECEIPT_REASONS = [
  { value: 'purchase', label: 'Purchase' },
  { value: 'returned', label: 'Returned' },
  { value: 'opening_stock', label: 'Opening Stock' },
  { value: 'found', label: 'Found' },
];
export const ISSUE_REASONS = [
  { value: 'sale', label: 'Sale' },
  { value: 'returned_to_supplier', label: 'Returned to Supplier' },
  { value: 'own_use', label: 'Own Use' },
  { value: 'sample', label: 'Sample' },
  { value: 'scrap', label: 'Scrap' },
];
export const OTHER_REASON = { value: 'other', label: 'Other' };
export const LEDGER_ONLY_REASONS = [
  { value: 'count', label: 'Count' },
  { value: 'transfer', label: 'Transfer' },
];
