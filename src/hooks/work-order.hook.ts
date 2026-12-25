import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { OUTSIDE_OPERATION_REFUSALS } from '../outside/operations.js';
import { NAMED_OPERATION_REFUSALS } from '../outside/ordering.js';
import { WORK_ORDER, WORK_ORDER_MATERIALS, WORK_ORDER_OPERATIONS, draftOnly, lineOfDraft, orderLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { afterOrderSaved, beforeMaterialTaken, beforeOrderTaken, materialAsSaved, operationAsSaved, orderAsSaved } from '../production/orders-as-saved.js';

/**
 * Rule 8 for a work order, its materials and its operations: what is saved while someone releases, finishes or cancels it is either part of that or refused.
 * Posting changes quantities only, and passes these hooks by.
 *
 * ⛔ Card 5 writes in the shared texts and not here. A new refusal is the one thing to add to this file.
 */
export const KeepWorkOrderWithDraft = defineHook({
  name: 'erp_work_order_of_draft',
  label: 'A work order changes only while it is a draft',
  object: 'erp_work_order',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // One that comes with its base unit, which nobody can write, comes with everything: from the demo company, or from an action that makes orders for what is missing.
  condition: P`previous == null ? record.base_unit == null : (record.status == previous.status && record.made_quantity == previous.made_quantity && record.open_quantity == previous.open_quantity)`,
  refusals: refusals(
    'WORK_ORDER_JUST_CHANGED', 'WORK_ORDER_WAS_RELEASED', 'WORK_ORDER_KEEPS_PRODUCT', 'BILL_NOT_USABLE', 'WAREHOUSE_INACTIVE', 'MADE_FOR_ANOTHER_ITEM', 'MADE_IN_A_RING',
    'DOCUMENT_BUSY', ...NAMED_OPERATION_REFUSALS,
  ),
  runAs: 'system', // the status is read-only for a person
  body: { language: 'js', source: beforeOrderTaken + draftOnly(WORK_ORDER) + orderAsSaved, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});

export const FillInWorkOrder = defineHook({
  name: 'erp_work_order_saved',
  label: 'A new work order takes the materials and operations of its bill',
  object: 'erp_work_order',
  events: ['afterInsert'],
  condition: P`record.last_line_number == null || record.last_line_number == 0`, // not one that comes with its lines, see above
  runAs: 'system',
  body: { language: 'js', source: afterOrderSaved, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});

export const KeepWorkOrderMaterialWithDraft = defineHook({
  name: 'erp_work_order_material_of_draft',
  label: 'A material changes only while its work order is a draft',
  object: 'erp_work_order_material',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // Without a number it is on its way out: DELETE_LINES in src/production/orders-as-saved.ts. So is an operation without a product.
  condition: `(previous == null || record.line_number != null) && (${orderLineWrittenByHand(
    'planned_quantity', 'required_quantity', 'issued_quantity', 'returned_quantity', 'taken_quantity', 'owed_quantity', 'still_needed_quantity', 'more_than_planned_quantity',
    'reserved_quantity',
  )})`,
  refusals: refusals(
    'WORK_ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'SERVICE_NOT_IN_STOCK', 'TOO_MANY_DECIMALS', 'BATCHES_ARE_ISSUED', 'MATERIAL_STAYS',
    'WAREHOUSE_INACTIVE',
  ),
  runAs: 'system',
  body: {
    language: 'js',
    // ⛔ In this order: what names a deleted material is taken first, then the order, and each text uses what the ones before it leave.
    source: beforeMaterialTaken + lineOfDraft(WORK_ORDER_MATERIALS) + materialAsSaved,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
  },
});

export const KeepWorkOrderOperationWithDraft = defineHook({
  name: 'erp_work_order_operation_of_draft',
  label: 'An operation changes only while its work order is a draft',
  object: 'erp_work_order_operation',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? record.product == null : (record.product != null && record.planned_minutes == previous.planned_minutes && record.good_quantity == previous.good_quantity && record.scrapped_quantity == previous.scrapped_quantity && record.minutes_reported == previous.minutes_reported && record.ready_quantity == previous.ready_quantity && record.left_to_do_quantity == previous.left_to_do_quantity && record.to_inspect_quantity == previous.to_inspect_quantity && record.held_quantity == previous.held_quantity && record.on_order_quantity == previous.on_order_quantity && record.sent_quantity == previous.sent_quantity && record.at_supplier_quantity == previous.at_supplier_quantity && record.something_to_send == previous.something_to_send && record.not_needed_quantity == previous.not_needed_quantity && record.expected_on == previous.expected_on && record.supplier_name == previous.supplier_name)`,
  refusals: refusals(
    'WORK_ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'OPERATION_STAYS', 'WORK_CENTER_INACTIVE', 'INSPECTION_PLAN_INACTIVE', ...OUTSIDE_OPERATION_REFUSALS, ...NAMED_OPERATION_REFUSALS,
  ),
  runAs: 'system',
  body: { language: 'js', source: lineOfDraft(WORK_ORDER_OPERATIONS) + operationAsSaved, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});
