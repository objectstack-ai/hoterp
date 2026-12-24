import { LOCKS } from './locks.js';

/**
 * Standstills: rules 169 to 171 of docs/stages/06-equipment/design.md. Source texts for bodies, because a body cannot import. ⛔ Never copy them by hand.
 *
 * Whoever writes a standstill, a person in the form or an action, goes through the two hooks of the standstill: the first takes the machine, cuts the times down to
 * the minute, refuses times that cannot be and works out the hours; the second refuses an overlap and writes what the machine and its unfinished jobs show. So the
 * functions below only insert, change or delete the row, and what the hooks refuse comes out of the action that called them.
 */
export interface Standstills {
  /**
   * Rule 169: begins a standstill unless one is going on, and answers whether it did. For Report a Fault, Start and *Stands Still*. The machine has been taken
   * before. Without `since` it begins now. ⛔ Report a Fault calls it before it inserts the repair, so the job is entered on the standstill afterwards.
   */
  beginStandstill(
    machine: Record<string, unknown>,
    how: { since?: string | null; cause: 'breakdown' | 'maintenance' | 'other'; note?: string | null },
  ): Promise<{ id: string; begun: boolean }>;
  /**
   * Rule 170: ends the one that is going on, for Finish, Cancel, *Runs Again* and a machine that is made inactive; without `at` it ends now. One that ends in the
   * minute it began is deleted. For a machine that runs it does nothing.
   */
  endStandstill(machine: Record<string, unknown>, at?: string | null): Promise<void>;
}
/** The source text goes behind `LOCKS`, and a hook text below that needs it puts it in front of its own. */
export const STANDSTILLS = `
const goingOn = (machine) => ctx.api.object('erp_equipment_standstill').findOne({ where: { equipment: machine.id, ended_at: null } });
const beginStandstill = async (machine, { since, cause, note = null }) => {
  const current = await goingOn(machine);
  if (current) return { id: current.id, begun: false };
  const { id } = await ctx.api.object('erp_equipment_standstill').insert({ equipment: machine.id, started_at: since || new Date().toISOString(), cause, note });
  return { id, begun: true };
};
const endStandstill = async (machine, at) => {
  const current = await goingOn(machine);
  if (!current) return;
  const ended = at ? new Date(at) : new Date();
  const minuteOf = (moment) => Math.floor(Number(new Date(moment)) / 60_000);
  if (minuteOf(ended) === minuteOf(current.started_at)) await ctx.api.object('erp_equipment_standstill').delete({ where: { id: current.id } });
  else await ctx.api.object('erp_equipment_standstill').update({ id: current.id, ended_at: ended.toISOString() });
};
`;

/**
 * `const clock = await clockWhereTheCompanyIs();` then `clock('2026-12-23T23:30:00Z')` is '2026-12-24 00:30' in Berlin: how messages name a moment. The time zone is
 * read as `DAYS` in src/posting/days.ts reads it, and for the reason given there.
 */
export const CLOCK = `
const clockWhereTheCompanyIs = async () => {
  const organization_id = ctx.user?.organizationId ?? ctx.session?.organizationId;
  const setting = await ctx.api.object('sys_setting').findOne({
    where: { namespace: 'localization', key: 'timezone', scope: 'tenant', ...(organization_id ? { organization_id } : {}) },
  });
  const calendar = new Intl.DateTimeFormat('en-CA', {
    timeZone: setting?.value || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return (moment) => calendar.format(new Date(moment)).replace(',', '');
};
`;

/** Rule 171: the minutes that passed, as hours with two decimals. A sixtieth has no half at the third decimal, so the way of rounding makes no difference. */
const HOURS = `
      const hoursBetween = (from, to) => Math.round(Math.floor((Number(new Date(to)) - Number(new Date(from))) / 60_000) / 0.6) / 100;
`;

/**
 * For the hook of a standstill, before insert, update and delete, after `BY_PERSON`: takes the machine, checks the times, works out the hours. A write of the system
 * that leaves the times as they are passes: the job of a fault report, and the hours of the maintenance check, which has no transaction to hold a machine in.
 */
