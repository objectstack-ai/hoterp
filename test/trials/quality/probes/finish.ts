import { takeWorkOrderAndMadeFor, untilHeld } from '../../../../src/logic/production/made-for';
import { fromWhole, whole } from '../../../../src/logic/quantities';
import { makeHold } from '../../../../src/logic/quality/holding';
import { takeUnfinished } from '../../../../src/logic/quality/inspections';
import type * as empty from '../../../../src/logic/quality/workshop/finish';
import { movePieces, roomFor } from './pieces';

/** The half of rule 207 for pieces of an operation. */
export const finishPieces: typeof empty.finishPieces = async (ctx, seen, { rejected = 0, reason, what_is_wrong }, only) => {
  await roomFor(ctx, seen);
  return untilHeld(ctx, async (again) => {
    let now!: Awaited<ReturnType<typeof takeWorkOrderAndMadeFor>>;
    const inspection = await takeUnfinished(ctx, seen, async () => { now = await takeWorkOrderAndMadeFor(ctx, seen.work_order!, again); });
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const [all, bad] = [whole(inspection.quantity), whole(rejected || 0)];
    await ctx.api.object('erp_inspection').update({
      id: inspection.id, status: 'done', finished_at: new Date().toISOString(), accepted_quantity: fromWhole(all - bad), rejected_quantity: fromWhole(bad), not_ok_quantity: fromWhole(bad),
    });
    let hold: Awaited<ReturnType<typeof makeHold>> | undefined;
    await movePieces(ctx, now, inspection, {
      change: { to_inspect_quantity: 0 - all, held_quantity: bad }, into: all - bad,
      write: async () => { if (bad) hold = await makeHold(ctx, { goods: inspection, quantity: fromWhole(bad), reason, what_is_wrong, inspection: inspection.id }); },
    });
    return hold ? { outcome: 'held', hold: hold.hold_number, hold_id: hold.id } : {};
  });
};
