import { MOVING_PIECES } from './moving-pieces.js';

/**
 * *Finish* and *Accept* of an inspection of pieces at an operation: rules 207, 210 and 211 of docs/stages/06-quality/design.md. The source text goes in front of `FINISHING`
 * (src/quality/inspections.ts), whose `finish` hands every inspection that names an operation to `finishPieces`, with what it was given itself. ⛔ Never copy it by hand.
 *
 * In the order of writes: the report; the work order, which must be released, with the order the pieces are made for; the inspection; the balance of the product, when the accepted
 * pieces of the last operation come in; then the operation, the hold and the reservation. Start, Split and *Choose Another Plan* post nothing, so they need nothing for pieces.
 */
export interface FinishPieces {
  finishPieces(
    seen: Record<string, unknown>,
    found: { rejected?: number; reason?: string; what_is_wrong?: string; pictures?: string[] },
    only?: (inspection: Record<string, any>) => Promise<unknown>,
  ): Promise<unknown>;
}

export const FINISH_PIECES = `${MOVING_PIECES}
const finishPieces = async (seen, found, only) => {
  // One that is done says so, whatever has become of its order.
  refuseClosed(seen);
  const pictures = await picturesAsked(found.pictures);
  await roomForPieces(seen, whole(seen.quantity) - whole(Number(found.rejected) || 0));
  return untilHeld(async (again) => {
    let held;
    const inspection = await takeUnfinished(seen, async () => { held = await takeWorkOrderAndMadeFor(seen.work_order, again); });
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const { good, bad, holdBad } = await conclude(inspection, found, pictures);
    let hold;
    const ledger_row = await movePieces(held, inspection, {
      change: { to_inspect_quantity: 0 - whole(inspection.quantity), held_quantity: bad }, passed: good, write: async () => { hold = await holdBad(); },
    });
    if (ledger_row) await Inspections.update({ id: inspection.id, ledger_row });
    return heldAnswer(hold);
  });
};
`;