export const standstillEntered = `${CLOCK}${HOURS}
      const entersTimes = ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && ['started_at', 'ended_at'].some((field) => field in ctx.input));
      const machine = entersTimes || byPerson || ctx.event === 'beforeDelete' ? await takeMachine((ctx.previous || ctx.input).equipment ?? null) : null;
      if (machine && entersTimes) {
        const Standstills = ctx.api.object('erp_equipment_standstill');
        const id = ctx.previous?.id;
        // As it is after the wait for the machine: somebody may have ended it meanwhile.
        const before = id ? await Standstills.findOne({ where: { id } }) : undefined;
        const toTheMinute = (moment) => (moment ? new Date(Math.floor(Number(new Date(moment)) / 60_000) * 60_000).toISOString() : null);
        const [from, to] = ['started_at', 'ended_at'].map((field) => toTheMinute((field in ctx.input ? ctx.input : before || {})[field]));
        if (from) { // the platform refuses one without
          const called = machineOf(machine);
          if (!to && !machine.active) throw { code: 'MACHINE_INACTIVE', params: { machine: called, job: '' }, reason: 'standstill' };
          const now = new Date().toISOString();
          const later = [from, to].find((moment) => moment && moment > now);
          if (later) throw { code: 'STANDSTILL_IN_FUTURE', params: { moment: (await clockWhereTheCompanyIs())(later) } };
          if (to && to <= from) {
            const clock = await clockWhereTheCompanyIs();
            throw { code: 'STANDSTILL_WITHOUT_LENGTH', params: { machine: called, from: clock(from), to: clock(to) } };
          }
          if ('started_at' in ctx.input) ctx.input.started_at = from;
          if ('ended_at' in ctx.input) ctx.input.ended_at = to;
          // One that is going on has the hours of the last maintenance check, and none before the first.
          if (to) ctx.input.hours = hoursBetween(from, to);
          else if (!before || before.ended_at) ctx.input.hours = null;
        }
      }
`;
/**
 * For the same object, after insert, update and delete: refuses an overlap, then writes *standing still since* of the machine and `machine_stands_still` of its
 * unfinished jobs. The machine has been taken before. Nobody else holds two of these jobs without it, so they are written in one go.
 *
 * ⛔ The overlap is looked for here and not before the write: of several rows that are created in one request, all go through the hook before before the first is saved.
 */
export const machineShowsStandstill = `${LOCKS}${CLOCK}
      if (ctx.event !== 'afterUpdate' || ['started_at', 'ended_at'].some((field) => field in ctx.input)) {
        const { equipment } = ctx.previous || ctx.input;
        const Standstills = ctx.api.object('erp_equipment_standstill');
        if (ctx.event !== 'afterDelete') {
          const { id, started_at, ended_at } = await Standstills.findOne({ where: { id: (ctx.previous || ctx.result).id } });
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
            const clock = await clockWhereTheCompanyIs();
            const machine = machineOf(await ctx.api.object('erp_equipment').findOne({ where: { id: equipment } }));
            const params = { machine, from: clock(other.started_at), to: other.ended_at ? clock(other.ended_at) : '' };
            throw { code: 'STANDSTILL_OVERLAPS', params, ...(other.ended_at ? {} : { reason: 'going_on' }) };
          }
        }
        const current = await Standstills.findOne({ where: { equipment, ended_at: null } });
        await ctx.api.object('erp_equipment').update({ id: equipment, standing_still_since: current ? current.started_at : null });
        await ctx.api.object('erp_maintenance_job').update({ machine_stands_still: Boolean(current) }, {
          multi: true, where: { equipment, status: { $in: ['open', 'in_progress'] }, machine_stands_still: !current },
        });
      }
`;
/** For the hook of a machine that is made inactive, after `machineRests`: a standstill that is going on ends (rule 151). */
export const restingMachineRuns = `
      {${STANDSTILLS}
        const machine = await takeMachine(ctx.previous.id);
        if (machine) await endStandstill(machine);
      }
`;
/** For the hook of every new job, before insert and after `jobOfPlan`, which has taken the machine: `machine_stands_still` as the machine has it. */
export const jobOfStandingMachine = `
      {
        const machine = ctx.input.equipment ? await ctx.api.object('erp_equipment').findOne({ where: { id: ctx.input.equipment } }) : null;
        ctx.input.machine_stands_still = Boolean(machine && machine.standing_still_since);
      }
`;
/**
 * For the maintenance check: the hours of every standstill that is going on, up to now (rule 171). Each is written by itself, and only while it still goes on: one that
 * ends in the same moment keeps the hours it ended with.
 */
export const hoursSoFar = `
      {${HOURS}
        const Standstills = ctx.api.object('erp_equipment_standstill');
        for (let last = ''; ;) {
          const page = await Standstills.find({
            where: { ended_at: null, id: { $gt: last } }, fields: ['id', 'started_at'], orderBy: [{ field: 'id', order: 'asc' }], limit: 500,
          });
          if (!page.length) break;
          for (const { id, started_at } of page) await Standstills.update({ hours: hoursBetween(started_at, new Date()) }, { multi: true, where: { id, ended_at: null } });
          last = page[page.length - 1].id;
        }
      }
`;
