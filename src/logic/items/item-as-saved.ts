import type { HookContext } from '@objectstack/spec/data';
import { RESULTS_OF_RUN } from '../../objects/results-of-run.js';
import { asEntered, rowsOf, type Ctx } from '../context.js';
import { taxRateGiven } from '../money/tax-rates.js';
import { isOnBills, isOnWorkOrders } from '../production/items-in-making.js';
import { plansOfItemSaved } from '../quality/plans.js';
import { deleteEach, writeEach } from '../write-each.js';

/**
 * Rule 4: once an item has a ledger row, its base unit, decimals and batch tracking stay. Rule 50: so does whether it is a service, and once a line of an
 * order, a blanket order or a request names the item, its kind, base unit and decimals stay too. The ledger is looked at first. A line of an order that is saved in the same instant
 * stores the base unit it found, and Confirm refuses it when the item has another one. What has reorder levels becomes no service: a minimum that
 * somebody entered does not disappear beside another change.
 *
 * Its code may change at any time, and then the rows that hold a copy of it to be sorted by get the new one: the reorder levels, and the balances
 * with their base unit. The prices and the supplier items follow after the item's own row (stored-codes.ts).
 *
 * A ledger row is never deleted, so one that is there refuses at once. Without one the balance rows of the item are written, in the
 * order of their ids like posting does, and then the ledger is looked at again. So this waits for a posting under way and sees its
 * ledger rows, and a posting that waits for this looks at the item again. Two changes of one item wait for each other the same way.
 * How the rows are written: write-each.ts.
 *
 * With 1,000 rows it takes 5 seconds on PostgreSQL. More are refused, until the platform writes many rows in one call:
 * objectstack-ai/objectstack#44290.
 */
export const itemChanged = async (ctx: HookContext<'erp_item', 'beforeUpdate'>) => {
  const previous = ctx.previous!;
  const item = previous.id;
  const next = { ...previous, ...ctx.input };
  const { code, base_unit, decimals, batch_tracked } = next;
  const isService = ({ kind }: { kind?: string | null }) => kind === 'service'; // without a kind it is from before there were services, and is stock
  const otherKind = isService(next) !== isService(previous);
  const recoded = typeof code === 'string' && code !== '' && code !== previous.code; // the platform refuses an empty one
  const otherUnit = base_unit !== previous.base_unit || Number(decimals) !== Number(previous.decimals);
  const keptOtherwise = otherKind || otherUnit || Boolean(batch_tracked) !== Boolean(previous.batch_tracked);
  if (recoded) {
    let rows = 0;
    for (const object of ['erp_stock_balance', 'erp_reorder_level', 'erp_sales_price', 'erp_supplier_item', 'erp_bill_of_materials'] as const) rows += await rowsOf(ctx, object).count({ where: { item } });
    if (rows > 1000) throw { code: 'ITEM_CODE_ON_TOO_MANY_ROWS', params: { item: previous.code } };
  }
  if (keptOtherwise && (await ctx.api.object('erp_item_unit').findOne({ where: { item, unit: base_unit } })))
    throw { code: 'BASE_UNIT_IS_OTHER_UNIT', params: { item: code } };
  const params = { item: code };
  const refuseIfMoved = async () => {
    if (!keptOtherwise) return;
    if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) throw { code: otherKind ? 'KIND_STAYS' : 'ITEM_HAS_MOVED', params };
    if (!otherKind && !otherUnit) return;
    for (const line of ['erp_sales_order_line', 'erp_purchase_order_line', 'erp_purchase_request_line', 'erp_blanket_sales_order_line', 'erp_blanket_purchase_order_line'] as const)
      if (await rowsOf(ctx, line).findOne({ where: { item }, fields: ['id'] })) throw { code: otherKind ? 'KIND_STAYS' : 'ITEM_IS_ORDERED', params };
  };
  await refuseIfMoved();
  if (previous.batch_tracked && !batch_tracked && (await ctx.api.object('erp_batch').findOne({ where: { item }, fields: ['id'] })))
    throw { code: 'ITEM_HAS_BATCHES', params };
  if (otherKind && isService(next) && (await ctx.api.object('erp_reorder_level').findOne({ where: { item }, fields: ['id'] }))) throw { code: 'KIND_STAYS', reason: 'levels', params };
  if (recoded) await writeEach(ctx, 'erp_reorder_level', item, { item_code: code });
  if (recoded || keptOtherwise) await writeEach(ctx, 'erp_stock_balance', item, { item_code: code, unit: base_unit });
  await refuseIfMoved();
  if (keptOtherwise && ((await isOnBills(ctx, item)) || (await isOnWorkOrders(ctx, item)))) throw { code: 'ITEM_IS_MADE', ...(otherKind ? { reason: 'kind' } : {}), params };
};

