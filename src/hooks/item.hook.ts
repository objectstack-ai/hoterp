import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { itemBarcodeSaved, itemChanged, unusedItemDeleted } from '../logic/items/item-as-saved.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 4: once an item has a ledger row, its base unit, decimals and batch tracking stay. Rule 50: so does whether it is a service, and once a line of an
 * order or a request names the item, its kind, base unit and decimals stay too. The ledger is looked at first. A line of an order that is saved in the same instant
 * stores the base unit it found, and Confirm refuses it when the item has another one. What has reorder levels becomes no service: a minimum that
 * somebody entered does not disappear beside another change.
 *
 * Its code may change at any time, and then the rows that hold a copy of it to be sorted by get the new one: the reorder levels, and the balances
 * with their base unit. The prices and the supplier items follow after the item's own row (stored-item-code.hook.ts).
 *
 * A ledger row is never deleted, so one that is there refuses at once. Without one the balance rows of the item are written, in the
 * order of their ids like posting does, and then the ledger is looked at again. So this waits for a posting under way and sees its
 * ledger rows, and a posting that waits for this looks at the item again. Two changes of one item wait for each other the same way.
 * How the rows are written: src/logic/write-each.ts.
 *
 * With 1,000 rows it takes 5 seconds on PostgreSQL. More are refused, until the platform writes many rows in one call:
 * objectstack-ai/objectstack#44290.
 *
 * ⛔ What an activated bill of materials or a work order adds (stage 4) is in src/logic/production/items-in-making.ts.
 */
export const KeepItemThatMoved = defineHook({
  name: 'erp_item_that_moved',
  label: 'An item that has moved or was ordered keeps its kind, base unit and decimals, and its stock has its code',
  object: 'erp_item',
  events: ['beforeUpdate'],
  priority: 200, // after the hook that puts the code in capitals
  condition: P`record.code != previous.code || record.base_unit != previous.base_unit || record.decimals != previous.decimals || record.batch_tracked != previous.batch_tracked || record.kind != previous.kind`,
  runAs: 'system', // nobody writes a balance, and who keeps the items does not see the ledger
  refusals: refusals('ITEM_HAS_MOVED', 'BASE_UNIT_IS_OTHER_UNIT', 'KIND_STAYS', 'ITEM_IS_ORDERED', 'ITEM_HAS_BATCHES', 'ITEM_CODE_ON_TOO_MANY_ROWS', 'ITEM_IS_MADE'),
  handler: itemChanged,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/** A barcode has one answer, across items and their other units. It is saved as scanned, without spaces around it, and a blank one is none. */
export const KeepItemBarcode = defineHook({
  name: 'erp_item_barcode',
  label: 'The barcode of an item belongs to nothing else',
  object: 'erp_item',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`record.barcode != null && (previous == null || record.barcode != previous.barcode)`,
  refusals: refusals('BARCODE_TAKEN'),
  handler: itemBarcodeSaved,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});

/**
 * An item that nothing refers to can be deleted. Its reorder levels, its supplier items and what the plan says of it go with it, and so do balance rows at zero that a receipt left
 * behind which was refused: nobody could delete those. Whatever else refers to the item, the platform refuses after this, and then
 * nothing is gone. What goes this way is not in the recycle bin: an item that is restored has its other units, but no levels and no supplier items.
 */
export const DeleteUnusedItem = defineHook({
  name: 'erp_unused_item',
  label: 'An unused item goes with its reorder levels, its supplier items and its part of the plan',
  object: 'erp_item',
  events: ['beforeDelete'],
  runAs: 'system', // who keeps the items may delete neither a reorder level nor a supplier item
  handler: unusedItemDeleted,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
