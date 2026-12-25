import type { RefusalCode } from '../posting/refusals.js';

/**
 * What the functions of src/logic/outside/ordering.ts refuse with, by who calls them. **Card 7 of stage 5 owns this file.** The hook of a purchase order line is still a source text,
 * and so are the two pieces of it that are here.
 */

/** Of the hook of a purchase order line. */
export const ORDERED_LINE_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];
/** Rule 272, right behind `lineOfDraft(PURCHASE_ORDER)`: item, unit and warehouse of a line that names an operation, on `line` and `ctx.input`.
 * Until that is written nobody names an operation: nothing would check it, and the line would be counted all the same. */
export const outsideOnOrderLine = `
      if (byPerson && ctx.event !== 'beforeDelete' && (line.work_order_operation || line.scrapped_is_paid)) throw { code: 'NOT_BUILT_YET' };
`;
/** Rule 278, the last text of that hook: *on order* of the operation when a confirmed line is deleted. */
export const outsideOrderLineSaved = '';

/** Of Confirm, Reopen, Close and Cancel of a purchase order. */
export const ON_ORDER_REFUSALS = [] satisfies RefusalCode[];
/** Of Copy of a purchase order. */
export const COPIED_REFUSALS = [] satisfies RefusalCode[];
/** Of the hooks of a work order and its operations, and of *Load Bill of Materials*. */
export const NAMED_OPERATION_REFUSALS = [] satisfies RefusalCode[];
/** Of the hooks in src/hooks/outside-work.hook.ts. */
export const USED_OUTSIDE_REFUSALS = [] satisfies RefusalCode[];
