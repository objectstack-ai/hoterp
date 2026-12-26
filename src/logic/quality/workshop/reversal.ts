import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../context.js';

/**
 * What the reversal of a report does with everything that came of its good pieces: rule 211 of docs/stages/06-quality/design.md, *Reversing the report*. `reverseReport`
 * (src/logic/production/report-buttons.ts) calls it.
 *
 * Takes the inspections that name this report, then its holds, each sorted by id, and cancels what is not done of them. It is called when the report and its order are held, and
 * before the balances. Answers, as whole numbers, what of the report's good pieces waited, what was held, and what a decision had scrapped: *Reverse* takes these off the numbers
 * of the operation.
 *
 * ⛔ Empty: **the card of the reversal** writes it. Until then the report of pieces that are inspected is not reversed, so that nothing is left behind. What brought pieces
 * into stock needs nothing here: those rows name the report, so *Reverse* finds them with its own.
 */
export const endPiecesOf = async (ctx: Ctx, { id }: AppRecord<'erp_production_report'>): Promise<{ to_inspect: number; held: number; scrapped: number }> => {
  if (await ctx.api.object('erp_inspection').count({ where: { source_record: id } })) throw { code: 'NOT_BUILT_YET' };
  return { to_inspect: 0, held: 0, scrapped: 0 };
};
