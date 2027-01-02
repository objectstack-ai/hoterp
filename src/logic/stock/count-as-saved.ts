import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, isByPerson, type Ctx, type Saves } from '../context.js';
import { itemStillThere } from '../items/item-gone.js';
import { checkCounted, checkShelves, NO_PLACE, notLowest } from '../shelves/shelves.js';
import { shelvesAreBack } from '../shelves/shelf-on-line.js';
import { deleteEach } from '../write-each.js';

/**
 * Rule 388 of docs/stages/07/design.md: the shelf of a count is one of its warehouse, with or without others in it. In another warehouse its lines have no shelves. The same item and batch from two
 * shelves would then be on it twice: one line of them stays. Nothing was counted on any of them yet.
 */
const shelfOfCount = async (ctx: HookContext<'erp_stock_count', Saves>) => {
  const before = ctx.previous;
  const moved = before && ctx.input.warehouse !== undefined && ctx.input.warehouse !== before.warehouse;
  if (moved && (ctx.input.shelf === undefined || ctx.input.shelf === before.shelf)) ctx.input.shelf = null;
  const { shelf: named, warehouse } = { ...before, ...ctx.input };
  if (named && (!before || named !== before.shelf)) {
    const shelf = await ctx.api.object('erp_shelf').findOne({ where: { id: named }, fields: ['id', 'code', 'warehouse'] });
    if (shelf && shelf.warehouse !== warehouse) throw { code: 'SHELF_NOT_POSSIBLE', reason: 'elsewhere', params: { shelf: shelf.code! } };
  }
  if (moved) await emptyCountedShelves(ctx, before.id);
};
const emptyCountedShelves = async (ctx: Ctx, stocktake: string) => {
  const Line = ctx.api.object('erp_stock_count_line');
  const lines = await Line.find({ where: { stocktake }, fields: ['id', 'item', 'batch', 'shelf'], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 });
  if (!lines.some(({ shelf }) => shelf)) return;
  const kept = new Set(lines.filter(({ shelf }) => !shelf).map(({ item, batch }) => item + '|' + batch));
  const again = lines.filter(({ item, batch, shelf }) => shelf && kept.size === kept.add(item + '|' + batch).size);
  if (again.length) await deleteEach(ctx, 'erp_stock_count_line', { stocktake, id: { $in: again.map(({ id }) => id) } });
  for (const { id } of lines.filter((line) => line.shelf && !again.includes(line))) await Line.update({ shelf: null, shelf_place: NO_PLACE }, { multi: true, where: { id } });
};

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
  if (ctx.event === 'beforeUpdate' && (ctx.input.warehouse !== undefined || ctx.input.shelf !== undefined || ctx.input.counted_at !== undefined)) {
    // Read now, after the write above: whoever was entering a quantity, changing these or working out the differences has finished.
    const { warehouse, shelf, counted_at, count_number } = (await Count.findOne({ where: { id: id! } }))!;
    const Line = ctx.api.object('erp_stock_count_line');
    const elsewhere = ctx.input.warehouse !== undefined && ctx.input.warehouse !== warehouse;
    const onAnother = ctx.input.shelf !== undefined && (ctx.input.shelf || null) !== (shelf || null);
    if ((elsewhere || onAnother) && (await Line.findOne({ where: { stocktake: id!, counted_quantity: { $ne: null } } })))
      throw { code: 'WAREHOUSE_STAYS', ...(elsewhere ? {} : { reason: 'shelf' }), params: { document: count_number! } };
    const moment = (value: string | null | undefined) => (value ? Date.parse(value) : null);
    if (ctx.input.counted_at !== undefined && moment(ctx.input.counted_at) !== moment(counted_at))
      await Line.update({ system_quantity: null }, { multi: true, where: { stocktake: id!, system_quantity: { $ne: null } } });
  }
  if (ctx.event !== 'beforeDelete') await shelfOfCount(ctx);
};

type Line = AppRecord<'erp_stock_count_line'>;

