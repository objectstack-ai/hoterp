import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../../context.js';
import { whole } from '../../quantities.js';
import { inChunks } from '../../records.js';

/**
 * What the reversal of a report does with everything that came of its good pieces: rule 211 of docs/stages/06-quality/design.md, *Reversing the report*. `reverseReport`
 * (src/logic/production/report-buttons.ts) calls it.
 *
 * Every inspection and every hold of these pieces names the report, however many came one after the other. Cancels the inspections that are not done, and the holds. It is called when
 * the report and its order are held, and before the balances. Answers, as whole numbers, what of the report's good pieces waited, what was held, and what a decision had scrapped:
 * *Reverse* takes these off the numbers of the operation.
 *
 * One write takes all inspections and one all holds, as `endAllOf` (src/logic/quality/held.ts) does for goods, and for its reason: who splits, finishes, decides or takes back takes
 * the report first. What brought pieces into stock needs nothing here: those rows name the report, so *Reverse* finds them with its own.
 */
export const endPiecesOf = async (ctx: Ctx, { id: source_record }: AppRecord<'erp_production_report'>): Promise<{ to_inspect: number; held: number; scrapped: number }> => {
  const [Inspections, Holds] = [ctx.api.object('erp_inspection'), ctx.api.object('erp_hold')];
  const sum = (rows: { quantity?: number | null }[]) => rows.reduce((all, { quantity }) => all + whole(quantity!), 0);
  const ended = { to_inspect: 0, held: 0, scrapped: 0 };
  if (!(await Inspections.update({ source_reversed: true }, { multi: true, where: { source_record } }))) return ended;
  const notDone = { source_record, status: { $in: ['open', 'in_progress'] } } as const;
  ended.to_inspect = sum(await Inspections.find({ where: notDone, fields: ['id', 'quantity'], limit: 5000 }));
  if (ended.to_inspect) await Inspections.update({ status: 'cancelled' }, { multi: true, where: notDone });
  if (!(await Holds.update({ status: 'cancelled' }, { multi: true, where: { source_record } }))) return ended;
  const holds = await Holds.find({ where: { source_record }, fields: ['id', 'left_quantity'], limit: 5000 });
  ended.held = sum(holds.map(({ left_quantity }) => ({ quantity: left_quantity })));
  await Holds.update({ left_quantity: 0 }, { multi: true, where: { source_record } });
  for (const some of inChunks(holds, 100))
    ended.scrapped += sum(await ctx.api.object('erp_hold_decision').find({ where: { hold: { $in: some.map(({ id }) => id) }, decision: 'scrap', taken_back: false }, fields: ['id', 'quantity'], limit: 5000 }));
  return ended;
};
