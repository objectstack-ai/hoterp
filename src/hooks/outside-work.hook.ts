import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { serviceRests, supplierRests, workCenterRests } from '../logic/outside/used-by-operations.js';
import { refusals } from '../posting/refusals.js';

/** Rule 279 of docs/stages/05/design.md: a supplier, a work center or a service that an outside operation of a live work order names is not made inactive. */
const madeInactive = {
  events: ['beforeUpdate' as const],
  condition: P`previous.active != false && record.active == false`,
  refusals: refusals('USED_BY_OUTSIDE_WORK'),
  runAs: 'system' as const, // whoever keeps suppliers need not see work orders
  capabilities: ['api.read' as const],
  timeoutMs: 5_000,
};

export const KeepSupplierOfOutsideWork = defineHook({
  name: 'erp_supplier_of_outside_work', label: 'A supplier who has outside work stays active', object: 'erp_supplier', ...madeInactive, handler: supplierRests,
});
export const KeepWorkCenterOfOutsideWork = defineHook({
  name: 'erp_work_center_of_outside_work', label: 'A work center of outside work stays active', object: 'erp_work_center', ...madeInactive, handler: workCenterRests,
});
export const KeepServiceOfOutsideWork = defineHook({
  name: 'erp_service_of_outside_work', label: 'A service that outside work names stays active', object: 'erp_item', ...madeInactive, handler: serviceRests,
});