/** Rule 388 of docs/stages/07/design.md: the shelf of a line, which is one of those that are counted. A new line of a count for a lowest shelf is on that one. Once counted, a line stays where it is. */
const shelfOfLine = async (ctx: HookContext<'erp_stock_count_line', Saves>, line: Line, previous: Line | null | undefined) => {
  const changed = !previous || (line.shelf || null) !== (previous.shelf || null);
  if (!changed) return;
  const params = { line: String(line.line_number) };
  if (previous && previous.counted_quantity != null) throw { code: 'SHELF_ON_LINE', reason: 'counted', params };
  const count = await ctx.api.object('erp_stock_count').findOne({ where: { id: line.stocktake }, fields: ['id', 'warehouse', 'shelf'] });
  if (!count) return;
  if (!previous && !line.shelf && count.shelf && !(await notLowest(ctx, [count.shelf])).size) line.shelf = ctx.input.shelf = count.shelf;
  const shelf = line.shelf ? (await checkShelves(ctx, [{ line_number: line.line_number, shelf: line.shelf, warehouse: count.warehouse }])).get(line.shelf)! : null;
  if (count.shelf) checkCounted((await ctx.api.object('erp_shelf').findOne({ where: { id: count.shelf }, fields: ['id', 'code', 'place'] }))!, line.line_number!, shelf);
  ctx.input.shelf_place = shelf ? shelf.place! : NO_PLACE;
};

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
 * - An item and batch is on a count once for each shelf. The write to the count makes two people who add the same one wait for each other.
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
  await shelfOfLine(ctx, line, previous);
  const same = previous && (['item', 'batch', 'shelf'] as const).every((field) => (line[field] || null) === (previous![field] || null));
  if (previous) ctx.input.system_quantity = same && line.counted_quantity != null ? previous.system_quantity : null;
  if (same) return;
  const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
  if (item?.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { ...params, item: item.code } };
  if (!id) return;
  const others = await ctx.api.object('erp_stock_count_line').find({ where: { stocktake: line.stocktake, item: line.item, batch_key: (line.batch || '-') + (line.shelf ? '|' + line.shelf : '') }, limit: 2 });
  const other = others.find(({ id }) => id !== ctx.previous?.id);
  if (!other) return;
  const batch = line.batch && (await ctx.api.object('erp_batch').findOne({ where: { id: line.batch } }));
  const twice = { line: String(other.line_number), item: item!.code };
  throw { code: 'ITEM_ALREADY_COUNTED', ...(batch ? { reason: 'batch', params: { ...twice, batch: batch.batch_number } } : { params: twice }) };
};

/**
 * Rule 25a for a line that comes back from the recycle bin: refused as if it were entered now, and one that was counted also when its count has another warehouse by now (COUNTED_ELSEWHERE), or when nothing says where
 * it was counted: that warehouse is deleted, and the platform brings the line back without it, or the line was deleted before the app kept that. A line that comes back with its count finds no count yet, and that has the warehouse that it had.
 */
export const countLineRefused = async (ctx: HookContext<'erp_stock_count_line', 'beforeRestore'>) => {
  await itemStillThere(ctx, ctx.input.item, ctx.input.line_number);
  await countLineSaved(asEntered(ctx));
  const { stocktake, counted_quantity, counted_in, line_number, shelf } = ctx.input;
  const count = await ctx.api.object('erp_stock_count').findOne({ where: { id: stocktake! } });
  // A new line would get the shelf of its count. Nothing is changed on one that comes back.
  if (count?.shelf && !shelf) checkCounted((await ctx.api.object('erp_shelf').findOne({ where: { id: count.shelf }, fields: ['id', 'code', 'place'] }))!, line_number!, null);
  if (!count || counted_quantity == null || count.warehouse === counted_in) return;
  const codeOf = async (id: string) => (await ctx.api.object('erp_warehouse').findOne({ where: { id }, fields: ['id', 'code'] }))?.code;
  const was = counted_in && (await codeOf(counted_in));
  const params = { document: count.count_number!, line: String(line_number), warehouse: String(await codeOf(count.warehouse)), counted_in: was || '' };
  throw { code: 'COUNTED_ELSEWHERE', ...(was ? {} : { reason: 'unknown' }), params };
};
/** And after it: what the system held is worked out again, because *Counted At* and what was posted may have changed. Where it was counted is for the recycle bin alone: on the line it would keep that warehouse from being deleted. */
export const countLineRestored = async (ctx: HookContext<'erp_stock_count_line', 'afterRestore'>) => {
  const { id, system_quantity, counted_in } = ctx.result;
  if (system_quantity != null || counted_in != null) await ctx.api.object('erp_stock_count_line').update({ id, system_quantity: null, counted_in: null });
  await shelvesAreBack(ctx, 'erp_stock_count', 'stocktake', ({ warehouse }) => ({ warehouse, comesIn: false }));
};
