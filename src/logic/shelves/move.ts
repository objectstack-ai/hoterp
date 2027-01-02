import type { ActionContext } from '@objectstack/spec/ui';
import { dayOf } from '../days.js';
import { pressedBy } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { refuseDecided } from '../quality/held.js';
import { refuseClosed } from '../quality/inspections.js';
import { takeHold, takeInspection } from '../quality/locks.js';
import { createMissingBalances, postRows, type PostingRow } from '../stock/posting.js';
import { checkShelves } from './shelves.js';

type To = { shelf?: string | null };

/**
 * *Move* on an inspection or a hold: rule 389 of docs/stages/07/design.md. Two ledger rows *moved within* of today, that name the inspection or the hold, and *waiting* or *held* in the same write.
 *
 * ⛔ It takes the inspection or the hold, and not its source, and reads the shelf after that. Everything else that changes what waits or is held does the same (src/logic/quality/locks.ts).
 */
const move = async (ctx: ActionContext<'erp_inspection' | 'erp_hold', To>, object: 'erp_inspection' | 'erp_hold', to: string | null) => {
  pressedBy(ctx, 'erp_move_goods');
  const isHold = object === 'erp_hold';
  // What it is about never changes, only how much and where.
  const seen = await ctx.api.object('erp_' + (isHold ? 'hold' : 'inspection') as 'erp_hold').findOne({ where: { id: ctx.recordId! } });
  if (!seen) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (seen.kind === 'pieces' || !seen.warehouse) throw { code: 'SHELF_NOT_POSSIBLE', reason: 'pieces', params: { shelf: '' } };
  const today = dayOf(ctx, new Date());
  const { item, warehouse, batch, unit } = seen;
  const document_number = isHold ? seen.hold_number : (seen as unknown as { inspection_number: string }).inspection_number;
  const about = { item, warehouse, batch: batch || null, unit: unit!, date: today, reason: 'moved_within', source: { object, record: seen.id, line: seen.id, line_number: 1, document_number: document_number! } };
  const onto = { line_number: null, shelf: to, warehouse, comesIn: true };
  await checkShelves(ctx, [onto]);
  await createMissingBalances(ctx, [{ ...about, shelf: to, quantity: 1 }]);
  return ctx.api.transaction(async () => {
    let from: string | null;
    let quantity: number;
    if (isHold) {
      const hold = await takeHold(ctx, seen.id);
      if (!hold) throw { code: 'DOCUMENT_NOT_FOUND' };
      refuseDecided(hold);
      [from, quantity] = [hold.shelf || null, whole(hold.left_quantity)];
    } else {
      const inspection = await takeInspection(ctx, seen.id);
      if (!inspection) throw { code: 'DOCUMENT_NOT_FOUND' };
      refuseClosed(inspection);
      [from, quantity] = [inspection.shelf || null, whole(inspection.quantity)];
    }
    if (from === to) throw { code: 'SHELF_NOT_POSSIBLE', reason: 'same', params: { shelf: '' } };
    const shelves = await checkShelves(ctx, [onto]);
    const row = (shelf: string | null, sign: 1 | -1): PostingRow => ({ ...about, shelf, quantity: sign * fromWhole(quantity), [isHold ? 'held' : 'waiting']: sign * fromWhole(quantity) });
    await postRows(ctx, {
      today, date: today, rows: [row(from, -1), row(to, 1)],
      check: async () => { await ctx.api.object('erp_' + (isHold ? 'hold' : 'inspection') as 'erp_hold').update({ id: seen.id, shelf: to }); },
    });
    return to ? { shelf: shelves.get(to)!.code } : { outcome: 'off' };
  }, { require: true });
};

export const moveInspection = async (input: To, ctx: ActionContext<'erp_inspection', To>) => move(ctx, 'erp_inspection', input.shelf || null);
export const moveHold = async (input: To, ctx: ActionContext<'erp_hold', To>) => move(ctx, 'erp_hold', input.shelf || null);
