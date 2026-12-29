import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, isByPerson, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { takeMachine } from '../locks.js';
import { machineOf } from './machines.js';

/**
 * The meter of a machine and its readings: rules 151 to 154 of docs/stages/06-equipment/design.md.
 *
 * Whoever writes a reading, a person or an action, goes through the two hooks of the reading: the first takes the machine, gives the reading its place and works out
 * its run; the second compares it with its neighbours and writes on the machine what its meter shows. So an action only inserts, changes or deletes the reading, and
 * what the hooks refuse comes out of the action that did it.
 *
 * Readings are in order of `read_on`, and within a day of `entry`, the number that the machine gave it.
 */
type Reading = AppRecord<'erp_meter_reading'>;

/** The unit in which rule 152 looks for a digit too many: the hour of UN/ECE Recommendation 20. */
const METER_HOURS = 'HUR';

/** `plus` keeps two decimals: 0.1 and 0.2 are 0.3. */
export const plus = (a: unknown, b: unknown) => Math.round((Number(a) + Number(b)) * 100) / 100;
export const minus = (a: unknown, b: unknown) => plus(a, -Number(b));

/** The newest reading of a machine, of that day or earlier if there is one, or undefined. */
export const newestReading = async (ctx: Ctx, equipment: string, until?: string): Promise<Reading | undefined> =>
  (await ctx.api.object('erp_meter_reading').find({
    where: { equipment, ...(until ? { read_on: { $lte: until } } : {}) }, orderBy: [{ field: 'read_on', order: 'desc' }, { field: 'entry', order: 'desc' }], limit: 1,
  }))[0];

/** Of the two readings of a replacement the other one, which has the place beside it. Of any other reading nothing. */
export const otherOfReplacement = (ctx: Ctx, { equipment, entry, new_meter }: Reading) =>
  ctx.api.object('erp_meter_reading').findOne({ where: { equipment, ...(new_meter ? { entry: entry! - 1 } : { entry: entry! + 1, new_meter: true }) } });

/**
 * For the hook of a reading, before insert, update and delete.
 *
 * What is carried over (rule 153) is that of the reading before it in order. The first reading of a new meter goes on with the run of the reading before it instead, the
 * last one of the old meter: *Replace Meter* writes the two one after the other, so they have neighbouring places and find each other by that when they are deleted.
 *
 * Only the value of a reading ever changes, by *Correct Reading*. A person deletes; what an action deletes, Reopen, it has looked at by itself. A person who edits is
 * refused here: whom no permission set stops, such as the owner of the installation, this does.
 */
