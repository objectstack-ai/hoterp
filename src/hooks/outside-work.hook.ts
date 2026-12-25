import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { USED_OUTSIDE_REFUSALS, usedOutside } from '../outside/ordering.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 279 of docs/stages/05/design.md: a supplier, a work center or a service that an outside operation of a live work order names is not made inactive.
 *
 * ⛔ Card 7 of stage 5 writes in the shared text and not here.
 */
const madeInactive = {
  events: ['beforeUpdate' as const],
  condition: P`previous.active != false && record.active == false`,
  refusals: refusals(...USED_OUTSIDE_REFUSALS),
  runAs: 'system' as const, // whoever keeps suppliers need not see work orders
};
const body = (field: Parameters<typeof usedOutside>[0]) => ({ language: 'js' as const, source: usedOutside(field), capabilities: ['api.read' as const], timeoutMs: 5_000 });

export const KeepSupplierOfOutsideWork = defineHook({
  name: 'erp_supplier_of_outside_work', label: 'A supplier who has outside work stays active', object: 'erp_supplier', ...madeInactive, body: body('supplier'),
});
export const KeepWorkCenterOfOutsideWork = defineHook({
  name: 'erp_work_center_of_outside_work', label: 'A work center of outside work stays active', object: 'erp_work_center', ...madeInactive, body: body('work_center'),
});
export const KeepServiceOfOutsideWork = defineHook({
  name: 'erp_service_of_outside_work', label: 'A service that outside work names stays active', object: 'erp_item', ...madeInactive, body: body('service'),
});
