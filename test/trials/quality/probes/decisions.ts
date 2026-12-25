import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { takeWorkOrderAndMadeFor, untilHeld } from '../../../../src/logic/production/made-for';
import { reportedOf, scrappedFrom } from '../../../../src/logic/production/order-numbers';
import { fromWhole, whole } from '../../../../src/logic/quantities';
import { takeOff, writeDecision } from '../../../../src/logic/quality/held';
import { makeInspections } from '../../../../src/logic/quality/inspecting';
import { takeHold, takeInspection, takeSource } from '../../../../src/logic/quality/locks';
import type * as empty from '../../../../src/logic/quality/workshop/decisions';
import { movePieces, roomFor } from './pieces';

/** The last column of rule 213. */
export const decideOnPieces: typeof empty.decideOnPieces = async (ctx, decision, { seen, takeGoods, decided }) => {
  const passes = decision === 'good_after_all' || decision === 'use_as_is';
  if (passes) await roomFor(ctx, seen);
  return untilHeld(ctx, async (again) => {
    let now!: Awaited<ReturnType<typeof takeWorkOrderAndMadeFor>>;
    const { hold, quantity } = await takeGoods(async () => {
      now = await takeWorkOrderAndMadeFor(ctx, seen.work_order!, again);
      if (decision === 'good_after_all' && seen.inspection) await takeInspection(ctx, seen.inspection);
    });
    await takeOff(ctx, hold, quantity);
    let inspection: string | undefined;
    await movePieces(ctx, now, hold, {
      change: {
        held_quantity: 0 - quantity, ...(decision === 'inspect_again' ? { to_inspect_quantity: quantity } : {}), ...(decision === 'scrap' ? { good_quantity: 0 - quantity, scrapped_quantity: quantity } : {}),
      },
      into: passes ? quantity : 0,
      write: async () => {
        if (decision === 'inspect_again') {
          const { plan } = (await ctx.api.object('erp_inspection').findOne({ where: { id: seen.inspection! } }))!;
          [inspection] = await makeInspections(ctx, [{ goods: hold, quantity: fromWhole(quantity), kind: 'made', plan, hold: hold.id }]);
        }
        await writeDecision(ctx, hold, { decision, quantity, inspection, ...decided });
      },
    });
    return { inspection };
  });
};

/** *Take Back*, with the second half of rule 115. */
export const takeBack = async (_input: unknown, ctx: ActionContext<'erp_hold_decision', unknown>) => {
  const seen = (await ctx.api.object('erp_hold').findOne({ where: { id: ctx.record.hold } }))!;
  return untilHeld(ctx, async (again) => {
    await takeSource(ctx, seen);
    const now = await takeWorkOrderAndMadeFor(ctx, seen.work_order!, again);
    const hold = (await takeHold(ctx, seen.id))!;
    const decision = (await ctx.api.object('erp_hold_decision').findOne({ where: { id: ctx.recordId } })) as AppRecord<'erp_hold_decision'>;
    if (decision.taken_back || hold.status === 'cancelled') throw { code: 'HOLD_CLOSED', params: { hold: hold.hold_number } };
    const count = whole(decision.quantity);
    const reported = reportedOf(now.operations);
    const operation = reported.find(({ id }) => id === hold.operation)!;
    const most = whole(now.order.to_make_quantity) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity);
    if (count > most) throw { code: 'MORE_THAN_WANTED', params: { operation: operation.name, order: now.order.order_number, good: String(fromWhole(count)), most: String(fromWhole(most)) } };
    await ctx.api.object('erp_hold').update({ id: hold.id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + count) });
    await movePieces(ctx, now, hold, {
      change: { good_quantity: count, scrapped_quantity: 0 - count, held_quantity: count },
      write: () => ctx.api.object('erp_hold_decision').update({ id: decision.id, taken_back: true }),
    });
    return {};
  });
};
