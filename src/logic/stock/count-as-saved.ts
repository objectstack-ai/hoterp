import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, isByPerson, type Saves } from '../context.js';
import { itemStillThere } from '../items/item-gone.js';

/**
 * Rules 8, 12 and 20: a count changed or deleted while someone posts it is either posted as changed or the change is refused,
 * *Counted At* is not later than now, the warehouse stays once something was counted in it, and what the system held is worked out again
 * for another *Counted At*.
 *
 * It writes to the count on condition that it is still a draft. That write waits for a posting under way, and because it is in one
 * transaction with the change, posting waits for the change. The write of an action passes: an action does this by itself.
 */
export const countSaved = async (ctx: HookContext<'erp_stock_count', Saves>) => {
  const Count = ctx.api.object('erp_stock_count');
  const id = ctx.previous?.id;
  if (id && isByPerson(ctx)) {
    const drafts = await Count.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
    if (drafts !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous!.count_number! } };
  }
  if (ctx.event !== 'beforeDelete' && ctx.input.counted_at && Date.parse(ctx.input.counted_at) > Date.now())
    throw { code: 'DATE_IN_FUTURE', reason: 'counted_at' };
  if (ctx.event === 'beforeUpdate' && (ctx.input.warehouse !== undefined || ctx.input.counted_at !== undefined)) {
    // Read now, after the write above: whoever was entering a quantity, changing these or working out the differences has finished.
    const { warehouse, counted_at, count_number } = (await Count.findOne({ where: { id: id! } }))!;
    const Line = ctx.api.object('erp_stock_count_line');
    if (ctx.input.warehouse !== undefined && ctx.input.warehouse !== warehouse && (await Line.findOne({ where: { stocktake: id!, counted_quantity: { $ne: null } } })))
      throw { code: 'WAREHOUSE_STAYS', params: { document: count_number! } };
    const moment = (value: string | null | undefined) => (value ? Date.parse(value) : null);
    if (ctx.input.counted_at !== undefined && moment(ctx.input.counted_at) !== moment(counted_at))
      await Line.update({ system_quantity: null }, { multi: true, where: { stocktake: id!, system_quantity: { $ne: null } } });
  }
};

type Line = AppRecord<'erp_stock_count_line'>;
/**
 * Rules 8, 19 and 20. A line's change writes to its count, on condition that the count is still a draft, in one transaction with the
 * line, so that a count and the ledger never differ when a line is changed while someone posts.
 *
 * - The line is numbered as a movement line is: a new line gets the number after the count's `last_line_number`.
 * - A line stays on its count. On another one its quantity would count for another warehouse or another time.
 * - The moment of counting is when the quantity is first saved. A corrected quantity keeps the moment, and so does a corrected item or
 *   batch; an emptied quantity loses it, and the next one takes a new moment.
 * - What the system held, once Work Out Differences has written it, belongs to that moment and that item and batch, and goes with them.
 *   It may have been written while this change waited for the count, after the platform read `previous`, so the line is read again.
 * - A barcode is looked up without the spaces around it, among the items and then their other units, sets the item, and is emptied. The
 *   line stays in the base unit. As on a movement line, a barcode of another item than the one that is entered with it is refused.
 * - A service is refused, because it is never in stock (rule 50).
 * - An item and batch is on a count once. The write to the count makes two people who add the same one wait for each other.
 */
