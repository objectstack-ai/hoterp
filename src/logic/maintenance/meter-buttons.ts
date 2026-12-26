import type { ActionContext } from '@objectstack/spec/ui';
import { clock, dayText } from '../days.js';
import { takeJob, takeMachine, takePlan } from '../locks.js';
import { pressedBy, refuseUnseen } from '../pressed.js';
import { countedFrom } from './due.js';
import { planCountsOn } from './job-buttons.js';
import { machineOf, UNFINISHED } from './machines.js';
import { minus, newestReading, otherOfReplacement, plus } from './meters.js';

/**
 * The buttons about the meter of a machine: rules 152 to 154. They only write the reading. What it may be, its run and what the machine then shows is for the hooks of
 * the reading (meters.ts), and what these refuse comes out of the button.
 */
type Entered = { value: number; read_on?: string | null };
/** For everybody who sees the machine: the driver sees the kilometres. */
export const enterReading = async (input: Entered, ctx: ActionContext<'erp_equipment', Entered>) => {
  refuseUnseen(ctx);
  const { value } = await ctx.api.object('erp_meter_reading').insert({
    equipment: ctx.recordId, value: Number(input.value), ...(input.read_on ? { read_on: dayText(input.read_on) } : {}),
  });
  return { value };
};

type Replaced = { last_value: number; first_value: number };
/**
 * Rule 153. The two readings are written one after the other while this holds the machine, so nobody's reading comes between them.
 *
 * The same press once more, by whoever and on whatever day, finds the new meter's first reading still the newest one, with the same two values. ⛔ That is looked at
 * only after the machine is taken: before, ten who press at once would all find nothing.
 */
export const replaceMeter = async (input: Replaced, ctx: ActionContext<'erp_equipment', Replaced>) => {
  pressedBy(ctx, 'erp_manage_maintenance');
  await ctx.api.transaction(async () => {
    const Readings = ctx.api.object('erp_meter_reading');
    const machine = await takeMachine(ctx, ctx.recordId);
    if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
    const newest = await newestReading(ctx, machine.id);
    const old = newest?.new_meter ? await otherOfReplacement(ctx, newest) : null;
    if (newest && old && Number(old.value) === Number(input.last_value) && Number(newest.value) === Number(input.first_value)) {
      const by = newest.created_by ? await ctx.api.object('sys_user').findOne({ where: { id: newest.created_by }, fields: ['id', 'name'] }) : null;
      const params = { machine: machineOf(machine), person: by?.name ?? '', at: clock(ctx, newest.created_at!) };
      throw { code: 'METER_REPLACED_ALREADY', ...(by ? {} : { reason: 'by_nobody' }), params };
    }
    await Readings.insert({ equipment: machine.id, value: Number(input.last_value) });
    await Readings.insert({ equipment: machine.id, value: Number(input.first_value), new_meter: true });
  }, { require: true });
};

type Corrected = { value: number };
/**
 * Rule 154, for the reading that Finish wrote. In the order of src/logic/locks.ts: the machine, this job, the unfinished job of its plan, and only then the plan.
 * The plan may have another unfinished job by the time it is taken; then nothing is changed.
 *
 * When this job is the one from which the plan counts, *next due at* follows, and what the unfinished job is due at moves by as much as the run of the reading has
 * changed. Whether that job is overdue is written by the next maintenance check.
 */
export const correctReading = async (input: Corrected, ctx: ActionContext<'erp_maintenance_job', Corrected>) => {
  pressedBy(ctx, 'erp_manage_maintenance');
  await ctx.api.transaction(async () => {
    const Jobs = ctx.api.object('erp_maintenance_job');
    const Readings = ctx.api.object('erp_meter_reading');
    const machine = await takeMachine(ctx, ctx.record.equipment);
    const job = await takeJob(ctx, ctx.recordId);
    if (!machine || !job) throw { code: 'DOCUMENT_NOT_FOUND' };
    const before = job.status === 'done' ? await Readings.findOne({ where: { maintenance_job: job.id } }) : null;
    if (!before) throw { code: 'JOB_HAS_NO_READING', params: { job: job.job_number } };
    const unfinishedOfPlan = async () => (job.plan ? await Jobs.findOne({ where: { plan: job.plan, status: { $in: UNFINISHED } }, fields: ['id'] }) : null);
    const found = await unfinishedOfPlan();
    const unfinished = found ? await takeJob(ctx, found.id) : null;
    const plan = job.plan ? await takePlan(ctx, job.plan) : null;
    if ((await unfinishedOfPlan())?.id !== found?.id) throw { code: 'DOCUMENT_BUSY', params: { document: plan!.name } };

    await Readings.update({ id: before.id, value: Number(input.value) });
    const after = (await Readings.findOne({ where: { id: before.id } }))!;
    await Jobs.update({ id: job.id, end_reading: after.value, end_run: after.run });
    if (!plan || (await countedFrom(ctx, plan))?.id !== job.id) return;
    await planCountsOn(ctx, plan);
    if (unfinished && unfinished.due_run != null) await Jobs.update({ id: unfinished.id, due_run: plus(unfinished.due_run, minus(after.run, before.run)) });
  }, { require: true });
};