export const readingEntered = async (ctx: HookContext<'erp_meter_reading', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const { previous } = ctx;
  const Readings = ctx.api.object('erp_meter_reading');
  const numberOf = async (job: string) => (await ctx.api.object('erp_maintenance_job').findOne({ where: { id: job }, fields: ['id', 'job_number'] }))!.job_number;
  if (ctx.event === 'beforeUpdate' && isByPerson(ctx)) {
    const job = previous?.maintenance_job;
    if (job) throw { code: 'READING_STAYS', reason: 'job', params: { job: await numberOf(job) } };
    throw { code: 'READING_STAYS', ...(previous && (await otherOfReplacement(ctx, previous)) ? { reason: 'replacement' } : {}), params: { job: '' } };
  }
  const machine = await takeMachine(ctx, ((previous || ctx.input).equipment ?? null)!); // without one the platform refuses the reading
  if (ctx.event === 'beforeInsert' && machine) {
    if (!machine.active) throw { code: 'MACHINE_INACTIVE', reason: 'reading', params: { machine: machineOf(machine), job: '' } };
    if (!machine.meter_unit) throw { code: 'MACHINE_WITHOUT_METER', params: { machine: machineOf(machine), plan: '' } };
    const today = dayText(machine.today);
    const read_on = dayText(ctx.input.read_on || today);
    if (read_on > today) throw { code: 'DATE_IN_FUTURE', params: { date: read_on, today } };
    const before = await newestReading(ctx, machine.id, read_on);
    const { value, new_meter } = ctx.input;
    const carried_over = !before ? 0 : new_meter ? minus(before.run, value) : Number(before.carried_over);
    // Rows of one import do not see each other: their hooks all run before the first is saved. So the machine counts the places it has given.
    const entry = Number(machine.last_reading || 0) + 1;
    Object.assign(ctx.input, { read_on, entry, carried_over, run: plus(value, carried_over), meter_unit: machine.meter_unit });
    await ctx.api.object('erp_equipment').update({ last_reading: entry }, { multi: true, where: { id: machine.id } });
  }
  if (ctx.event === 'beforeUpdate' && 'value' in ctx.input) ctx.input.run = plus(ctx.input.value, previous!.carried_over);
  if (ctx.event === 'beforeDelete' && isByPerson(ctx)) {
    const { equipment, new_meter, maintenance_job } = previous!;
    if (maintenance_job) throw { code: 'READING_OF_JOB', params: { job: await numberOf(maintenance_job) } };
    const other = await otherOfReplacement(ctx, previous!);
    if (other) {
      const { read_on, entry: last } = new_meter ? previous! : other;
      const later = await Readings.findOne({ where: { equipment, $or: [{ read_on: { $gt: dayText(read_on) } }, { read_on: dayText(read_on), entry: { $gt: last! } }] }, fields: ['id'] });
      if (later) throw { code: 'METER_READ_SINCE', params: { machine: machineOf(machine!) } };
      // Neither comes back from the recycle bin, and of the old meter's nothing else would say why.
      if (!new_meter) await Readings.update({ id: previous!.id, of_replacement: true });
      else await Readings.update({ id: other.id, of_replacement: true });
      await Readings.delete({ where: { id: other.id } });
    }
  }
};

/**
 * For the same object, after insert, update and delete: rule 152 against the two readings around it, then what the machine shows. The machine has been taken before.
 *
 * ⛔ The neighbours are looked for here and not before the write, for the reason given above. A message says what the meter would have shown and not the run, which
 * nobody can read off the machine.
 */
export const machineShowsReading = async (ctx: HookContext<'erp_meter_reading', 'afterInsert' | 'afterUpdate' | 'afterDelete' | 'afterRestore'>) => {
  const { id, equipment } = (ctx.previous || ctx.result) as Reading;
  const Machines = ctx.api.object('erp_equipment');
  if (ctx.event !== 'afterDelete') await refuseBesideOthers(ctx, id, equipment);
  const newest = await newestReading(ctx, equipment);
  await Machines.update({ id: equipment, meter_value: newest ? newest.value : null, meter_run: newest ? newest.run : null, meter_read_on: newest ? dayText(newest.read_on) : null });
};
const refuseBesideOthers = async (ctx: Ctx, id: string, equipment: string) => {
  const Readings = ctx.api.object('erp_meter_reading');
  const it = (await Readings.findOne({ where: { id } }))!;
  const read_on = dayText(it.read_on);
  const next = async (way: '$lt' | '$gt', order: 'asc' | 'desc'): Promise<Reading | undefined> =>
    (await Readings.find({
      where: { equipment, $or: [{ read_on: { [way]: read_on } }, { read_on, entry: { [way]: it.entry } }] },
      orderBy: [{ field: 'read_on', order }, { field: 'entry', order }], limit: 1,
    }))[0];
  const [before, after] = [await next('$lt', 'desc'), await next('$gt', 'asc')];
  const refused = async (code: string, params: Record<string, string>) => {
    const machine = await ctx.api.object('erp_equipment').findOne({ where: { id: equipment } });
    return { code, params: { machine: machineOf(machine!), value: String(it.value), date: read_on, ...params } };
  };
  const shown = (reading: Reading) => ({ limit: String(minus(reading.run, it.carried_over)), other_date: dayText(reading.read_on) });
  if (before && Number(it.run) < Number(before.run)) throw await refused('READING_TOO_LOW', shown(before));
  if (after && Number(it.run) > Number(after.run)) throw await refused('READING_TOO_HIGH', shown(after));
  if (it.meter_unit === METER_HOURS)
    for (const [from, to] of [[before, it], [it, after]]) {
      if (!from || !to) continue;
      const [from_date, to_date] = [dayText(from.read_on), dayText(to.read_on)];
      const most = 24 * ((Date.parse(to_date) - Date.parse(from_date)) / 86_400_000 + 1);
      const grown = minus(to.run, from.run);
      if (grown > most) throw await refused('READING_TOO_FAST', { from: from_date, to: to_date, grown: String(grown), most: String(most) });
    }
};

