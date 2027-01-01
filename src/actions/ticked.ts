/**
 * What an action works on that is for ticked rows of a list and for one row by itself. A list calls it once for all ticked rows
 * (`bulkActionDefs`, `execution: 'aggregate'`). **With one row ticked it does not:** 19.0.0 then offers what is in that row's own menu, and so do the cards
 * on a phone. So such an action is in the row's menu too: spread `TICKED_ROWS`, and ask `tickedOf` (src/logic/pressed.ts) for the ids.
 */
export const TICKED_ROWS = { locations: ['record_row' as const] };

/** For the dialog of whatever makes draft purchase orders: the lines that ask for more than is left of a blanket order (rule 329 of docs/stages/07/design.md). */
export const OVER_BLANKET = {
  path: 'over_blanket',
  label: 'More than Is Left of the Blanket Order: Lower the Quantity or Split the Line before You Confirm',
  format: 'table' as const,
  columns: [{ path: 'order', label: 'Order' }, { path: 'item', label: 'Item' }, { path: 'blanket', label: 'Blanket Order' }, { path: 'left', label: 'Left' }, { path: 'asked', label: 'Asked For' }],
};
