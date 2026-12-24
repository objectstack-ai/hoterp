import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';
import { keptOnBills, keptOnWorkOrders } from '../production/items-in-making.js';

/**
 * Rule 4: once an item has a ledger row, its base unit, decimals and batch tracking stay.
 *
 * A ledger row is never deleted, so one that is there refuses at once. Without one the balance rows of the item are written, in the
 * order of their ids like posting does, and then the ledger is looked at again. So this waits for a posting under way and sees its
 * ledger rows, and a posting that waits for this looks at the item again. Two changes of one item wait for each other the same way.
 * The balance rows get the new base unit, because they show it.
 *
 * ⛔ What an activated bill of materials or a work order adds (stage 4) is in src/production/items-in-making.ts.
 */
export const KeepItemThatMoved = defineHook({
  name: 'erp_item_that_moved',
  label: 'An item that has moved keeps its base unit, decimals and batches',
  object: 'erp_item',
  events: ['beforeUpdate'],
  condition: P`record.base_unit != previous.base_unit || record.decimals != previous.decimals || record.batch_tracked != previous.batch_tracked`,
  runAs: 'system', // nobody writes a balance, and who keeps the items does not see the ledger
  refusals: refusals('ITEM_HAS_MOVED', 'BASE_UNIT_IS_OTHER_UNIT', 'ITEM_HAS_BATCHES', 'ITEM_IS_MADE'),
  body: {
    language: 'js',
    source: `
      const item = ctx.previous.id;
      const { code, base_unit } = { ...ctx.previous, ...ctx.input };
      if (await ctx.api.object('erp_item_unit').findOne({ where: { item, unit: base_unit } }))
        throw { code: 'BASE_UNIT_IS_OTHER_UNIT', params: { item: code } };
      const refuseIfMoved = async () => {
        if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) throw { code: 'ITEM_HAS_MOVED', params: { item: code } };
      };
      await refuseIfMoved();
      const batch_tracked = ctx.input.batch_tracked ?? ctx.previous.batch_tracked;
      if (ctx.previous.batch_tracked && !batch_tracked && (await ctx.api.object('erp_batch').findOne({ where: { item }, fields: ['id'] })))
        throw { code: 'ITEM_HAS_BATCHES', params: { item: code } };
      const Balance = ctx.api.object('erp_stock_balance');
      for (let last = ''; ; ) {
        const [balance] = await Balance.find({ where: { item, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id'], limit: 1 });
        if (!balance) break;
        await Balance.update({ unit: base_unit }, { multi: true, where: { id: balance.id } });
        last = balance.id;
      }
      await refuseIfMoved();
      ${keptOnBills}
      ${keptOnWorkOrders}
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});

/** A barcode has one answer, across items and their other units. It is saved as scanned, without spaces around it, and a blank one is none. */
export const KeepItemBarcode = defineHook({
  name: 'erp_item_barcode',
  label: 'The barcode of an item belongs to nothing else',
  object: 'erp_item',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`record.barcode != null && (previous == null || record.barcode != previous.barcode)`,
  refusals: refusals('BARCODE_TAKEN'),
  body: {
    language: 'js',
    source: `
      if (typeof ctx.input.barcode !== 'string') return; // the platform refuses it
      const barcode = ctx.input.barcode.trim() || null;
      ctx.input.barcode = barcode;
      if (!barcode || barcode === ctx.previous?.barcode) return;
      const Item = ctx.api.object('erp_item');
      let owner = await Item.findOne({ where: { barcode } });
      if (!owner) {
        const unit = await ctx.api.object('erp_item_unit').findOne({ where: { barcode } });
        owner = unit && (await Item.findOne({ where: { id: unit.item } }));
      }
      if (owner) throw { code: 'BARCODE_TAKEN', params: { barcode, item: owner.code } };
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});

/**
 * An item that nothing refers to can be deleted. Its reorder levels go with it, and so do balance rows at zero that a receipt left
 * behind which was refused: nobody could delete those. Whatever else refers to the item, the platform refuses after this, and then
 * nothing is gone.
 */
export const DeleteUnusedItem = defineHook({
  name: 'erp_unused_item',
  label: 'An unused item goes with its reorder levels',
  object: 'erp_item',
  events: ['beforeDelete'],
  runAs: 'system', // who keeps the items may not delete a reorder level
  body: {
    language: 'js',
    source: `
      const item = ctx.previous.id;
      await ctx.api.object('erp_reorder_level').delete({ multi: true, where: { item } });
      if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) return;
      await ctx.api.object('erp_stock_balance').delete({ multi: true, where: { item, on_hand: 0 } });
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
