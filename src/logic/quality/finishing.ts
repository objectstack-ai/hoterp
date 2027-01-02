import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { fromWhole, whole } from '../quantities.js';
import { createMissingBalances, NOT_IN_LEDGER, postRows } from '../stock/posting.js';
import { picturesAsked } from './asked.js';
import { conclude, heldAnswer, takeUnfinished, type Finished, type Rejected } from './inspections.js';
import { promisedTo } from './usable-again.js';
import { finishPieces } from './workshop/finish.js';

type Inspection = AppRecord<'erp_inspection'>;

/** Rule 207 of docs/stages/06-quality/design.md, for Finish and for Accept. */

/**
 * Finishes one inspection in a transaction of its own and answers its number and that of the new hold, if something was rejected. `seen` is the inspection as it was
 * read before. `only` looks at it once it is taken, and what it answers, other than undefined, is the answer and nothing is changed.
 */
export const finish = async <Instead = never>(
  ctx: Ctx, seen: Inspection, found: Rejected = {}, only?: (inspection: Inspection) => Promise<Instead | undefined>,
): Promise<Instead | Finished> => {
  // Pieces at an operation are in no stock yet (rule 211).
  if (seen.operation) return finishPieces(ctx, seen, found, only);
  const given = await picturesAsked(ctx, found.pictures);
  // What was bought for a sales order or a work order is reserved for it as soon as it can be used.
  const promised = await promisedTo(ctx, seen);
  await createMissingBalances(ctx, [], promised.locks);
  return ctx.api.transaction(async () => {
    const inspection = await takeUnfinished(ctx, seen, promised.take);
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const { item, warehouse, batch, shelf, unit, quantity } = inspection;
    const { good, bad, holdBad } = await conclude(ctx, inspection, found, given);
    const today = dayOf(ctx, new Date());
    let hold: Awaited<ReturnType<typeof holdBad>>;
    // Nothing comes in or goes out, so no closed day refuses it (rule 13): the date of the document is null, and the ledger gets no row.
    await postRows(ctx, {
      today, date: null, locks: promised.locks,
      rows: [{ item, warehouse: warehouse!, batch, shelf, unit: unit!, date: today, quantity: 0, waiting: fromWhole(0 - whole(quantity)), held: fromWhole(bad), ...NOT_IN_LEDGER }],
      check: async () => {
        hold = await holdBad();
        if (good) await promised.reserve(fromWhole(good));
      },
    });
    return heldAnswer(hold);
  }, { require: true });
};
