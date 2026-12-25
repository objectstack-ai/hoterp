import { BY_PERSON } from './guards.js';
import { LOCKS } from './locks.js';

/**
 * The meter of a machine and its readings: rules 151 to 154 of docs/stages/06-equipment/design.md. Source texts for bodies, because a body cannot import. ⛔ Never
 * copy them by hand.
 *
 * Whoever writes a reading, a person or an action, goes through the two hooks of the reading: the first takes the machine, gives the reading its place and works out
 * its run; the second compares it with its neighbours and writes on the machine what its meter shows. So an action only inserts, changes or deletes the reading, and
 * what the hooks refuse comes out of the action that did it.
 *
 * Readings are in order of `read_on`, and within a day of `entry`, the number that the machine gave it.
 */

/** The unit in which rule 152 looks for a digit too many: the hour of UN/ECE Recommendation 20. */
export const METER_HOURS = 'HUR';

/** What the bodies about readings and runs have in common. `plus` keeps two decimals: 0.1 and 0.2 are 0.3. */
export const RUNS = `
const plus = (a, b) => Math.round((Number(a) + Number(b)) * 100) / 100;
const minus = (a, b) => plus(a, -Number(b));
/** The newest reading of a machine, of that day or earlier if there is one, or undefined. */
const newestReading = async (equipment, until) =>
  (await ctx.api.object('erp_meter_reading').find({
    where: { equipment, ...(until ? { read_on: { $lte: until } } : {}) }, orderBy: [{ field: 'read_on', order: 'desc' }, { field: 'entry', order: 'desc' }], limit: 1,
  }))[0];
`;

/** What the hooks of a reading can refuse. An action that writes one passes it on. */
export const READING_REFUSALS = ['MACHINE_INACTIVE', 'MACHINE_WITHOUT_METER', 'DATE_IN_FUTURE', 'READING_TOO_LOW', 'READING_TOO_HIGH', 'READING_TOO_FAST', 'DOCUMENT_BUSY'] as const;

/**
 * For the hook of a reading, before insert, update and delete.
 *
 * What is carried over (rule 153) is that of the reading before it in order. The first reading of a new meter goes on with the run of the reading before it instead, the
 * last one of the old meter: *Replace Meter* writes the two one after the other, so they have neighbouring places and find each other by that when they are deleted.
 *
 * Only the value of a reading ever changes, by *Correct Reading*. A person deletes; what an action deletes, Reopen, it has looked at by itself.
 */
export const readingEntered = `${BY_PERSON}${RUNS}
      const dayText = (day) => String(day).slice(0, 10);
      const Readings = ctx.api.object('erp_meter_reading');
      const machine = await takeMachine((ctx.previous || ctx.input).equipment ?? null); // without one the platform refuses the reading
      if (ctx.event === 'beforeInsert' && machine) {
        if (!machine.active) throw { code: 'MACHINE_INACTIVE', reason: 'reading', params: { machine: machineOf(machine), job: '' } };
        if (!machine.meter_unit) throw { code: 'MACHINE_WITHOUT_METER', params: { machine: machineOf(machine), plan: '' } };
        const today = dayText(machine.today);
        const read_on = dayText(ctx.input.read_on || today);
        if (read_on > today) throw { code: 'DATE_IN_FUTURE', params: { date: read_on, today } };
        const before = await newestReading(machine.id, read_on);
        const { value, new_meter } = ctx.input;
        const carried_over = !before ? 0 : new_meter ? minus(before.run, value) : Number(before.carried_over);
        // Rows of one import do not see each other: their hooks all run before the first is saved. So the machine counts the places it has given.
        const entry = Number(machine.last_reading || 0) + 1;
        Object.assign(ctx.input, { read_on, entry, carried_over, run: plus(value, carried_over), meter_unit: machine.meter_unit });
        await ctx.api.object('erp_equipment').update({ last_reading: entry }, { multi: true, where: { id: machine.id } });
      }
      if (ctx.event === 'beforeUpdate' && 'value' in ctx.input) ctx.input.run = plus(ctx.input.value, ctx.previous.carried_over);
      if (ctx.event === 'beforeDelete' && byPerson) {
        const { id, equipment, entry, new_meter, maintenance_job } = ctx.previous;
        if (maintenance_job) {
          const { job_number } = await ctx.api.object('erp_maintenance_job').findOne({ where: { id: maintenance_job }, fields: ['id', 'job_number'] });
          throw { code: 'READING_OF_JOB', params: { job: job_number } };
        }
        const other = await Readings.findOne({ where: { equipment, ...(new_meter ? { entry: entry - 1 } : { entry: entry + 1, new_meter: true }) } });
        if (other) {
          const { read_on, entry: last } = new_meter ? ctx.previous : other;
          const later = await Readings.findOne({ where: { equipment, $or: [{ read_on: { $gt: dayText(read_on) } }, { read_on: dayText(read_on), entry: { $gt: last } }] }, fields: ['id'] });
          if (later) throw { code: 'METER_READ_SINCE', params: { machine: machineOf(machine) } };
          await Readings.delete({ where: { id: other.id } });
        }
      }
`;

