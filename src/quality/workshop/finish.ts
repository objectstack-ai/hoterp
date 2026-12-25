/**
 * *Finish* and *Accept* of an inspection of pieces at an operation: rules 207, 210 and 211 of docs/stages/06-quality/design.md. The source text goes in front of `FINISHING`
 * (src/quality/inspections.ts), whose `finish` hands every inspection that names an operation to `finishPieces`, with what it was given itself. ⛔ Never copy it by hand.
 *
 * ⛔ Empty: **the card of Finish** writes it. In the order of writes: the report, by `takeSource`; the work order, which must be released, with the order the pieces are made for;
 * the inspection; the balance of the product, when the accepted pieces of the last operation come in; then the operation, the hold and the reservation. Start, Split and *Choose
 * Another Plan* post nothing, so they need nothing for pieces.
 */
export interface FinishPieces {
  finishPieces(
    seen: Record<string, unknown>,
    found: { rejected?: number; reason?: string; what_is_wrong?: string; pictures?: string[] },
    only?: (inspection: Record<string, any>) => Promise<unknown>,
  ): Promise<unknown>;
}

export const FINISH_PIECES = `
const finishPieces = async () => { throw { code: 'NOT_BUILT_YET' }; };
`;
