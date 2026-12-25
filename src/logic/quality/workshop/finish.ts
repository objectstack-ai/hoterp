import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../context.js';
import type { Rejected } from '../inspections.js';

/**
 * *Finish* and *Accept* of an inspection of pieces at an operation: rules 207, 210 and 211 of docs/stages/06-quality/design.md. `finish` of inspections.ts hands every
 * inspection that names an operation to it, with what it was given itself.
 *
 * ⛔ Empty: **the card of Finish** writes it. In the order of writes: the report, by `takeSource`; the work order, which must be released, with the order the pieces are made for;
 * the inspection; the balance of the product, when the accepted pieces of the last operation come in; then the operation, the hold and the reservation. Start, Split and *Choose
 * Another Plan* post nothing, so they need nothing for pieces.
 */
export const finishPieces = async (_ctx: Ctx, _seen: AppRecord<'erp_inspection'>, _found: Rejected, _only?: (inspection: AppRecord<'erp_inspection'>) => Promise<unknown>): Promise<any> => {
  throw { code: 'NOT_BUILT_YET' };
};
