import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, compare, inChunks } from '../records.js';
import { NO_PLACE, usualShelves } from './shelves.js';

const MOST_LINES = 500; // of one document: rule 10

/**
 * The button *Put Away* on rows of what is on hand and not on a shelf: rule 386 of docs/stages/07/design.md. One draft transfer inside each warehouse, with what is usable of each row, to the usual shelf of its item. An
 * item without one has a line without *to shelf*, which Post refuses until somebody has filled it in. The drafts reserve nothing, as no draft does.
 */
export const putAway = async (input: Ticked, ctx: ActionContext<'erp_stock_balance', Ticked>) => {
  pressedBy({ ...ctx, record: ctx.record || {} } as never, 'erp_enter_stock');
  const ticked = [...new Set(tickedOf(input, ctx))];
  if (!ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
  return ctx.api.transaction(async () => {
    const balances = [...(await byId(ctx, 'erp_stock_balance', ticked)).values()] as AppRecord<'erp_stock_balance'>[];
    const items = await byId(ctx, 'erp_item', balances.map(({ item }) => item), ['code', 'base_unit']);
    const warehouses = await byId(ctx, 'erp_warehouse', balances.map(({ warehouse }) => warehouse), ['code', 'has_shelves']);
    const batches = await byId(ctx, 'erp_batch', balances.map(({ batch }) => batch), ['batch_number']);
    const usable = (row: AppRecord<'erp_stock_balance'>) => whole(row.on_hand) - whole(row.waiting || 0) - whole(row.held || 0);
    const nameOf = (row: AppRecord<'erp_stock_balance'>) => items.get(row.item!)!.code + (row.batch ? ' ' + batches.get(row.batch)!.batch_number : '');
    const free = balances.filter((row) => !row.shelf && warehouses.get(row.warehouse!)?.has_shelves && usable(row) > 0);
    if (!free.length) throw { code: 'NOTHING_TO_PUT_AWAY' };
    const usual = await usualShelves(ctx, free.map(({ item, warehouse }) => ({ item: item!, warehouse: warehouse! })));
    // By warehouse, and on a draft by item and batch, as the list of them.
    const of = new Map<string, typeof free>();
    for (const row of free.sort((a, b) => compare(nameOf(a), nameOf(b)))) of.set(row.warehouse!, [...(of.get(row.warehouse!) || []), row]);
    const made: { id: string; transfer: string; warehouse: string; lines: number; without: number }[] = [];
    for (const [warehouse, rows] of [...of].sort(([a], [b]) => compare(warehouses.get(a)!.code, warehouses.get(b)!.code)))
      for (const page of inChunks(rows, MOST_LINES)) {
        const draft = await ctx.api.object('erp_stock_movement').insert({ movement_type: 'transfer', from_warehouse: warehouse, to_warehouse: warehouse, last_line_number: page.length });
        const lines = page.map((row, i) => ({
          stock_movement: draft.id, line_number: i + 1, item: row.item!, batch: row.batch || null, shelf: null, shelf_place: NO_PLACE, to_shelf: usual.get(row.item + '|' + warehouse)?.shelf ?? null,
          quantity: fromWhole(usable(row)), unit: items.get(row.item!)!.base_unit, base_units_per_unit: 1, base_quantity: fromWhole(usable(row)),
        }));
        for (const some of inChunks(lines, 100)) await ctx.api.object('erp_stock_movement_line').insert(some);
        made.push({ id: draft.id, transfer: draft.movement_number!, warehouse: warehouses.get(warehouse)!.code, lines: lines.length, without: lines.filter(({ to_shelf }) => !to_shelf).length });
      }
    const left = balances.filter((row) => !free.includes(row)).map(nameOf).sort(compare);
    return { made, ...(left.length ? { left: left.join(', ') } : {}) };
  }, { require: true });
};
