import type { Ctx } from '../context.js';

/**
 * How somebody who accepts a suggestion and a run keep out of each other's way: they meet at the one row of `erp_plan` (rules 262 and 264 of docs/stages/05/design.md, *Order of writes*). What a
 * run does there is in src/planning/run/protocol.ts.
 */

/** The one row. The seed in src/data/plan.ts makes it, and this does when somebody has deleted it. ⛔ Not inside a transaction: a second one would end it. */
export const thePlan = async (ctx: Ctx) => {
  const PlanRow = ctx.api.object('erp_plan');
  const there = await PlanRow.findOne({ where: { key: 'plan' } });
  if (there) return there;
  try {
    await PlanRow.insert({ key: 'plan' });
  } catch (error) {
    if ((error as { code?: string }).code !== 'DUPLICATE_RECORD') throw error; // somebody else was first
  }
  return (await PlanRow.findOne({ where: { key: 'plan' } }))!;
};

/**
 * For whoever accepts: the first write of the transaction, before any suggestion is looked at. Until the transaction ends no run can begin to write, and the run that is
 * reading now will read again. Of two who accept at once the second waits here for the first. ⛔ `thePlan` comes before the transaction.
 */
export const takePlan = async (ctx: Ctx) => {
  const PlanRow = ctx.api.object('erp_plan');
  for (let tries = 1; tries <= 100; tries++) {
    const { writing_run, accepted_count } = (await PlanRow.findOne({ where: { key: 'plan' } }))!;
    if (writing_run) break;
    if ((await PlanRow.update({ accepted_count: accepted_count! + 1 }, { multi: true, where: { key: 'plan', writing_run: null, accepted_count } })) === 1) return;
  }
  throw { code: 'PLAN_IS_BEING_WRITTEN' };
};