export const countLineSaved = async (ctx: HookContext<'erp_stock_count_line', Saves>) => {
  const Count = ctx.api.object('erp_stock_count');
  let previous = ctx.previous;
  let line = { ...previous, ...ctx.input } as Line;
  const byPerson = isByPerson(ctx);
  const id = line.stocktake;
  if (ctx.previous && id !== ctx.previous.stocktake) throw { code: 'LINE_STAYS' };
  for (let tries = 1; id && (!ctx.previous || byPerson); tries++) {
    const count = await Count.findOne({ where: { id } });
    // The platform refuses a new line without a count or of one that does not exist, and not one that comes back while somebody deletes it.
    if (!count && (ctx as { restored?: boolean }).restored) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: 'deleted' };
    if (!count) break;
    const { status, last_line_number } = count;
    const document = count.count_number!;
    if (byPerson && status !== 'draft') throw { code: 'JUST_POSTED', params: { document } };
    const last = (last_line_number || 0) + (ctx.previous ? 0 : 1);
    if ((await Count.update({ last_line_number: last }, { multi: true, where: { id, status, last_line_number } })) === 1) {
      if (!ctx.previous) ctx.input.line_number = line.line_number = last;
      break;
    }
    // Someone else was faster: they posted the count or added a line.
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
  }
  if (ctx.event === 'beforeDelete') {
    // With its count it comes back to the warehouse that this has. By itself it may find another one there.
    if (ctx.previous!.counted_quantity != null && !ctx.referentialCascadeDelete) {
      const count = await Count.findOne({ where: { id: id! } });
      if (count) await ctx.api.object('erp_stock_count_line').update({ id: ctx.previous!.id, counted_in: count.warehouse });
    }
    return;
  }
  if (!id) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: 'count' };
  if (previous) {
    previous = (await ctx.api.object('erp_stock_count_line').findOne({ where: { id: previous.id } })) || previous;
    line = { ...previous, ...ctx.input } as Line;
  }

  if (line.counted_quantity == null) ctx.input.counted_on = null;
  else if (!line.counted_on) ctx.input.counted_on = new Date().toISOString();

  const params = { line: String(line.line_number) };
  const barcode = (line.scanned_barcode || '').trim();
  if (line.scanned_barcode) ctx.input.scanned_barcode = null;
  if (barcode) {
    const where = { barcode };
    const Item = ctx.api.object('erp_item');
    const item = await Item.findOne({ where });
    const unit = item ? null : await ctx.api.object('erp_item_unit').findOne({ where });
    if (!item && !unit) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode } };
    const found = item ? item.id : unit!.item;
    if (line.item && line.item !== previous?.item && line.item !== found) {
      const named = await Item.findOne({ where: { id: line.item } });
      if (!named) return; // the platform refuses a line of an item that does not exist
      const { code } = item || (await Item.findOne({ where: { id: found } }))!;
      throw { code: 'BARCODE_CONTRADICTS', reason: 'item', params: { ...params, barcode, item: code, named_item: named.code } };
    }
    line.item = ctx.input.item = found;
  }
  if (!line.item) throw { code: 'ITEM_MISSING', params };
  const same = previous && (['item', 'batch'] as const).every((field) => (line[field] || null) === (previous![field] || null));
  if (previous) ctx.input.system_quantity = same && line.counted_quantity != null ? previous.system_quantity : null;
  if (same) return;
  const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
  if (item?.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { ...params, item: item.code } };
  if (!id) return;
  const others = await ctx.api.object('erp_stock_count_line').find({ where: { stocktake: line.stocktake, item: line.item, batch_key: line.batch || '-' }, limit: 2 });
  const other = others.find(({ id }) => id !== ctx.previous?.id);
  if (!other) return;
  const batch = line.batch && (await ctx.api.object('erp_batch').findOne({ where: { id: line.batch } }));
  const twice = { line: String(other.line_number), item: item!.code };
  throw { code: 'ITEM_ALREADY_COUNTED', ...(batch ? { reason: 'batch', params: { ...twice, batch: batch.batch_number } } : { params: twice }) };
};

/**
 * Rule 25a for a line that comes back from the recycle bin: refused as if it were entered now, and one that was counted also when its count has another warehouse by now (COUNTED_ELSEWHERE), or when that warehouse is deleted, or nothing
 * says where it was counted, because the line was deleted before the app kept that. A line that comes back with its count finds no count yet, and that has the warehouse that it had.
 */
export const countLineRefused = async (ctx: HookContext<'erp_stock_count_line', 'beforeRestore'>) => {
  await itemStillThere(ctx, ctx.input.item, ctx.input.line_number);
  await countLineSaved(asEntered(ctx));
  const { stocktake, counted_quantity, counted_in, line_number } = ctx.input;
  const count = counted_quantity == null ? null : await ctx.api.object('erp_stock_count').findOne({ where: { id: stocktake! } });
  if (!count || count.warehouse === counted_in) return;
  const codeOf = async (id: string) => (await ctx.api.object('erp_warehouse').findOne({ where: { id }, fields: ['id', 'code'] }))?.code;
  const was = counted_in && (await codeOf(counted_in));
  const params = { document: count.count_number!, line: String(line_number), warehouse: String(await codeOf(count.warehouse)), counted_in: was || '' };
  throw { code: 'COUNTED_ELSEWHERE', ...(was ? {} : { reason: counted_in ? 'deleted' : 'unknown' }), params };
};
/** And after it: what the system held is worked out again, because *Counted At* and what was posted may have changed. Where it was counted is for the recycle bin alone: on the line it would keep that warehouse from being deleted. */
export const countLineRestored = async (ctx: HookContext<'erp_stock_count_line', 'afterRestore'>) => {
  await ctx.api.object('erp_stock_count_line').update({ id: ctx.result.id, system_quantity: null, counted_in: null });
};
