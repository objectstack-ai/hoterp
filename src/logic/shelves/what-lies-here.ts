import type { ActionContext } from '@objectstack/spec/ui';
import { refuseUnseen } from '../pressed.js';
import { allOf, byId, compare, inChunks } from '../records.js';

/** As many rows as one window shows. */
const MOST = 500;

/** The button *What Lies Here* of a shelf. Whoever may see shelves may see what is on hand, so it asks for no more. */
export const whatLiesHere = async (_input: unknown, ctx: ActionContext<'erp_shelf', unknown>) => {
  refuseUnseen(ctx);
  const shelf = await ctx.api.object('erp_shelf').findOne({ where: { id: ctx.recordId! } });
  if (!shelf) throw { code: 'DOCUMENT_NOT_FOUND' };
  const shelves = (await allOf(ctx, 'erp_shelf', { warehouse: shelf.warehouse, place: { $startsWith: shelf.place! } }, ['code', 'place'])).sort((a, b) => compare(a.place!, b.place!));
  const Balance = ctx.api.object('erp_stock_balance');
  const lying = (ids: string[]) => ({ shelf: { $in: ids }, on_hand: { $gt: 0 } });
  const here: Record<string, string | number>[] = [];
  let more = 0;
  // In walking order, a hundred shelves after the other, so that a room with all the goods of a warehouse is not read whole. What the window cannot show is only counted.
  for (const some of inChunks(shelves, 100)) {
    const ids = some.map(({ id }) => id);
    if (here.length >= MOST) {
      more += await Balance.count({ where: lying(ids) });
      continue;
    }
    const rows = await allOf(ctx, 'erp_stock_balance', lying(ids), ['shelf', 'item', 'batch', 'on_hand', 'waiting', 'held', 'unit']);
    const items = await byId(ctx, 'erp_item', rows.map((row) => row.item), ['code', 'name']);
    const batches = await byId(ctx, 'erp_batch', rows.map((row) => row.batch), ['batch_number']);
    const at = new Map(some.map(({ id }, i) => [id, i]));
    const sorted = rows.map((row) => ({ row, at: at.get(row.shelf!)!, item: items.get(row.item!)!, number: (row.batch && batches.get(row.batch)?.batch_number) || '' }))
      .sort((a, b) => a.at - b.at || compare(a.item.code, b.item.code) || compare(a.number, b.number));
    for (const { row, at: i, item, number } of sorted) {
      if (here.length === MOST) more++;
      else here.push({ shelf: some[i].code!, code: item.code, name: item.name, batch: number, on_hand: Number(row.on_hand), unit: row.unit!, waiting: Number(row.waiting || 0), held: Number(row.held || 0) });
    }
  }
  return { here, ...(more ? { more: String(more) } : {}) };
};
