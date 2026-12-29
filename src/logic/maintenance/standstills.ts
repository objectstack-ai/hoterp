import type { HookContext } from '@objectstack/spec/data';
import { asEntered, isByPerson, type Ctx } from '../context.js';
import { clock } from '../days.js';
import { takeMachine } from '../locks.js';
import { machineOf, UNFINISHED, type Machine } from './machines.js';

/**
 * Standstills: rules 169 to 171 of docs/stages/06-equipment/design.md.
 *
 * Whoever writes a standstill, a person in the form or an action, goes through the two hooks of the standstill: the first takes the machine, cuts the times down to
 * the minute, refuses times that cannot be and works out the hours; the second refuses an overlap and writes what the machine and its unfinished jobs show. So
 * `beginStandstill` and `endStandstill` only insert, change or delete the row, and what the hooks refuse comes out of the action that called them.
 */
export interface Begins {
  since?: string | null;
  cause: 'breakdown' | 'maintenance' | 'other';
  note?: string | null;
}

export const goingOn = (ctx: Ctx, machine: Pick<Machine, 'id'>) => ctx.api.object('erp_equipment_standstill').findOne({ where: { equipment: machine.id, ended_at: null } });
/**
 * Rule 169: begins a standstill unless one is going on, and answers whether it did. For Report a Fault, Start and *Stands Still*. The machine has been taken
 * before. Without `since` it begins now. ⛔ Report a Fault calls it before it inserts the repair, so the job is entered on the standstill afterwards.
 */
export const beginStandstill = async (ctx: Ctx, machine: Pick<Machine, 'id'>, { since, cause, note = null }: Begins) => {
  const current = await goingOn(ctx, machine);
  if (current) return { id: current.id, begun: false };
  const { id } = await ctx.api.object('erp_equipment_standstill').insert({ equipment: machine.id, started_at: since || new Date().toISOString(), cause, note });
  return { id, begun: true };
};
/**
 * Rule 170: ends the one that is going on, for Finish, Cancel, *Runs Again* and a machine that is made inactive; without `at` it ends now. One that ends in the
 * minute it began is deleted. For a machine that runs it does nothing.
 */
export const endStandstill = async (ctx: Ctx, machine: Pick<Machine, 'id'>, at?: string | null) => {
  const current = await goingOn(ctx, machine);
  if (!current) return;
  const ended = at ? new Date(at) : new Date();
  const minuteOf = (moment: string | Date) => Math.floor(Number(new Date(moment)) / 60_000);
  if (minuteOf(ended) === minuteOf(current.started_at)) await ctx.api.object('erp_equipment_standstill').delete({ where: { id: current.id } });
  else await ctx.api.object('erp_equipment_standstill').update({ id: current.id, ended_at: ended.toISOString() });
};

/** Rule 171: the minutes that passed, as hours with two decimals. A sixtieth has no half at the third decimal, so the way of rounding makes no difference. */
export const hoursBetween = (from: string | Date, to: string | Date) => Math.round(Math.floor((Number(new Date(to)) - Number(new Date(from))) / 60_000) / 0.6) / 100;

/**
 * For the hook of a standstill, before insert, update and delete: takes the machine, checks the times, works out the hours. A write of the system
 * that leaves the times as they are passes: the job of a fault report, and the hours of the maintenance check, which has no transaction to hold a machine in.
 */
export const standstillEntered = async (ctx: HookContext<'erp_equipment_standstill', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const { input, previous } = ctx;
  const entersTimes = ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && ('started_at' in input || 'ended_at' in input));
  const machine = entersTimes || isByPerson(ctx) || ctx.event === 'beforeDelete' ? await takeMachine(ctx, ((previous || input).equipment ?? null)!) : null;
  if (!machine || !entersTimes) return;
  // As it is after the wait for the machine: somebody may have ended it meanwhile.
  const before = previous?.id ? await ctx.api.object('erp_equipment_standstill').findOne({ where: { id: previous.id } }) : undefined;
  const toTheMinute = (moment: string | null | undefined) => (moment ? new Date(Math.floor(Number(new Date(moment)) / 60_000) * 60_000).toISOString() : null);
  const from = toTheMinute('started_at' in input ? input.started_at : before?.started_at);
  const to = toTheMinute('ended_at' in input ? input.ended_at : before?.ended_at);
  if (!from) return; // the platform refuses one without
  const called = machineOf(machine);
  if (!to && !machine.active) throw { code: 'MACHINE_INACTIVE', params: { machine: called, job: '' }, reason: 'standstill' };
  const now = new Date().toISOString();
  const later = [from, to].find((moment) => moment && moment > now);
  if (later) throw { code: 'STANDSTILL_IN_FUTURE', params: { moment: clock(ctx, later) } };
  if (to && to <= from) throw { code: 'STANDSTILL_WITHOUT_LENGTH', params: { machine: called, from: clock(ctx, from), to: clock(ctx, to) } };
  if ('started_at' in input) input.started_at = from;
  if ('ended_at' in input) input.ended_at = to;
  // One that is going on has the hours of the last maintenance check, and none before the first.
  if (to) input.hours = hoursBetween(from, to);
  else if (!before || before.ended_at) input.hours = null;
};

/**
 * For the same object, after insert, update and delete: refuses an overlap, then writes *standing still since* of the machine and `machine_stands_still` of its
 * unfinished jobs. The machine has been taken before. Nobody else holds two of these jobs without it, so they are written in one go.
 *
 * ⛔ The overlap is looked for here and not before the write: of several rows that are created in one request, all go through the hook before before the first is saved.
 */
export const machineShowsStandstill = async (ctx: HookContext<'erp_equipment_standstill', 'afterInsert' | 'afterUpdate' | 'afterDelete' | 'afterRestore'>) => {
  if (ctx.event === 'afterUpdate' && !('started_at' in ctx.input || 'ended_at' in ctx.input)) return;
  const equipment = (ctx.previous || ctx.input).equipment!;
  const Standstills = ctx.api.object('erp_equipment_standstill');
  if (ctx.event !== 'afterDelete') {
    const { id, started_at, ended_at } = (await Standstills.findOne({ where: { id: (ctx.previous || (ctx.result as { id: string })).id } }))!;
    const other = await Standstills.findOne({
      where: {
        equipment,
        id: { $ne: id },
        ...(ended_at ? { started_at: { $lt: ended_at } } : {}),
        $or: [{ ended_at: null }, { ended_at: { $gt: started_at } }],
      },
      orderBy: [{ field: 'started_at', order: 'asc' }],
    });
    if (other) {
      const machine = machineOf((await ctx.api.object('erp_equipment').findOne({ where: { id: equipment } }))!);
      const params = { machine, from: clock(ctx, other.started_at), to: other.ended_at ? clock(ctx, other.ended_at) : '' };
      throw { code: 'STANDSTILL_OVERLAPS', params, ...(other.ended_at ? {} : { reason: 'going_on' }) };
    }
  }
  const current = await Standstills.findOne({ where: { equipment, ended_at: null } });
  await ctx.api.object('erp_equipment').update({ id: equipment, standing_still_since: current ? current.started_at : null });
  await ctx.api.object('erp_maintenance_job').update({ machine_stands_still: Boolean(current) }, {
    multi: true, where: { equipment, status: { $in: UNFINISHED }, machine_stands_still: !current },
  });
};

/** Rule 25a for one that comes back from the recycle bin: refused as if it were entered now. After the restore `machineShowsStandstill` looks for an overlap. */
export const standstillRestored = (ctx: HookContext<'erp_equipment_standstill', 'beforeRestore'>) => standstillEntered(asEntered(ctx));
