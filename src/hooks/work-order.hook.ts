import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { materialSaved, operationSaved, orderInserted, orderSaved } from '../logic/production/orders-as-saved.js';
import { orderLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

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
    'DOCUMENT_BUSY',
  ),
  runAs: 'system', // the status is read-only for a person
  handler: orderSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

export const FillInWorkOrder = defineHook({
  name: 'erp_work_order_saved',
  label: 'A new work order takes the materials and operations of its bill',
  object: 'erp_work_order',
  events: ['afterInsert'],
  condition: P`record.last_line_number == null || record.last_line_number == 0`, // not one that comes with its lines, see above
  runAs: 'system',
  handler: orderInserted,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

export const KeepWorkOrderMaterialWithDraft = defineHook({
  name: 'erp_work_order_material_of_draft',
  label: 'A material changes only while its work order is a draft',
  object: 'erp_work_order_material',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // Without a number it is on its way out: `deleteLines` in src/logic/production/orders-as-saved.ts. So is an operation without a product.
  condition: `(previous == null || record.line_number != null) && (${orderLineWrittenByHand(
    'planned_quantity', 'required_quantity', 'issued_quantity', 'returned_quantity', 'taken_quantity', 'owed_quantity', 'still_needed_quantity', 'more_than_planned_quantity',
    'reserved_quantity',
  )})`,
  refusals: refusals(
    'WORK_ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'SERVICE_NOT_IN_STOCK', 'TOO_MANY_DECIMALS', 'BATCHES_ARE_ISSUED', 'MATERIAL_STAYS',
    'WAREHOUSE_INACTIVE',
  ),
  runAs: 'system',
  handler: materialSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

export const KeepWorkOrderOperationWithDraft = defineHook({
  name: 'erp_work_order_operation_of_draft',
  label: 'An operation changes only while its work order is a draft',
  object: 'erp_work_order_operation',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? record.product == null : (record.product != null && record.planned_minutes == previous.planned_minutes && record.good_quantity == previous.good_quantity && record.scrapped_quantity == previous.scrapped_quantity && record.minutes_reported == previous.minutes_reported && record.ready_quantity == previous.ready_quantity && record.left_to_do_quantity == previous.left_to_do_quantity)`,
  refusals: refusals('WORK_ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'OPERATION_STAYS', 'WORK_CENTER_INACTIVE'),
  runAs: 'system',
  handler: operationSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
