import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, isByPerson, type Ctx } from '../context.js';
import { isEmpty } from '../pressed.js';
import { JOB_STEPS, lineOf } from './guards.js';
import type { Job, Machine } from './machines.js';

/** What docs/stages/06-equipment/design.md says under *Document states* and in rules 164 and 165 about the steps of a job. */
type Step = AppRecord<'erp_maintenance_job_step'>;

/**
 * For the hook of a job's step, before insert, update and delete: a step that a person added may be deleted while the job is unfinished. One that the system put
 * there (`copied`) stays, and so does one that has gone into a repair (STEP_STAYS). Its words are kept by the field itself,
 * and its place may change, because the grid numbers every row again when one is added, deleted or dragged.
 */
export const jobStepSaved = async (ctx: HookContext<'erp_maintenance_job_step', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const { on, before } = await lineOf(ctx, JOB_STEPS);
  if (ctx.event === 'beforeDelete' && isByPerson(ctx) && (before.copied || before.repair)) {
    const repair = before.repair && (await ctx.api.object('erp_maintenance_job').findOne({ where: { id: before.repair }, fields: ['id', 'job_number'] }));
    const reason = repair ? { reason: 'repair' } : on && on.found_by ? { reason: 'to_repair' } : {};
    throw { code: 'STEP_STAYS', ...reason, params: { step: before.what, repair: repair ? repair.job_number : null } };
  }
};

/** Rule 25a of docs/stages/01/design.md for a step that comes back from the recycle bin: refused as if it were entered now, and its job is held meanwhile. */
export const jobStepRestored = (ctx: HookContext<'erp_maintenance_job_step', 'beforeRestore'>) => jobStepSaved(asEntered(ctx));

/** All steps of a job, in the order of the list. */
export const stepsOf = async (ctx: Ctx, maintenance_job: string) => {
  const steps: Step[] = [];
  for (let some: Step[] | undefined; !some || some.length === 500; steps.push(...some))
    some = await ctx.api.object('erp_maintenance_job_step').find({
      where: { maintenance_job, id: { $gt: some ? some[some.length - 1].id : '' } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 500,
    });
  return steps.sort((a, b) => a.position! - b.position!);
};
/** Rule 164: what the steps still lack, as reasons of JOB_INCOMPLETE. */
export const missingOnSteps = (steps: Step[]): { reason: string; params?: { steps: string } }[] => {
  const named = (some: Step[]) => ({ steps: some.map((step) => (Number(step.position) + 1) + '. ' + step.what).join(', ') });
  const without = steps.filter(({ result }) => !result);
  const silent = steps.filter(({ result, note }) => (result === 'put_right' || result === 'not_ok') && isEmpty(note));
  return [
    ...(without.length ? [{ reason: 'result', params: named(without) }] : []),
    ...(silent.length ? [{ reason: 'note', params: named(silent) }] : []),
  ];
};
/**
 * Rule 165: one repair for the steps that are not OK and never went into one, with their words and notes and no results. Answers it, or null. It is planned for
 * today by the default of the field, and the hooks of a new job say whether its machine stands still.
 */
export const repairOf = async (ctx: Ctx & { user: { id: string } }, job: Job, machine: Machine, steps: Step[]) => {
  const Steps = ctx.api.object('erp_maintenance_job_step');
  const broken = steps.filter(({ result, repair }) => result === 'not_ok' && !repair);
  if (!broken.length) return null;
  const repair = await ctx.api.object('erp_maintenance_job').insert({
    kind: 'repair', equipment: machine.id, subject: broken[0].what, found_by: job.id, reported_by: ctx.user.id, reported_at: new Date().toISOString(),
    assigned_to: job.assigned_to || machine.responsible, last_step: broken.length,
  });
  for (let i = 0; i < broken.length; i += 100)
    await Steps.insert(broken.slice(i, i + 100).map(({ what, note }, j) => ({ maintenance_job: repair.id, position: i + j, what, note, copied: true })));
  // One at a time: a condition over many would reach the steps that were there before too.
  for (const { id } of broken) await Steps.update({ id, repair: repair.id });
  return repair;
};
