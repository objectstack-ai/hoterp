import { DAYS } from '../posting/days.js';
import { DUE } from './due.js';

/**
 * Rules 151, 155, 156, 159 and 161 of docs/stages/06-equipment/design.md in the hooks that several cards share. Each text goes behind `LOCKS`, unless it says
 * otherwise, and brings what else it needs. ⛔ Never copy them by hand.
 */

/**
 * For the hook of a plan, before insert, update and delete: *next due* follows a change at once (rule 161), and a plan with jobs is not deleted (PLAN_KEEPS_JOBS).
 * Only a change of when it is due works it out again. It takes the machine first, so that a machine that is deleted at the same moment is not left with a new plan, and because a plan by run needs to know its meter.
 *
 * A plan that goes by the meter alone has no unit of time, and one whose time or run is taken away loses what goes with it (rule 155). What cannot go together otherwise is refused by the
 * `validations` of the object, after this hook. What an action writes on a plan stays as it is: it has taken the plan and worked out *next due* by itself.
 */
export const planSaved = `${DUE}
      const saved = ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && byPerson);
      const machine = saved || ctx.event === 'beforeDelete' ? await takeMachine((ctx.previous || ctx.input).equipment ?? null) : null;
      if (saved && machine) {
        const before = ctx.previous ? await takePlan(ctx.previous.id) : null;
        const also = {};
        const goesByRun = (ctx.input.every_run === undefined ? before?.every_run : ctx.input.every_run) != null;
        const plan = () => ({ ...before, ...ctx.input, ...also });
        if (plan().every == null) also.every_unit = null;
        if (plan().every == null && before?.every != null) Object.assign(also, { first_due_on: null, days_before: 0 });
        if (!goesByRun && before?.every_run != null) Object.assign(also, { first_due_run: null, run_before: null });
        const params = { machine: machineOf(machine), plan: plan().name ?? '' };
        if (!machine.meter_unit && [plan().every_run, plan().first_due_run, plan().run_before].some((run) => run != null)) throw { code: 'MACHINE_WITHOUT_METER', reason: 'plan', params };
        also.meter_unit = machine.meter_unit;
        if (goesByRun && plan().first_due_run == null) {
          if (machine.meter_run == null) throw { code: 'FIRST_RUN_MISSING', params };
          also.first_due_run = plus(machine.meter_run, plan().every_run);
        }
        const { every, every_run, first_due_on, first_due_run } = plan();
        // A new name or technician moves nothing: a plan whose last job has no reading would count from another one by now.
        const said = ({ every, every_unit, counted_from, first_due_on, every_run, first_due_run }) =>
          [every, every_unit, counted_from, String(first_due_on ?? '').slice(0, 10), Number(every_run ?? 0), Number(first_due_run ?? 0)].join();
        if (!before) Object.assign(also, { next_due_on: every == null ? null : first_due_on, next_due_run: goesByRun ? first_due_run : null, last_done_on: null });
        // An interval that a plan cannot have is refused by the platform, after this hook.
        else if (said(plan()) !== said(before) && (every == null || (every >= 1 && every <= 999 && first_due_on)) && (every_run == null || every_run > 0)) Object.assign(also, await whenNext({ ...plan(), id: before.id }));
        Object.assign(ctx.input, also);
      }
      if (ctx.event === 'beforeDelete') {
        const plan = await takePlan(ctx.previous.id);
        if (plan && (await ctx.api.object('erp_maintenance_job').findOne({ where: { plan: plan.id }, fields: ['id'] })))
          throw { code: 'PLAN_KEEPS_JOBS', params: { plan: plan.name } };
      }
`;

/**
 * For the hooks of a plan's steps and parts, **after** insert, with the new line in `ctx.result`: at most 100 steps and 50 parts (PLAN_TOO_LONG). It counts the lines
 * that are there, so a deleted line leaves room; ⛔ never the places given. Before the insert the rows of one import do not see each other, afterwards they do.
 * What is thrown here takes the row back. Without `LOCKS`: the hook before the insert has taken the plan.
 */
export const roomOnPlan = (lines: 'steps' | 'parts') => `
      const id = ctx.result.maintenance_plan;
      const there = await ctx.api.object('erp_maintenance_plan_${lines === 'steps' ? 'step' : 'part'}').count({ where: { maintenance_plan: id } });
      if (there > ${lines === 'steps' ? 100 : 50}) {
        const plan = await ctx.api.object('erp_maintenance_plan').findOne({ where: { id }, fields: ['id', 'name'] });
        throw { code: 'PLAN_TOO_LONG', ${lines === 'parts' ? "reason: 'parts', " : ''}params: { plan: plan.name } };
      }
`;

