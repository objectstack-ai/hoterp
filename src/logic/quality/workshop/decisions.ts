import type { Ctx } from '../../context.js';
import type { Received, takeReceived } from '../../outside/scrapped-later.js';
import { takeWorkOrderAndMadeFor, untilHeld } from '../../production/made-for.js';
import { fromWhole, whole } from '../../quantities.js';
import { takeOff, writeDecision, type Hold } from '../held.js';
import type { Deciding } from '../held-goods.js';
import { takeInspection } from '../locks.js';
import { movePieces, roomForPieces, type HeldOrder } from './moving-pieces.js';

/** What *Inspect Again* does on top of the others, for goods in stock and for pieces: it takes the plan, and makes the inspection of so many, as a whole number, and answers its id. */
export interface NewInspection {
  takePlan(hold: Hold): Promise<unknown>;
  make(hold: Hold, quantity: number): Promise<string>;
}

/**
 * The decisions about pieces that are held at an operation: the last column of rule 213 of docs/stages/06-quality/design.md. Four buttons of held-goods.ts hand every hold that
 * names an operation to it, with what they have read; *Return to Supplier* and *Rework* refuse such a hold. *Take Back* is in take-back.ts.
 *
 * In the order of writes: the report; for *Scrap* the purchase order that the pieces were received for; the work order, which must be released, with the order the pieces are made for; the inspection that made the hold, for *Good after All*; the
 * hold; the balance of the product, when pieces of the last operation come in; then the operation, the new inspection and the decision.
 *
 * `next` is for *Inspect Again*, and `receivedFor` for *Scrap*: only the button that needs the one or the other brings it along. It answers what the button says: for *Scrap* that it was pieces, because no issue is posted for them.
 */
export const decideOnPieces = async (
  ctx: Ctx, decision: 'good_after_all' | 'use_as_is' | 'inspect_again' | 'scrap', { seen, asked, takeGoods, decided }: Deciding, next?: NewInspection, receivedFor?: typeof takeReceived,
): Promise<{ outcome?: 'pieces' }> => {
  const passes = decision === 'good_after_all' || decision === 'use_as_is';
  await roomForPieces(ctx, seen, passes ? asked ?? whole(seen.left_quantity) : 0);
  return untilHeld(ctx, async (again) => {
    let held!: HeldOrder;
    let received: Received | null = null;
    let found: Awaited<ReturnType<typeof takeInspection>> = null;
    const { hold, quantity } = await takeGoods(async () => {
      if (receivedFor) received = await receivedFor(ctx, seen);
      held = await takeWorkOrderAndMadeFor(ctx, seen.work_order!, again);
      await received?.holdBlanket();
      if (decision === 'good_after_all') found = await takeInspection(ctx, seen.inspection!);
    });
    // Rule 219: on the hold and on the inspection that made it.
    const notOk = (of: { not_ok_quantity: number | null }) => ({ not_ok_quantity: fromWhole(whole(of.not_ok_quantity) - quantity) });
    if (found) await ctx.api.object('erp_inspection').update({ id: seen.inspection!, ...notOk(found) });
    await next?.takePlan(hold);
    await takeOff(ctx, hold, quantity, found ? notOk(hold) : {});
    let inspection: string | undefined;
    const ledger_row = await movePieces(ctx, held, hold, {
      change: {
        held_quantity: 0 - quantity,
        ...(decision === 'inspect_again' ? { to_inspect_quantity: quantity } : {}),
        ...(decision === 'scrap' ? { good_quantity: 0 - quantity, scrapped_quantity: quantity } : {}),
      },
      passed: passes ? quantity : 0, received, delivered: 0 - quantity,
      write: async () => { inspection = await next?.make(hold, quantity); },
    });
    await writeDecision(ctx, hold, { decision, quantity, inspection, ledger_row, ...decided });
    return decision === 'scrap' ? { outcome: 'pieces' } : {};
  });
};
