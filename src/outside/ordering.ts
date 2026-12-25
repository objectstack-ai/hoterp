import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rules 272, 273, 278 and 279 of docs/stages/05/design.md: ordering outside work. **Card 7 of stage 5 owns this file.** Its texts do nothing yet, and each is called
 * already from where it belongs. What a text refuses with goes on the list beside it, which its caller declares.
 *
 * *Order of writes*: purchase orders, purchase requests, sales orders, and then the work orders, those of one kind by id, sorted in the program.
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
/**
 * Rules 272 and 278, behind the posting routine and `ORDERS`. The first is called when the purchase orders, requests and sales orders are taken.
 *
 * - `takeOutside(purchase_orders)` holds the work orders whose operations the lines of these purchase orders name, and answers what the others need.
 * - `forOutside(line)`: whether the line is one for outside work. It is one of a service and has a warehouse all the same.
 * - `refuseOutsideLine({ order, line, item, open }, outside)`: what Confirm asks of such a line. `open` is what will be open on it, a whole number.
 * - `refuseReceived(purchase_order)`: Cancel, while a receipt in force names a line for outside work.
 * - `writeOnOrder(outside)`: *on order* and *expected on* of these operations, from the purchase order lines as they are written by then, and what `numbersOf` works out
 *   from them. Change Dates calls it too, which changes no quantity.
 *
 * Whoever needs `ORDER_NUMBERS` puts it into this text. On a receipt it stands before those of receiving.ts, which then have it.
 */
export const ON_ORDER = `
const takeOutside = async (purchase_orders) => ({ operations: new Map() });
const forOutside = (line) => false;
const refuseOutsideLine = async ({ order, line, item, open }, outside) => {};
const refuseReceived = async (purchase_order) => {};
const writeOnOrder = async (outside) => {};
`;

/** Of Copy of a purchase order. */
export const COPIED_REFUSALS = [] satisfies RefusalCode[];
/** Rule 272: `copiedLines(original, lines)`: the lines that a copy gets, and in `answer` what Copy says of the others, with the outcome `without_outside_work`. */
export const COPIED_LINES = `
const copiedLines = (original, lines) => ({ kept: lines, answer: {} });
`;

/** Of the hooks of a work order and its operations, and of *Load Bill of Materials*. */
export const NAMED_OPERATION_REFUSALS = [] satisfies RefusalCode[];
/** Rule 279: `refuseNamedOperations(order, operation)` before an operation is deleted, or with none named all those of an order. */
export const NAMED_OPERATIONS = `
const refuseNamedOperations = async (order, operation) => {};
`;

/** Rule 278, for Finish and Cancel of a work order: the numbers of purchase orders that have something open for it, sorted. They are named and not changed. */
export const OPEN_OUTSIDE_ORDERS = `
const openOutsideOrders = async (work_order) => [];
`;

/** Of the hooks in src/hooks/outside-work.hook.ts. */
export const USED_OUTSIDE_REFUSALS = [] satisfies RefusalCode[];
/** Rule 279, before `field` of outside operations is made inactive: a supplier, a work center or a service. */
export const usedOutside = (field: 'supplier' | 'work_center' | 'service') => `
      // ${field}: card 7 of stage 5
`;