/** For the hook of a machine that is made inactive, before update: not while it has an unfinished job (MACHINE_HAS_JOBS). It takes the machine first. */
export const machineRests = `
      const rests = await takeMachine(ctx.previous.id);
      const unfinished = await ctx.api.object('erp_maintenance_job').find({
        where: { equipment: ctx.previous.id, status: { $in: ['open', 'in_progress'] } }, orderBy: [{ field: 'job_number', order: 'asc' }], fields: ['id', 'job_number'], limit: 200,
      });
      if (rests && unfinished.length) throw { code: 'MACHINE_HAS_JOBS', params: { machine: machineOf(rests), jobs: unfinished.map((job) => job.job_number).join(', ') } };
`;

/**
 * For the hook of every new job, before insert: takes the machine, then the plan if there is one, both only if they are active, and only then looks for an unfinished
 * job of the plan and fills in what the job takes over (rule 159). Leaves `machine`, the row as it was taken.
 *
 * Whoever makes a job of a plan inserts it with `plan`, and with an `equipment` and a `subject` because these are required. The check also says `due_on` or `due_run`,
 * as it found them, and then the job is made only if the plan is still due as it is read here (PLAN_NOT_DUE). *Make Job Now* does not say them.
 *
 * A job that is inserted as done or cancelled is one of an earlier time, as the sample data has them. It only gets its number within the plan.
 */
export const jobOfPlan = `
      const earlier = ['done', 'cancelled'].includes(ctx.input.status);
      const ofPlan = ctx.input.plan ? await ctx.api.object('erp_maintenance_plan').findOne({ where: { id: ctx.input.plan }, fields: ['id', 'equipment'] }) : null;
      if (ctx.input.plan && !ofPlan) throw { code: 'DOCUMENT_NOT_FOUND' }; // deleted a moment ago
      if (ofPlan) ctx.input.equipment = ofPlan.equipment;
      const machine = ctx.input.equipment ? await takeMachine(ctx.input.equipment) : null; // without one the platform refuses the job
      if (machine && !machine.active && !earlier) throw { code: 'MACHINE_INACTIVE', params: { machine: machineOf(machine) } };
      if (ofPlan) {
        ${DAYS}${DUE}
        const plan = await takePlan(ofPlan.id);
        if (!plan || !machine) throw { code: 'DOCUMENT_NOT_FOUND' }; // deleted while this waited
        if (!plan.active && !earlier) throw { code: 'PLAN_INACTIVE', params: { plan: plan.name } };
        const about = { plan: plan.name, machine: machineOf(machine) };
        const [last] = await ctx.api.object('erp_maintenance_job').find({ where: { plan: plan.id }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], fields: ['id', 'plan_job_number', 'job_number', 'status', 'due_on', 'due_run'], limit: 1 });
        if (last && ['open', 'in_progress'].includes(last.status))
          throw {
            code: 'PLAN_HAS_JOB', ...(last.due_on ? {} : { reason: 'run' }),
            params: { ...about, job: last.job_number, due_on: String(last.due_on).slice(0, 10), due_run: String(last.due_run) },
          };
        ctx.input.plan_job_number = (last ? Number(last.plan_job_number) : 0) + 1;
        if (!earlier) {
          const today = dayOf(new Date());
          const run = machine.meter_run;
          const due_on = plan.next_due_on ? String(plan.next_due_on).slice(0, 10) : null;
          const due_run = plan.next_due_run;
          if ((ctx.input.due_on || ctx.input.due_run != null) && !isDue(plan, today, run))
            throw { code: 'PLAN_NOT_DUE', ...(due_on ? {} : { reason: 'run' }), params: { ...about, due_on: String(due_on), due_run: String(due_run) } };
          Object.assign(ctx.input, {
            kind: 'maintenance', subject: plan.name, details: plan.instructions, due_on, due_run, meter_unit: plan.meter_unit,
            planned_for: due_on && due_on > today && !isDueByRun(plan, run) ? due_on : today,
            assigned_to: plan.technician || machine.responsible, certificate_required: Boolean(plan.certificate_required),
          });
        }
      }
`;

/**
 * For the hook of every new job, after insert: its steps and its parts are those of the plan, with `copied: true` and the places they have there. Without `LOCKS`:
 * the hook before the insert has taken the plan. After a job of an earlier time the plan is worked out again instead, as after Finish.
 */
export const linesOfPlan = `
      if (ctx.result.plan && ['done', 'cancelled'].includes(ctx.result.status)) {
        ${DUE}
        const Plans = ctx.api.object('erp_maintenance_plan');
        await Plans.update({ id: ctx.result.plan, ...(await whenNext(await Plans.findOne({ where: { id: ctx.result.plan } }))) });
      } else if (ctx.result.plan) {
        const copy = async (lines, fields) => {
          const theirs = await ctx.api.object('erp_maintenance_plan_' + lines).find({ where: { maintenance_plan: ctx.result.plan }, fields: ['id', 'position', ...fields], limit: 100 });
          const ours = theirs.map((line) => Object.fromEntries([['maintenance_job', ctx.result.id], ['copied', true], ...['position', ...fields].map((field) => [field, line[field]])]));
          if (ours.length) await ctx.api.object('erp_maintenance_job_' + lines).insert(ours);
        };
        await copy('step', ['what']);
        await copy('part', ['item', 'quantity', 'unit']);
      }
`;
