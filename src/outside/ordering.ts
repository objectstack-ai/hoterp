import type { RefusalCode } from '../posting/refusals.js';

/** What the functions of src/logic/outside/ordering.ts refuse with, by who calls them. */

/** Of the hook of a purchase order line. */
export const ORDERED_LINE_REFUSALS = ['LINE_NOT_FOR_OPERATION', 'LINE_KEEPS_OPERATION'] satisfies RefusalCode[];
/** Of Confirm, Reopen, Close and Cancel of a purchase order, and with card 9 of Post and Reverse of a receipt. */
export const ON_ORDER_REFUSALS = ['LINE_NOT_FOR_OPERATION', 'LINE_WAREHOUSE_MISSING', 'OUTSIDE_WORK_RECEIVED', 'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY'] satisfies RefusalCode[];
/** Of Copy of a purchase order. */
export const COPIED_REFUSALS = ['ONLY_OUTSIDE_WORK'] satisfies RefusalCode[];
/** Of the hooks of a work order and its operations, and of *Load Bill of Materials*. */
export const NAMED_OPERATION_REFUSALS = ['OUTSIDE_WORK_IS_NAMED'] satisfies RefusalCode[];
/** Of the hooks in src/hooks/outside-work.hook.ts. */
export const USED_OUTSIDE_REFUSALS = ['USED_BY_OUTSIDE_WORK'] satisfies RefusalCode[];
