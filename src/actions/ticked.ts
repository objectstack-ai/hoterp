/**
 * What an action works on that is for ticked rows of a list and for one row by itself. A list calls it once for all ticked rows
 * (`bulkActionDefs`, `execution: 'aggregate'`). **With one row ticked it does not:** 19.0.0 then offers what is in that row's own menu, and so do the cards
 * on a phone. So such an action is in the row's menu too: spread `TICKED_ROWS`, and ask `tickedOf` (src/logic/pressed.ts) for the ids.
 */
export const TICKED_ROWS = { locations: ['record_row' as const] };
