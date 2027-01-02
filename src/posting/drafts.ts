import { P } from '@objectstack/spec';

export {
  SALES_ORDER, PURCHASE_ORDER, DELIVERY, PURCHASE_RECEIPT, PURCHASE_REQUEST, BILL, BILL_OPERATIONS, WORK_ORDER, WORK_ORDER_MATERIALS, WORK_ORDER_OPERATIONS, MATERIAL_ISSUE, PRODUCTION_REPORT,
  BLANKET_SALES_ORDER, BLANKET_PURCHASE_ORDER,
} from '../logic/drafts.js';

/**
 * When the hook of an order runs: not for what a line writes to its order, because every start costs a sandbox, 10 to 20 ms for each line of a save. A line
 * writes the total, that with tax, the last line number or, to hold the order, `held_by_line` (`lineOfDraft`), and who has changed it.
 *
 * ⛔ Only what a person cannot send tells the two apart. These fields are read-only, and the platform takes them out of what a person writes before it
 * evaluates the condition. That nothing changes does not: a person saves a form as it was opened, and that write can land after somebody gave the order
 * another supplier and confirmed it.
 */
export const orderWrittenByHand = P`previous == null || (record.total == previous.total && record.total_with_tax == previous.total_with_tax && record.last_line_number == previous.last_line_number && record.held_by_line == previous.held_by_line && record.changed_by == previous.changed_by)`;
/** The same for a blanket order, which has no tax. */
export const blanketWrittenByHand = P`previous == null || (record.total == previous.total && record.last_line_number == previous.last_line_number && record.held_by_line == previous.held_by_line)`;

/**
 * When the hook of an order's line runs. An action that changes one of the quantities of the line, or inserts a numbered line, passes it
 * by, which saves a sandbox of 30 ms for each. A person cannot: these fields are read-only, and the platform takes them out of what a
 * person writes before it evaluates the condition.
 *
 * ⚠️ An action that writes a line and leaves these quantities as they are still runs the hook, at about 30 ms for each line: Change dates, or a
 * Confirm that writes a line of which nothing changed. So write only the lines that change.
 */
export const orderLineWrittenByHand = (...quantities: string[]) =>
  `previous == null ? record.line_number == null : (${quantities.map((field) => `record.${field} == previous.${field}`).join(' && ')})`;
/** What Confirm keeps of a line for its bills (`lastConfirmed` in src/logic/money/to-bill.ts). After a change of the price alone it writes nothing else. */
export const KEPT_AT_CONFIRM = ['confirmed_quantity', 'confirmed_unit', 'confirmed_price', 'confirmed_discount', 'confirmed_tax_rate'];
/** What only actions write of the blanket order that an order line is taken from (rule 325 of docs/stages/07/design.md). */
export const TAKEN_OF_BLANKET = ['takes_quantity', 'confirmed_blanket_order_line'];
/** The same for the line of an issue, of which an action writes the base quantity, or empties the shelf. */
export const MOVED_LINE_WRITTEN_BY_HAND =
  'previous == null ? record.line_number == null : (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity && record.shelf_place == previous.shelf_place)';
/**
 * And for the line of a receipt or a delivery, on which Post and Reverse write the status of the document too, and the job of src/logic/orders/fill-in-orders.ts the order of its order line and whether that is for outside work.
 *
 * ⛔ That job writes all lines of an order at once, and what the hook adds to one row of such a write goes to every row of it: item and unit of one line went to all of them (#768). So a field that an
 * action or a job writes to several of these lines stands in this condition.
 */
export const goodsLineWrittenByHand = (order: 'purchase_order' | 'sales_order') =>
  `previous == null ? record.line_number == null : (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity && record.document_status == previous.document_status && record.shelf_place == previous.shelf_place && record.${order} == previous.${order}${order === 'purchase_order' ? ' && record.outside_work == previous.outside_work' : ''})`;
