import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { RESULTS_OF_RUN } from '../objects/planning-fields.js';
import { DELETE_EACH } from '../posting/delete-each.js';
import { refusals } from '../posting/refusals.js';
import { WRITE_EACH } from '../posting/write-each.js';
import { keptOnBills, keptOnWorkOrders } from '../production/items-in-making.js';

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
 * How the rows are written: src/posting/write-each.ts.
 *
 * With 1,000 rows it takes 5 seconds on PostgreSQL. More are refused, until the platform writes many rows in one call:
 * objectstack-ai/objectstack#44290.
 *
 * ⛔ What an activated bill of materials or a work order adds (stage 4) is in src/production/items-in-making.ts.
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
  body: {
    language: 'js',
    source: `${WRITE_EACH}
      const { previous } = ctx;
      const item = previous.id;
      const next = { ...previous, ...ctx.input };
      const { code, base_unit, decimals, batch_tracked } = next;
      const isService = ({ kind }) => kind === 'service'; // without a kind it is from before there were services, and is stock
      const otherKind = isService(next) !== isService(previous);
      const recoded = typeof code === 'string' && code !== '' && code !== previous.code; // the platform refuses an empty one
      const otherUnit = base_unit !== previous.base_unit || Number(decimals) !== Number(previous.decimals);
      const keptOtherwise = otherKind || otherUnit || Boolean(batch_tracked) !== Boolean(previous.batch_tracked);
      const Balance = ctx.api.object('erp_stock_balance');
      const Level = ctx.api.object('erp_reorder_level');
      if (recoded) {
        let rows = 0;
        for (const object of ['erp_stock_balance', 'erp_reorder_level', 'erp_sales_price', 'erp_supplier_item', 'erp_bill_of_materials']) rows += await ctx.api.object(object).count({ where: { item } });
        if (rows > 1000) throw { code: 'ITEM_CODE_ON_TOO_MANY_ROWS', params: { item: previous.code } };
      }
      if (keptOtherwise && (await ctx.api.object('erp_item_unit').findOne({ where: { item, unit: base_unit } })))
        throw { code: 'BASE_UNIT_IS_OTHER_UNIT', params: { item: code } };
      const params = { item: code };
      const refuseIfMoved = async () => {
        if (!keptOtherwise) return;
        if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) throw { code: otherKind ? 'KIND_STAYS' : 'ITEM_HAS_MOVED', params };
        if (!otherKind && !otherUnit) return;
        for (const line of ['erp_sales_order_line', 'erp_purchase_order_line', 'erp_purchase_request_line'])
          if (await ctx.api.object(line).findOne({ where: { item }, fields: ['id'] })) throw { code: otherKind ? 'KIND_STAYS' : 'ITEM_IS_ORDERED', params };
      };
      await refuseIfMoved();
      if (previous.batch_tracked && !batch_tracked && (await ctx.api.object('erp_batch').findOne({ where: { item }, fields: ['id'] })))
        throw { code: 'ITEM_HAS_BATCHES', params };
      if (otherKind && isService(next) && (await Level.findOne({ where: { item }, fields: ['id'] }))) throw { code: 'KIND_STAYS', reason: 'levels', params };
      if (recoded) await writeEach(Level, item, { item_code: code });
      if (recoded || keptOtherwise) await writeEach(Balance, item, { item_code: code, unit: base_unit });
      await refuseIfMoved();
      ${keptOnBills}
      ${keptOnWorkOrders}
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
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
  body: {
    language: 'js',
    source: `${DELETE_EACH}
      const item = ctx.previous.id;
      await deleteEach(ctx.api.object('erp_reorder_level'), { item });
      await deleteEach(ctx.api.object('erp_supplier_item'), { item });
      for (const result of ${JSON.stringify(RESULTS_OF_RUN)}) await ctx.api.object(result).delete({ multi: true, where: { item } });
      if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) return;
      await deleteEach(ctx.api.object('erp_stock_balance'), { item, on_hand: 0 });
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 30_000,
  },
});
