import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { isByPerson, rowsOf, type Ctx, type LineHook } from '../context.js';
import { takeJob, takePlan } from '../locks.js';
import { refuseUnitEntered } from '../units-entered.js';
import { isClosed } from './machines.js';

/**
 * What a person changes on a job, on its steps or on its parts changes only while the job is open or in progress.
 *
 * Every such change takes the job first. So it waits for a Finish or a Cancel under way and is refused then, and because it is in one transaction with the change,
 * these wait for the change and see it (EX-06-55). ⛔ Whatever a card adds to one of these hooks comes after that. `closedStates` refuses what comes later,
 * and what an action writes passes: it has taken the job by itself. The hooks run as the system, because the status is read-only for a person.
 */
const takeUnfinishedJob = async (ctx: Ctx, id: string) => {
  const job = await takeJob(ctx, id);
  if (job && isClosed(job)) throw { code: 'JOB_JUST_CLOSED', params: { job: job.job_number } };
  return job; // of a job that does not exist, the platform refuses the line
};
const takeJobOfLine = (ctx: LineHook, id: string) => (isByPerson(ctx) ? takeUnfinishedJob : takeJob)(ctx, id);

/** For the hook of the job itself, before update and delete. A job is never deleted: whom no permission set stops, such as the owner of the installation, this does. */
export const jobKept = async (ctx: HookContext<'erp_maintenance_job', 'beforeUpdate' | 'beforeDelete'>) => {
  if (!isByPerson(ctx)) return;
  if (ctx.event === 'beforeDelete') throw { code: 'JOB_STAYS', params: { job: ctx.previous.job_number } };
  if (ctx.previous) await takeUnfinishedJob(ctx, ctx.previous.id);
};

/** What the steps and parts of a job or a plan are, and the checks of an inspection plan. */
export interface Lines {
  /** The object of the lines, and the field for what they are on. */
  object: 'erp_maintenance_plan_step' | 'erp_maintenance_plan_part' | 'erp_maintenance_job_step' | 'erp_maintenance_job_part' | 'erp_inspection_plan_check';
  field: 'maintenance_job' | 'maintenance_plan' | 'inspection_plan';
  /** What takes the job or the plan. */
  taken: (ctx: LineHook, id: string) => Promise<Record<string, any> | null>;
  /** The object of the job or the plan, and its field that counts the places it has given. */
  parent: 'erp_maintenance_job' | 'erp_maintenance_plan' | 'erp_inspection_plan';
  counter: 'last_step' | 'last_part' | 'last_check';
}
export const PLAN_STEPS: Lines = { object: 'erp_maintenance_plan_step', field: 'maintenance_plan', taken: takePlan, parent: 'erp_maintenance_plan', counter: 'last_step' };
export const PLAN_PARTS: Lines = { object: 'erp_maintenance_plan_part', field: 'maintenance_plan', taken: takePlan, parent: 'erp_maintenance_plan', counter: 'last_part' };
export const JOB_STEPS: Lines = { object: 'erp_maintenance_job_step', field: 'maintenance_job', taken: takeJobOfLine, parent: 'erp_maintenance_job', counter: 'last_step' };
export const JOB_PARTS: Lines = { object: 'erp_maintenance_job_part', field: 'maintenance_job', taken: takeJobOfLine, parent: 'erp_maintenance_job', counter: 'last_part' };

/**
 * For the hook of the steps or parts of a job or a plan, before insert, update and delete. A line stays where it is, and one that is saved without a place in the
 * list comes last. An action that makes lines gives them their places itself. Answers `line`, the line as it will be, `on`, the job or the plan if it was taken, and
 * `before`: the line as it is now, undefined for a new one. ⛔ Whatever comes after this takes `before` and not `ctx.previous`, which was read before the
 * wait: somebody else may have given the line another item since.
 */
export const lineOf = async (ctx: LineHook, { object, field, taken, parent, counter }: Lines) => {
  const byPerson = isByPerson(ctx);
  const line = { ...ctx.previous, ...ctx.input };
  if (ctx.previous && line[field] !== ctx.previous[field]) throw { code: 'LINE_STAYS', reason: field === 'maintenance_job' ? 'job' : 'plan' };
  const comesLast = ctx.event !== 'beforeDelete' && line.position == null;
  const on = line[field] && (byPerson || comesLast) ? await taken(ctx, line[field]) : null;
  if (on && comesLast) {
    const [last] = await rowsOf(ctx, object).find({
      where: { [field]: on.id, position: { $ne: null } }, orderBy: [{ field: 'position', order: 'desc' }], fields: ['id', 'position'], limit: 1,
    });
    // Rows of one import do not see each other: their hooks all run before the first is saved. So the job or the plan counts the places it has given.
    ctx.input.position = line.position = Math.max(last ? Number(last.position) + 1 : 0, on[counter] || 0);
    await rowsOf(ctx, parent).update({ [counter]: line.position + 1 }, { multi: true, where: { id: on.id } });
  }
  let before = ctx.previous;
  if (before && byPerson) {
    before = (await rowsOf(ctx, object).findOne({ where: { id: before.id } })) || before;
    Object.assign(line, before, ctx.input);
  }
  return { line, on, before };
};

/**
 * After `lineOf`, on a part: one that names no unit is in the item's base unit, and a unit that the item does not have is refused. Answers the item, or undefined
 * when the part is deleted. An item that is not there the platform refuses.
 */
export const itemOfPart = async (ctx: LineHook, line: any): Promise<AppRecord<'erp_item'> | null | undefined> => {
  const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
  if (item) {
    line.unit ||= item.base_unit;
    line.line_number = Number(line.position) + 1; // what the message calls the line
    await refuseUnitEntered(ctx, line, item);
    ctx.input.unit = line.unit;
  }
  return item;
};

/** For the hooks of lines that only need their place: the steps of a maintenance plan. */
export const planStepSaved = async (ctx: HookContext<'erp_maintenance_plan_step', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  await lineOf(ctx, PLAN_STEPS);
};
