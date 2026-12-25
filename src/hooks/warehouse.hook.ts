import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { unusedWarehouseDeleted, warehouseInactive } from '../logic/items/warehouse-as-saved.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 11: a warehouse that holds stock cannot be made inactive, and none with open lines of live orders or submitted requests: *What changes in
 * stage 1's rules* in docs/stages/02/design.md. ⛔ What a live work order adds (stage 4) is in src/logic/production/items-in-making.ts.
 */
export const KeepWarehouseWithStock = defineHook({
  name: 'erp_warehouse_with_stock',
  label: 'A warehouse that holds stock or has open orders stays active',
  object: 'erp_warehouse',
  events: ['beforeUpdate'],
  condition: P`record.active != true && previous.active == true`,
  runAs: 'system',
  refusals: refusals('WAREHOUSE_HOLDS_STOCK', 'WAREHOUSE_HAS_ORDERS'),
  handler: warehouseInactive,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});

/**
 * A warehouse that nothing refers to can be deleted, like an unused item: item.hook.ts. Its reorder levels, of which there may be thousands, go in
 * one call: one after the other, 5,000 do not go within the 30 seconds. ⚠️ Beside somebody who presses *Order* on several of them, the database can
 * stop one of the two. Nothing of that one is written then, and it works when pressed again.
 * ⛔ No write to the warehouse to make them wait for each other: it works, but then whoever ordered last is shown as the last who changed the warehouse.
 */
export const DeleteUnusedWarehouse = defineHook({
  name: 'erp_unused_warehouse',
  label: 'An unused warehouse goes with its reorder levels and its part of the plan',
  object: 'erp_warehouse',
  events: ['beforeDelete'],
  runAs: 'system', // who keeps the warehouses may not delete a reorder level
  handler: unusedWarehouseDeleted,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
