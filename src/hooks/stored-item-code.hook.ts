import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { itemCodeChanged, itemCodeStored } from '../logic/items/stored-codes.js';
import { refusals } from '../posting/refusals.js';

/**
 * Prices, supplier items and bills of materials store the code of their item, as balances and reorder levels do, because their lists are sorted by it. Each
 * takes it on every save. When the code of an item changes, its prices are written, then its supplier items, then its bills, in one transaction with the
 * item and after the item's own row. How many rows an item may have is counted before (item.hook.ts). What is saved by somebody else in that instant may
 * keep the old code until it is saved again. No action writes prices and supplier items, so they have no place in the *Order of writes*. Activate and New
 * Version write bills, and take the item first.
 *
 * A bill takes its code in the hook that keeps it a draft (bill-of-materials.hook.ts), and Activate writes the one it reads.
 *
 * A unit that somebody enters and the item does not have is refused, as on a line: no order would ever find a price for it.
 *
 * What changes the code itself passes the first hook by. A person cannot: the field is read-only, and the platform takes it out of what a
 * person writes before it evaluates the condition.
 */
const storesItemCode = (name: string, object: string) =>
  defineHook({
    name,
    label: "The item's code is the one the item has, and the unit is one of its units",
    object,
    events: ['beforeInsert', 'beforeUpdate'],
    condition: P`previous == null || record.item_code == previous.item_code`,
    refusals: refusals('UNIT_NOT_OF_ITEM'),
    handler: itemCodeStored,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  });
export const KeepItemCodeOfPrice = storesItemCode('erp_sales_price_item_code', 'erp_sales_price');
export const KeepItemCodeOfSupplierItem = storesItemCode('erp_supplier_item_item_code', 'erp_supplier_item');

export const ChangeStoredItemCodes = defineHook({
  name: 'erp_item_code_changed',
  label: 'Prices, supplier items and bills of materials take the new code of their item',
  object: 'erp_item',
  events: ['afterUpdate'],
  condition: P`record.code != previous.code`,
  runAs: 'system', // who keeps the items need not keep the prices
  handler: itemCodeChanged,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
