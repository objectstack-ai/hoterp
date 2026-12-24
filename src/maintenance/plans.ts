import { DAYS } from '../posting/days.js';
import { DUE } from './due.js';

/**
 * Rules 151, 155, 156, 159 and 161 of docs/stages/06-equipment/design.md in the hooks that several cards share. Each text goes behind `LOCKS`, unless it says
 * otherwise, and brings what else it needs. ⛔ Never copy them by hand.
 */

/**
 * For the hook of a plan, before insert, update and delete: *next due* follows a change at once (rule 161), and a plan with jobs is not deleted (PLAN_KEEPS_JOBS).
 * A new plan takes its machine first, so that a machine that is deleted at the same moment is not left with one.
 *
 * What an action writes on a plan stays as it is: it has taken the plan and worked out *next due* by itself.
 */
export const planSaved = `${DUE}
      if (ctx.event === 'beforeInsert') {
        if (ctx.input.equipment) await takeMachine(ctx.input.equipment);
        Object.assign(ctx.input, { next_due_on: ctx.input.first_due_on, last_done_on: null });
      }
      if (ctx.event === 'beforeUpdate' && byPerson) {
        const plan = { ...(await takePlan(ctx.previous.id)), ...ctx.input };
        // An interval that a plan cannot have is refused by the platform, after this hook.
        if (plan.every >= 1 && plan.every <= 999 && plan.first_due_on) Object.assign(ctx.input, await whenNext({ ...plan, id: ctx.previous.id }));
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
 * Whoever makes a job of a plan inserts it with `plan`, and with an `equipment` and a `subject` because these are required. The check also says `due_on`, the due
 * date it found, and then the job is made only if the plan is still due as it is read here (PLAN_NOT_DUE). *Make Job Now* does not say it.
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
        const [last] = await ctx.api.object('erp_maintenance_job').find({ where: { plan: plan.id }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 });
        if (last && ['open', 'in_progress'].includes(last.status))
          throw { code: 'PLAN_HAS_JOB', params: { ...about, job: last.job_number, due_on: String(last.due_on).slice(0, 10) } };
        ctx.input.plan_job_number = (last ? Number(last.plan_job_number) : 0) + 1;
        if (!earlier) {
          const today = (await dayWhereTheCompanyIs())(new Date());
          const due_on = String(plan.next_due_on).slice(0, 10);
          if (ctx.input.due_on && !isDue(plan, today)) throw { code: 'PLAN_NOT_DUE', params: { ...about, due_on } };
          Object.assign(ctx.input, {
            kind: 'maintenance', subject: plan.name, details: plan.instructions, due_on, planned_for: due_on > today ? due_on : today,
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