/**
 * For the same object, after insert, update and delete: rule 152 against the two readings around it, then what the machine shows. The machine has been taken before.
 *
 * ⛔ The neighbours are looked for here and not before the write, for the reason given above. A message says what the meter would have shown and not the run, which
 * nobody can read off the machine.
 */
export const machineShowsReading = `${LOCKS}${RUNS}
      const dayText = (day) => String(day).slice(0, 10);
      const { equipment } = ctx.previous || ctx.result;
      const Machines = ctx.api.object('erp_equipment');
      if (ctx.event !== 'afterDelete') {
        const Readings = ctx.api.object('erp_meter_reading');
        const it = await Readings.findOne({ where: { id: (ctx.previous || ctx.result).id } });
        const read_on = dayText(it.read_on);
        const next = async (way, order) =>
          (await Readings.find({
            where: { equipment, $or: [{ read_on: { [way]: read_on } }, { read_on, entry: { [way]: it.entry } }] },
            orderBy: [{ field: 'read_on', order }, { field: 'entry', order }], limit: 1,
          }))[0];
        const [before, after] = [await next('$lt', 'desc'), await next('$gt', 'asc')];
        const refused = async (code, params) => ({ code, params: { machine: machineOf(await Machines.findOne({ where: { id: equipment } })), value: String(it.value), date: read_on, ...params } });
        const shown = (reading) => ({ limit: String(minus(reading.run, it.carried_over)), other_date: dayText(reading.read_on) });
        if (before && Number(it.run) < Number(before.run)) throw await refused('READING_TOO_LOW', shown(before));
        if (after && Number(it.run) > Number(after.run)) throw await refused('READING_TOO_HIGH', shown(after));
        if (it.meter_unit === '${METER_HOURS}')
          for (const [from, to] of [[before, it], [it, after]]) {
            if (!from || !to) continue;
            const [from_date, to_date] = [dayText(from.read_on), dayText(to.read_on)];
            const most = 24 * ((Date.parse(to_date) - Date.parse(from_date)) / 86_400_000 + 1);
            const grown = minus(to.run, from.run);
            if (grown > most) throw await refused('READING_TOO_FAST', { from: from_date, to: to_date, grown: String(grown), most: String(most) });
          }
      }
      const newest = await newestReading(equipment);
      await Machines.update({ id: equipment, meter_value: newest ? newest.value : null, meter_run: newest ? newest.run : null, meter_read_on: newest ? dayText(newest.read_on) : null });
`;

/** For the hook of a machine whose unit of the meter changes, before update (rule 151). A plan counts whether it is active or not. */
export const meterKeepsUnit = `${LOCKS}
      const machine = await takeMachine(ctx.previous.id);
      if (machine) {
        const params = { machine: machineOf(machine), plan: '' };
        if (await ctx.api.object('erp_meter_reading').findOne({ where: { equipment: machine.id }, fields: ['id'] })) throw { code: 'METER_UNIT_STAYS', params };
        const plan = await ctx.api.object('erp_maintenance_plan').findOne({ where: { equipment: machine.id, every_run: { $ne: null } }, fields: ['id', 'name'] });
        if (plan) throw { code: 'METER_UNIT_STAYS', reason: 'plan', params: { ...params, plan: plan.name } };
      }
`;

/**
 * For the hook of a plan, after insert, update and delete: whether an active plan of the machine goes by its meter, for *Meters Not Read for 30 Days*. The machine has
 * been taken before.
 */
export const machineNeedsMeter = `
      const { equipment } = ctx.previous || ctx.result;
      const meter_needed = Boolean(await ctx.api.object('erp_maintenance_plan').findOne({ where: { equipment, active: true, every_run: { $ne: null } }, fields: ['id'] }));
      await ctx.api.object('erp_equipment').update({ meter_needed }, { multi: true, where: { id: equipment, meter_needed: !meter_needed } });
`;
