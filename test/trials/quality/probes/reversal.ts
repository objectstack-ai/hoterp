import { rowsOf } from '../../../../src/logic/context';
import { whole } from '../../../../src/logic/quantities';
import { takeHold, takeInspection } from '../../../../src/logic/quality/locks';
import type * as empty from '../../../../src/logic/quality/workshop/reversal';

/** The end of rule 211. */
export const endPiecesOf: typeof empty.endPiecesOf = async (ctx, { id: source_record }) => {
  const ended = { to_inspect: 0, held: 0, scrapped: 0 };
  const idsOf = async (object: 'erp_inspection' | 'erp_hold') => (await rowsOf(ctx, object).find({ where: { source_record }, fields: ['id'], limit: 5000 })).map(({ id }) => id as string).sort();
  for (const id of await idsOf('erp_inspection')) {
    const { status, quantity } = (await takeInspection(ctx, id))!;
    const isOpen = ['open', 'in_progress'].includes(status!);
    if (isOpen) ended.to_inspect += whole(quantity);
    await ctx.api.object('erp_inspection').update({ id, source_reversed: true, ...(isOpen ? { status: 'cancelled' } : {}) });
  }
  for (const id of await idsOf('erp_hold')) {
    ended.held += whole((await takeHold(ctx, id))!.left_quantity);
    await ctx.api.object('erp_hold').update({ id, status: 'cancelled', left_quantity: 0 });
    for (const { quantity } of await ctx.api.object('erp_hold_decision').find({ where: { hold: id, decision: 'scrap', taken_back: false }, limit: 500 })) ended.scrapped += whole(quantity);
  }
  return ended;
};
