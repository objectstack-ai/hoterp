import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { markRestored, outsideOrderLineDeleted, serviceInactive, supplierInactive, workCenterInactive } from '../logic/outside/ordering.js';
import { USED_OUTSIDE_REFUSALS } from '../outside/ordering.js';
import { refusals } from '../posting/refusals.js';

/** Rule 278. Not a part of the hook of the line, whose script would be too large with it, and few lines need it. */
export const OnOrderWithoutDeletedLine = defineHook({
  name: 'erp_purchase_order_line_not_outside',
  label: 'A deleted line is no longer on order for its operation',
  object: 'erp_purchase_order_line',
  events: ['beforeDelete'],
  priority: 200, // after the hook of the line, which holds the purchase order
  // As it was before the wait: a line keeps its operation once it was confirmed, and before that nothing of it is on order.
  condition: P`has(previous.work_order_operation) && previous.work_order_operation != null`,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY'),
  runAs: 'system', // purchasing does not write work orders
  handler: outsideOrderLineDeleted,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/** Not a part of the hook of the restored line either, for the same reason. The mark says what the operation says, also of a line from before there was one. */
export const RestoredLineIsForOutsideWork = defineHook({
  name: 'erp_purchase_order_line_is_back_outside',
  label: 'A line that comes back says whether it is for outside work',
  object: 'erp_purchase_order_line',
  events: ['afterRestore'],
  priority: 200,
  condition: P`(has(record.work_order_operation) && record.work_order_operation != null) != (has(record.outside_work) && record.outside_work == true)`,
  runAs: 'system',
  handler: markRestored,
  capabilities: ['api.write'],
  timeoutMs: 30_000,
});

/**
 * Rule 279 of docs/stages/05/design.md: a supplier, a work center or a service that an outside operation of a live work order names is not made inactive.
 */
const madeInactive = {
  events: ['beforeUpdate' as const],
  condition: P`previous.active != false && record.active == false`,
  refusals: refusals(...USED_OUTSIDE_REFUSALS),
  runAs: 'system' as const, // whoever keeps suppliers need not see work orders
  capabilities: ['api.read' as const],
  timeoutMs: 5_000,
};

export const KeepSupplierOfOutsideWork = defineHook({
  name: 'erp_supplier_of_outside_work', label: 'A supplier who has outside work stays active', object: 'erp_supplier', ...madeInactive, handler: supplierInactive,
});
export const KeepWorkCenterOfOutsideWork = defineHook({
  name: 'erp_work_center_of_outside_work', label: 'A work center of outside work stays active', object: 'erp_work_center', ...madeInactive, handler: workCenterInactive,
});
export const KeepServiceOfOutsideWork = defineHook({
  name: 'erp_service_of_outside_work', label: 'A service that outside work names stays active', object: 'erp_item', ...madeInactive, handler: serviceInactive,
});
