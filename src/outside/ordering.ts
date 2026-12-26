import type { RefusalCode } from '../posting/refusals.js';

/**
 * What the functions of src/logic/outside/ordering.ts refuse with, by who calls them. **Card 7 of stage 5 owns this file.**
 */

/** Of the hook of a purchase order line. */
export const ORDERED_LINE_REFUSALS = ['NOT_BUILT_YET'] satisfies RefusalCode[];

/** Of Confirm, Reopen, Close and Cancel of a purchase order. */
export const ON_ORDER_REFUSALS = [] satisfies RefusalCode[];
/** Of Copy of a purchase order. */
export const COPIED_REFUSALS = [] satisfies RefusalCode[];
/** Of the hooks of a work order and its operations, and of *Load Bill of Materials*. */
export const NAMED_OPERATION_REFUSALS = [] satisfies RefusalCode[];
/** Of the hooks in src/hooks/outside-work.hook.ts. */
export const USED_OUTSIDE_REFUSALS = [] satisfies RefusalCode[];