/** Whose barcode it is: that of an item, or of one of its other units. */
const ownerOf = async (ctx: Ctx, barcode: string) => {
  const Item = ctx.api.object('erp_item');
  const owner = await Item.findOne({ where: { barcode } });
  if (owner) return owner;
  const unit = await ctx.api.object('erp_item_unit').findOne({ where: { barcode } });
  return unit && Item.findOne({ where: { id: unit.item } });
};

/** A barcode has one answer, across items and their other units. It is saved as scanned, without spaces around it, and a blank one is none. */
export const itemBarcodeSaved = async (ctx: HookContext<'erp_item', 'beforeInsert' | 'beforeUpdate'>) => {
  if (typeof ctx.input.barcode !== 'string') return; // the platform refuses it
  const barcode = ctx.input.barcode.trim() || null;
  ctx.input.barcode = barcode;
  if (!barcode || barcode === ctx.previous?.barcode) return;
  const owner = await ownerOf(ctx, barcode);
  if (owner) throw { code: 'BARCODE_TAKEN', params: { barcode, item: owner.code } };
};

/** A barcode has one answer, across items and their other units. And an item's other unit is not its base unit. */
export const itemUnitSaved = async (ctx: HookContext<'erp_item_unit', 'beforeInsert' | 'beforeUpdate'>) => {
  if (typeof ctx.input.barcode === 'string') ctx.input.barcode = ctx.input.barcode.trim() || null;
  const { item: id, unit, barcode } = { ...ctx.previous, ...ctx.input };
  if (!ctx.previous && typeof id === 'string') { // without an item the platform asks for one
    const item = await ctx.api.object('erp_item').findOne({ where: { id } });
    if (item && item.base_unit === unit) throw { code: 'UNIT_IS_BASE_UNIT', params: { item: item.code } };
  }
  if (typeof barcode !== 'string' || barcode === ctx.previous?.barcode) return;
  const owner = await ownerOf(ctx, barcode);
  if (owner) throw { code: 'BARCODE_TAKEN', params: { barcode, item: owner.code } };
};

/**
 * An item that nothing refers to can be deleted. Its reorder levels, its supplier items and what the plan says of it go with it, and so do balance rows at zero that a receipt left
 * behind which was refused: nobody could delete those. Whatever else refers to the item, the platform refuses after this, and then
 * nothing is gone. What goes this way is not in the recycle bin: an item that is restored has its other units, but no levels and no supplier items.
 */
export const unusedItemDeleted = async (ctx: HookContext<'erp_item', 'beforeDelete'>) => {
  const item = ctx.previous!.id;
  await deleteEach(ctx, 'erp_reorder_level', { item });
  await deleteEach(ctx, 'erp_supplier_item', { item });
  for (const result of RESULTS_OF_RUN) await rowsOf(ctx, result).delete({ multi: true, where: { item } });
  if (await ctx.api.object('erp_stock_ledger').findOne({ where: { item }, fields: ['id'] })) return;
  await deleteEach(ctx, 'erp_stock_balance', { item, on_hand: 0 });
};

/** Rule 25a for an item that comes back from the recycle bin: its barcode, its inspection plans and its tax rate as if it were entered now. */
export const itemRestored = async (ctx: HookContext<'erp_item', 'beforeRestore'>) => {
  const entered = asEntered(ctx);
  await itemBarcodeSaved(entered);
  await plansOfItemSaved(entered);
  await taxRateGiven(entered);
};
export const itemUnitRestored = (ctx: HookContext<'erp_item_unit', 'beforeRestore'>) => itemUnitSaved(asEntered(ctx));
