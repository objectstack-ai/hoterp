import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { shelfDeleted, shelfSaved, warehouseRecoded } from '../logic/shelves/shelf-as-saved.js';
import { usualShelfSaved } from '../logic/shelves/usual-shelf.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 381 and 382 of docs/stages/07/design.md: the code, the place in the walking order, the path and the full code of a shelf, and what may be changed of it. It runs when a person changes one of
 * their fields. What the app writes itself (place, path, full code and *used*) passes it by.
 */
export const KeepShelf = defineHook({
  name: 'erp_shelf_saved',
  label: 'A shelf keeps its place in the walking order',
  object: 'erp_shelf',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`previous == null || record.code != previous.code || record.name != previous.name || record.walk_number != previous.walk_number || record.stands_in != previous.stands_in || record.active != previous.active || record.warehouse != previous.warehouse`,
  runAs: 'system', // it writes fields that are read-only for a person, and whether the warehouse has shelves
  refusals: refusals('SHELF_NOT_POSSIBLE', 'DOCUMENT_BUSY'),
  handler: shelfSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/** The platform refuses one that a document or a shelf in it names. Its usual shelves go with it. */
export const DeleteUnusedShelf = defineHook({
  name: 'erp_unused_shelf',
  label: 'A shelf that was used is not deleted',
  object: 'erp_shelf',
  events: ['beforeDelete'],
  runAs: 'system', // nobody may delete a row of what is on hand
  refusals: refusals('SHELF_NOT_POSSIBLE'),
  handler: shelfDeleted,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/** A new code of a warehouse stands in the full code of each of its shelves. In one transaction with the write of the warehouse. */
export const KeepFullCodes = defineHook({
  name: 'erp_warehouse_recoded',
  label: 'The shelves of a warehouse have its code',
  object: 'erp_warehouse',
  events: ['beforeUpdate'],
  condition: P`record.code != null && record.code != previous.code`,
  runAs: 'system',
  refusals: refusals('WAREHOUSE_CODE_ON_SHELVES'),
  handler: warehouseRecoded,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/** Rule 386. */
export const KeepUsualShelf = defineHook({
  name: 'erp_usual_shelf_saved',
  label: 'A usual shelf is one of its warehouse that goods can be put on',
  object: 'erp_usual_shelf',
  events: ['beforeInsert', 'beforeUpdate'],
  runAs: 'system',
  refusals: refusals('SHELF_NOT_POSSIBLE', 'SHELF_ON_LINE', 'SERVICE_NOT_IN_STOCK'),
  handler: usualShelfSaved,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});