/**
 * Rule 154 for a reading that comes back from the recycle bin, before the restore: one that a job or *Replace Meter* wrote does not, nor one in another unit than the meter has by now. Any other is refused as if it
 * were entered now.
 */
export const readingRefused = async (ctx: HookContext<'erp_meter_reading', 'beforeRestore'>) => {
  const { equipment, maintenance_job, new_meter, of_replacement, meter_unit } = ctx.input;
  if (maintenance_job) throw { code: 'READING_NOT_BACK' };
  if (new_meter || of_replacement) throw { code: 'READING_NOT_BACK', reason: 'replacement' };
  await readingEntered(asEntered(ctx));
  const machine = await ctx.api.object('erp_equipment').findOne({ where: { id: equipment! } });
  if (machine && meter_unit !== machine.meter_unit) throw { code: 'READING_NOT_BACK', reason: 'unit' };
};
/** And after it: rule 152 at the place that it had. What is carried over is that of the reading before it by now: a replacement before it may have been deleted meanwhile. */
export const readingRestored = async (ctx: HookContext<'erp_meter_reading', 'afterRestore'>) => {
  const { id, equipment, entry, value, carried_over: had } = ctx.result;
  const read_on = dayText(ctx.result.read_on);
  const [before] = await ctx.api.object('erp_meter_reading').find({
    where: { equipment, $or: [{ read_on: { $lt: read_on } }, { read_on, entry: { $lt: entry! } }] }, orderBy: [{ field: 'read_on', order: 'desc' }, { field: 'entry', order: 'desc' }], limit: 1,
  });
  const carried_over = before ? Number(before.carried_over) : 0;
  if (carried_over !== Number(had)) await ctx.api.object('erp_meter_reading').update({ id, carried_over, run: plus(value, carried_over) });
  await machineShowsReading(ctx);
};

/** For the hook of a machine whose unit of the meter changes, before update (rule 151). A plan counts whether it is active or not. */
export const meterKeepsUnit = async (ctx: HookContext<'erp_equipment', 'beforeUpdate'>) => {
  const machine = await takeMachine(ctx, ctx.previous.id);
  if (!machine) return;
  const params = { machine: machineOf(machine), plan: '' };
  if (await ctx.api.object('erp_meter_reading').findOne({ where: { equipment: machine.id }, fields: ['id'] })) throw { code: 'METER_UNIT_STAYS', params };
  const plan = await ctx.api.object('erp_maintenance_plan').findOne({ where: { equipment: machine.id, every_run: { $ne: null } }, fields: ['id', 'name'] });
  if (plan) throw { code: 'METER_UNIT_STAYS', reason: 'plan', params: { ...params, plan: plan.name } };
};

/** For the hook of a machine: a meter unit that is an empty text, which only the API can send, is no unit. */
export const emptyMeterUnit = async (ctx: HookContext<'erp_equipment', 'beforeInsert' | 'beforeUpdate'>) => {
  ctx.input.meter_unit = null;
};

/**
 * For the hook of a plan, after insert, update and delete: whether an active plan of the machine goes by its meter, for *Meters Not Read for 30 Days*. The machine has
 * been taken before.
 */
export const machineNeedsMeter = async (ctx: HookContext<'erp_maintenance_plan', 'afterInsert' | 'afterUpdate' | 'afterDelete' | 'afterRestore'>) => {
  const { equipment } = (ctx.previous || ctx.result) as AppRecord<'erp_maintenance_plan'>;
  const plan = await ctx.api.object('erp_maintenance_plan').findOne({ where: { equipment, active: true, every_run: { $ne: null } }, fields: ['id'] });
  const meter_needed = Boolean(plan);
  await ctx.api.object('erp_equipment').update({ meter_needed }, { multi: true, where: { id: equipment, meter_needed: !meter_needed } });
};
