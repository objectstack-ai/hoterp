import type { ActionContext } from '@objectstack/spec/ui';
import { clock } from '../days.js';
import { takeMachine } from '../locks.js';
import { pressedBy } from './job-buttons.js';
import { machineOf } from './machines.js';
import { beginStandstill, endStandstill, goingOn, type Begins } from './standstills.js';

/**
 * Rules 169 and 170, without a job. What the times may be is checked by the hook of the standstill (standstills.ts).
 */
type Since = { since?: string | null };

const takeOwnMachine = async (ctx: ActionContext<'erp_equipment', Since>) => {
  const machine = await takeMachine(ctx, ctx.recordId);
  if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
  return machine;
};

export const standsStill = async (input: Begins, ctx: ActionContext<'erp_equipment', Begins>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  await ctx.api.transaction(async () => {
    const machine = await takeOwnMachine(ctx);
    const { begun } = await beginStandstill(ctx, machine, input);
    if (!begun) throw { code: 'STANDS_STILL_ALREADY', params: { machine: machineOf(machine), from: clock(ctx, machine.standing_still_since!) } };
  }, { require: true });
};

export const runsAgain = async (input: Since, ctx: ActionContext<'erp_equipment', Since>) => {
  pressedBy(ctx, 'erp_work_on_maintenance');
  await ctx.api.transaction(async () => {
    const machine = await takeOwnMachine(ctx);
    if (!(await goingOn(ctx, machine))) throw { code: 'RUNS_ALREADY', params: { machine: machineOf(machine) } };
    await endStandstill(ctx, machine, input.since);
  }, { require: true });
};
