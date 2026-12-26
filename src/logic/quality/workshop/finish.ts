import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../context.js';
import { takeWorkOrderAndMadeFor, untilHeld } from '../../production/made-for.js';
import { whole } from '../../quantities.js';
import { picturesAsked } from '../asked.js';
import { conclude, heldAnswer, refuseClosed, takeUnfinished, type Finished, type Rejected } from '../inspections.js';
import { movePieces, roomForPieces, type HeldOrder } from './moving-pieces.js';

type Inspection = AppRecord<'erp_inspection'>;

/**
 * *Finish* and *Accept* of an inspection of pieces at an operation: rules 207, 210 and 211 of docs/stages/06-quality/design.md. `finish` of finishing.ts hands every
 * inspection that names an operation to it, with what it was given itself.
 *
 * In the order of writes: the report; the work order, which must be released, with the order the pieces are made for; the inspection; the balance of the product, when the accepted
 * pieces of the last operation come in; then the operation, the hold and the reservation. Start, Split and *Choose Another Plan* post nothing, so they need nothing for pieces.
 */
export const finishPieces = async <Instead>(ctx: Ctx, seen: Inspection, found: Rejected, only?: (inspection: Inspection) => Promise<Instead | undefined>): Promise<Instead | Finished> => {
  // One that is done says so, whatever has become of its order.
  refuseClosed(seen);
  const pictures = await picturesAsked(ctx, found.pictures);
  await roomForPieces(ctx, seen, whole(seen.quantity) - whole(Number(found.rejected) || 0));
  return untilHeld(ctx, async (again) => {
    let held!: HeldOrder;
    const inspection = await takeUnfinished(ctx, seen, async () => { held = await takeWorkOrderAndMadeFor(ctx, seen.work_order!, again); });
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const { good, bad, holdBad } = await conclude(ctx, inspection, found, pictures);
    let hold: Awaited<ReturnType<typeof holdBad>>;
    const ledger_row = await movePieces(ctx, held, inspection, {
      change: { to_inspect_quantity: 0 - whole(inspection.quantity), held_quantity: bad }, passed: good, write: async () => { hold = await holdBad(); },
    });
    if (ledger_row) await ctx.api.object('erp_inspection').update({ id: inspection.id, ledger_row });
    return heldAnswer(hold);
  });
};
