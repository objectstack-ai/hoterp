import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { takeReceived } from '../../outside/scrapped-later.js';
import { takeWorkOrderAndMadeFor, untilHeld } from '../../production/made-for.js';
import { moreGoodAllowed, reportedOf } from '../../production/order-numbers.js';
import { titleOf } from '../../production/work-orders.js';
import { pressedBy } from '../../pressed.js';
import { fromWhole, inDecimals, whole } from '../../quantities.js';
import { refuseDecided } from '../held.js';
import { takeHold, takeSource } from '../locks.js';
import { movePieces, roomForPieces } from './moving-pieces.js';

type Decision = AppRecord<'erp_hold_decision'>;

/** Goods that were scrapped from stock come back with the reversal of their issue, and what was decided otherwise has other ways back. */
const refuseOther = ({ decision, document_record, document_number, taken_back }: Decision) => {
  if (decision !== 'scrap') throw { code: 'DECISION_STAYS' };
  if (document_record) throw { code: 'DECISION_STAYS', reason: 'document', params: { document: document_number } };
  if (taken_back) throw { code: 'DECISION_STAYS', reason: 'taken_back' };
};

/**
 * *Take Back* of rule 213 of docs/stages/06-quality/design.md: pieces that were scrapped by mistake are held again on the same hold, and are good ones of their operation. In the
 * order of the decisions: the report, the purchase order that the pieces were received for, the work order, the hold. Who holds the hold has the decision too, because nobody writes it without.
 */
export const takeBack = async (_input: unknown, ctx: ActionContext<'erp_hold_decision', unknown>): Promise<void> => {
  pressedBy(ctx, 'erp_decide_on_held_goods');
  const Decisions = ctx.api.object('erp_hold_decision');
  const read = async () => (await Decisions.findOne({ where: { id: ctx.recordId } }))!;
  const first = await read();
  refuseOther(first);
  const seen = (await ctx.api.object('erp_hold').findOne({ where: { id: first.hold } }))!;
  await roomForPieces(ctx, seen, 0);
  return untilHeld(ctx, async (again) => {
    const source = await takeSource(ctx, seen);
    if (source?.status !== 'posted') refuseDecided({ ...seen, status: 'cancelled' });
    const received = await takeReceived(ctx, seen);
    const held = await takeWorkOrderAndMadeFor(ctx, seen.work_order!, again);
    await received?.holdBlanket();
    const hold = (await takeHold(ctx, seen.id))!;
    const decision = await read();
    refuseOther(decision);
    const quantity = whole(decision.quantity);
    // Rule 115: others may have been made in their place.
    const { order, operations } = held;
    const operation = operations.find(({ id }) => id === hold.operation)!;
    const { decimals } = (await ctx.api.object('erp_item').findOne({ where: { id: order.product } }))!;
    const most = moreGoodAllowed(operation, order, reportedOf(operations), decimals);
    const inWords = (count: number) => inDecimals(count, Number(decimals));
    if (quantity > most)
      throw { code: 'MORE_THAN_WANTED', params: { operation: titleOf(operation), order: order.order_number, good: inWords(quantity), most: inWords(Math.max(0, most)) } };
    received?.check(quantity);
    await ctx.api.object('erp_hold').update({ id: hold.id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + quantity) });
    await movePieces(ctx, held, hold, {
      change: { good_quantity: quantity, scrapped_quantity: 0 - quantity, held_quantity: quantity }, passed: 0, received, delivered: quantity,
      write: () => Decisions.update({ id: decision.id, taken_back: true }),
    });
  });
};
