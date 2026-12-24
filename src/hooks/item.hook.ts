import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 4: once an item has a ledger row, its base unit, decimals and batch tracking stay. Rule 50: so does whether it is a service, and once a line of an
 * order names the item, its kind, base unit and decimals stay too. The ledger is looked at first. A line of an order that is saved in the same instant
 * stores the base unit it found, and Confirm refuses it when the item has another one.
 *
 * A ledger row is never deleted, so one that is there refuses at once. Without one the balance rows of the item are written, in the
 * order of their ids like posting does, and then the ledger is looked at again. So this waits for a posting under way and sees its
 * ledger rows, and a posting that waits for this looks at the item again. Two changes of one item wait for each other the same way.
 * The balance rows get the new base unit, because they show it. What has reorder levels becomes no service: a
 * minimum that somebody entered does not disappear beside another change.
 */
export const KeepItemThatMoved = defineHook({
  name: 'erp_item_that_moved',
  label: 'An item that has moved or was ordered keeps its kind, base unit and decimals',
  object: 'erp_item',
  events: ['beforeUpdate'],
  condition: P`record.base_unit != previous.base_unit || record.decimals != previous.decimals || record.batch_tracked != previous.batch_tracked || record.kind != previous.kind`,
  runAs: 'system', // nobody writes a balance, and who keeps the items does not see the ledger
  refusals: refusals('ITEM_HAS_MOVED', 'BASE_UNIT_IS_OTHER_UNIT', 'KIND_STAYS', 'ITEM_IS_ORDERED', 'ITEM_HAS_BATCHES'),
  body: {
    language: 'js',
    source: `
      const item = ctx.previous.id;
      const next = { ...ctx.previous, ...ctx.input };
      const { code, base_unit } = next;
      const isService = ({ kind }) => kind === 'service'; // without a kind it is from before there were services, and is stock
      const otherKind = isService(next) !== isService(ctx.previous);
      const otherUnit = base_unit !== ctx.previous.base_unit || Number(next.decimals) !== Number(ctx.previous.decimals);
      if (!otherKind && !otherUnit && Boolean(next.batch_tracked) === Boolean(ctx.previous.batch_tracked)) return;
      if (await ctx.api.object('erp_item_unit').findOne({ where: { item, unit: base_unit } }))
        throw { code: 'BASE_UNIT_IS_OTHER_UNIT', params: { item: code } };
      const params = { item: code };
      const refuseIfMoved = async () => {
        if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) throw { code: otherKind ? 'KIND_STAYS' : 'ITEM_HAS_MOVED', params };
        if (!otherKind && !otherUnit) return;
        for (const line of ['erp_sales_order_line', 'erp_purchase_order_line'])
          if (await ctx.api.object(line).findOne({ where: { item }, fields: ['id'] })) throw { code: otherKind ? 'KIND_STAYS' : 'ITEM_IS_ORDERED', params };
      };
      await refuseIfMoved();
      if (ctx.previous.batch_tracked && !next.batch_tracked && (await ctx.api.object('erp_batch').findOne({ where: { item }, fields: ['id'] })))
        throw { code: 'ITEM_HAS_BATCHES', params };
      if (otherKind && isService(next) && (await ctx.api.object('erp_reorder_level').findOne({ where: { item }, fields: ['id'] })))
        throw { code: 'KIND_STAYS', reason: 'levels', params };
      const Balance = ctx.api.object('erp_stock_balance');
      for (let last = ''; ; ) {
        const [balance] = await Balance.find({ where: { item, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id'], limit: 1 });
        if (!balance) break;
        await Balance.update({ unit: base_unit }, { multi: true, where: { id: balance.id } });
        last = balance.id;
      }
      await refuseIfMoved();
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
