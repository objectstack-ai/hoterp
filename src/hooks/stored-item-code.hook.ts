import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { WRITE_EACH } from '../posting/write-each.js';

/**
 * Prices and supplier items store the code of their item, as balances and reorder levels do, because their lists are sorted by it. Each takes it
 * on every save. When the code of an item changes, its prices are written, then its supplier items, in one transaction with the item and after the
 * item's own row. How many rows an item may have is counted before (item.hook.ts). What is saved by somebody else in that instant may keep the old code until it is saved again. No action
 * writes these two, so they have no place in the *Order of writes*.
 *
 * What changes the code itself passes the first hook by. A person cannot: the field is read-only, and the platform takes it out of what a
 * person writes before it evaluates the condition.
 */
const storesItemCode = (name: string, object: string) =>
  defineHook({
    name,
    label: "The item's code is the one the item has",
    object,
    events: ['beforeInsert', 'beforeUpdate'],
    condition: P`previous == null || record.item_code == previous.item_code`,
    body: {
      language: 'js',
      source: `
        const id = ctx.input.item ?? ctx.previous?.item;
        if (typeof id !== 'string') return; // the platform asks for an item, and the hook below writes the code itself
        const item = await ctx.api.object('erp_item').findOne({ where: { id }, fields: ['id', 'code'] });
        if (item) ctx.input.item_code = item.code; // the platform refuses an item that does not exist
      `,
      capabilities: ['api.read'],
      timeoutMs: 5_000,
    },
  });
export const KeepItemCodeOfPrice = storesItemCode('erp_sales_price_item_code', 'erp_sales_price');
export const KeepItemCodeOfSupplierItem = storesItemCode('erp_supplier_item_item_code', 'erp_supplier_item');

export const ChangeStoredItemCodes = defineHook({
  name: 'erp_item_code_changed',
  label: 'Prices and supplier items take the new code of their item',
  object: 'erp_item',
  events: ['afterUpdate'],
  condition: P`record.code != previous.code`,
  runAs: 'system', // who keeps the items need not keep the prices
  body: {
    language: 'js',
    source: `${WRITE_EACH}
      const item = ctx.previous.id;
      const { code: item_code } = await ctx.api.object('erp_item').findOne({ where: { id: item }, fields: ['id', 'code'] });
      for (const object of ['erp_sales_price', 'erp_supplier_item']) await writeEach(ctx.api.object(object), item, { item_code });
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
  },
});
